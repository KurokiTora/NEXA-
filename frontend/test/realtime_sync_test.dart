import 'dart:convert';
import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/realtime_sync_service.dart';
import 'package:mobile/core/storage/secure_token_storage.dart';
import 'package:mobile/data/local/app_database.dart';
import 'package:mobile/data/local/nexa_local_data_source.dart';
import 'package:mobile/data/models/auth_session.dart';
import 'package:mobile/data/models/course.dart';
import 'package:mobile/data/models/student.dart';
import 'package:mobile/data/remote/nexa_api.dart';
import 'package:mobile/data/repositories/nexa_repository.dart';
import 'package:mobile/state/sync_state.dart';

class _FakeTokens extends SecureTokenStorage {
  @override
  Future<String?> readAccessToken() async => 'test-access-token';

  @override
  Future<String?> readRefreshToken() async => 'test-refresh-token';
}

class _FakeApi implements NexaApi {
  String studentName = 'Before';
  int fetchCount = 0;

  @override
  Future<RemoteSnapshot> fetchSnapshot(String accessToken) async {
    fetchCount += 1;
    return RemoteSnapshot(
      student: Student(
        nim: '253100000000',
        name: studentName,
        sksSemester: 20,
        sksTotal: 100,
        ipSemester: 3.5,
        ipCumulative: 3.6,
      ),
      courses: [
        CourseBundle(
          course: Course(
            id: 1,
            name: 'Realtime 101',
            code: 'RT101',
            colorIndex: 0,
            grade: 80,
            letter: 'A',
            taskScore: 80,
            attendScore: 80,
            utsScore: 80,
            uasScore: 80,
            attendPercent: 80,
            attendCount: 4,
            permitCount: 0,
            sickCount: 0,
            alphaCount: 0,
          ),
          assessments: const [],
          attendance: const [],
          feedback: const [],
        ),
      ],
    );
  }

  @override
  Future<AuthSession> login({
    required String nim,
    required String password,
  }) async =>
      throw UnimplementedError();

  @override
  Future<AuthSession> refreshSession(String refreshToken) async =>
      throw UnimplementedError();

  @override
  Future<String> sendChatMessage({
    required String accessToken,
    required String message,
  }) async =>
      throw UnimplementedError();
}

class _FakeBackend {
  _FakeBackend({this.wsEnabled = true});

  final bool wsEnabled;
  late final HttpServer _server;
  final List<WebSocket> sockets = [];

  int version = 0;

  String get baseUrl => 'http://127.0.0.1:${_server.port}';

  Future<void> start() async {
    _server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    _server.listen((request) async {
      if (request.uri.path == '/meta/version') {
        request.response.headers.set('content-type', 'application/json');
        request.response.write(jsonEncode({'version': version}));
        await request.response.close();
        return;
      }

      if (request.uri.path == '/ws' &&
          wsEnabled &&
          WebSocketTransformer.isUpgradeRequest(request)) {
        final socket = await WebSocketTransformer.upgrade(request);
        sockets.add(socket);
        return;
      }

      request.response.statusCode = 404;
      await request.response.close();
    });
  }

  Future<void> waitForSocket() async {
    final deadline = DateTime.now().add(const Duration(seconds: 5));
    while (sockets.isEmpty) {
      if (DateTime.now().isAfter(deadline)) {
        fail('WebSocket did not connect in time');
      }
      await Future<void>.delayed(const Duration(milliseconds: 20));
    }
  }

  void broadcastChange() {
    version += 1;
    final payload = jsonEncode({
      'type': 'data-changed',
      'scope': 'student',
      'version': version,
    });
    for (final socket in sockets) {
      socket.add(payload);
    }
  }

  Future<void> stop() async {
    for (final socket in sockets) {
      await socket.close();
    }
    await _server.close(force: true);
  }
}

Future<({NexaRepository repo, SyncState sync, AppDatabase db})> _makeStore(
  _FakeApi api,
) async {
  final db = AppDatabase(NativeDatabase.memory());
  final repo = NexaRepository(
    api: api,
    local: NexaLocalDataSource(db),
    tokens: _FakeTokens(),
    cacheTtl: Duration.zero,
  );
  final sync = SyncState(repo);
  await sync.refresh();
  return (repo: repo, sync: sync, db: db);
}

void main() {
  test('a WebSocket data-changed event refreshes the local cache', () async {
    final backend = _FakeBackend();
    await backend.start();
    final api = _FakeApi();
    final store = await _makeStore(api);

    final updates = <String?>[];
    final sub = store.repo.watchStudent().listen((row) => updates.add(row?.name));

    final realtime = RealtimeSyncService(
      sync: store.sync,
      baseUrl: () => backend.baseUrl,
      // Keep the poll out of the picture: this test is about the socket.
      pollInterval: const Duration(minutes: 1),
    )..start();

    await backend.waitForSocket();

    api.studentName = 'After websocket';
    backend.broadcastChange();

    final deadline = DateTime.now().add(const Duration(seconds: 5));
    while ((await store.repo.watchStudent().first)?.name != 'After websocket') {
      if (DateTime.now().isAfter(deadline)) {
        fail('Cache was not refreshed after the WebSocket event');
      }
      await Future<void>.delayed(const Duration(milliseconds: 25));
    }

    expect(updates, contains('After websocket'));

    realtime.stop();
    await sub.cancel();
    await backend.stop();
    await store.db.close();
  });

  test('the /meta/version poll refreshes when WebSocket is blocked', () async {
    final backend = _FakeBackend(wsEnabled: false);
    await backend.start();
    final api = _FakeApi();
    final store = await _makeStore(api);

    final realtime = RealtimeSyncService(
      sync: store.sync,
      baseUrl: () => backend.baseUrl,
      pollInterval: const Duration(milliseconds: 100),
    )..start();

    // Let the first version sample arrive.
    await Future<void>.delayed(const Duration(milliseconds: 250));

    api.studentName = 'After poll';
    backend.version += 1;

    final deadline = DateTime.now().add(const Duration(seconds: 5));
    while ((await store.repo.watchStudent().first)?.name != 'After poll') {
      if (DateTime.now().isAfter(deadline)) {
        fail('Cache was not refreshed by the version poll');
      }
      await Future<void>.delayed(const Duration(milliseconds: 25));
    }

    realtime.stop();
    await backend.stop();
    await store.db.close();
  });

  test('reconnect after a drop pulls changes made while offline', () async {
    final backend = _FakeBackend();
    await backend.start();
    final api = _FakeApi();
    final store = await _makeStore(api);

    final realtime = RealtimeSyncService(
      sync: store.sync,
      baseUrl: () => backend.baseUrl,
      pollInterval: const Duration(minutes: 1),
    )..start();

    await backend.waitForSocket();

    // Drop the socket, then write while the phone is "offline".
    for (final socket in backend.sockets) {
      await socket.close();
    }
    backend.sockets.clear();
    api.studentName = 'Changed while offline';

    await backend.waitForSocket();

    final deadline = DateTime.now().add(const Duration(seconds: 5));
    while ((await store.repo.watchStudent().first)?.name !=
        'Changed while offline') {
      if (DateTime.now().isAfter(deadline)) {
        fail('Reconnect did not refresh the cache');
      }
      await Future<void>.delayed(const Duration(milliseconds: 25));
    }

    realtime.stop();
    await backend.stop();
    await store.db.close();
  });
}

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/background_sync_bridge.dart';
import 'package:mobile/core/services/nexa_notification_service.dart';

String _fakeJwt(Map<String, dynamic> claims) {
  final header = base64Url.encode(utf8.encode(jsonEncode({'alg': 'HS256'})));
  final payload = base64Url.encode(utf8.encode(jsonEncode(claims)));
  return '$header.$payload.sig';
}

void main() {
  // The bridge uses a MethodChannel, which needs a binding even in unit tests.
  TestWidgetsFlutterBinding.ensureInitialized();

  group('NexaNotificationService JWT helpers', () {
    test('parseJwtTimes extracts issuedAt and expiresAt from valid JWT', () {
      const iat = 1765000000;
      const exp = 1765086400; // +24h
      final token = _fakeJwt({'sub': '1', 'iat': iat, 'exp': exp});

      final parsed = NexaNotificationService.parseJwtTimes(token);
      expect(
        parsed.issuedAt?.toUtc(),
        DateTime.fromMillisecondsSinceEpoch(iat * 1000, isUtc: true),
      );
      expect(
        parsed.expiresAt?.toUtc(),
        DateTime.fromMillisecondsSinceEpoch(exp * 1000, isUtc: true),
      );
    });

    test('parseJwtTimes returns nulls for invalid or empty tokens', () {
      expect(NexaNotificationService.parseJwtTimes(null).expiresAt, isNull);
      expect(NexaNotificationService.parseJwtTimes('').expiresAt, isNull);
      expect(
        NexaNotificationService.parseJwtTimes('bad.token').expiresAt,
        isNull,
      );
    });

    test(
      'sessionWarningLead uses 15m for long sessions and 20% for short ones',
      () {
        expect(
          NexaNotificationService.sessionWarningLead(const Duration(days: 30)),
          const Duration(minutes: 15),
        );
        expect(
          NexaNotificationService.sessionWarningLead(
            const Duration(minutes: 10),
          ),
          const Duration(minutes: 2),
        );
        expect(
          NexaNotificationService.sessionWarningLead(
            const Duration(seconds: 30),
          ),
          const Duration(seconds: 15),
        );
      },
    );
  });

  test('BackgroundSyncBridge is a safe no-op in test environment', () async {
    final bridge = BackgroundSyncBridge();
    await bridge.startSync(
      baseUrl: 'http://127.0.0.1:3000',
      accessToken: 'abc',
      refreshToken: 'def',
      rememberMe: true,
    );
    await bridge.updateSeenSignatures(['1|title|body']);
    expect(await bridge.getSeenSignatures(), isEmpty);
    await bridge.stopSync();
  });
}

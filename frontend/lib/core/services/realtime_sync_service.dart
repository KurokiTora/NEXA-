import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';

import '../../state/sync_state.dart';

/// Listens to the backend for data changes and refreshes the local cache as
/// soon as another client (desktop/web) writes something.
///
/// Two independent triggers are used:
///
///  * **WebSocket** (`/ws`) - instant. The socket only carries notifications,
///    never data: on every `data-changed` event the normal [SyncState.refresh]
///    flow pulls the latest snapshot from the API.
///  * **Version poll** (`/meta/version`) - a tiny fallback for networks that
///    block WebSockets (campus Wi-Fi, NAT, firewall). When the version number
///    changes the same refresh runs, so the phone still updates by itself.
///
/// Both triggers share one debounce, and [SyncState] queues a second refresh
/// if a change lands while one is already running.
class RealtimeSyncService {
  RealtimeSyncService({
    required SyncState sync,
    required String? Function() baseUrl,
    this.pollInterval = const Duration(seconds: 5),
    http.Client? client,
  })  : _sync = sync,
        _baseUrl = baseUrl,
        _client = client ?? http.Client();

  final SyncState _sync;
  final String? Function() _baseUrl;
  final http.Client _client;

  /// How often [baseUrl]`/meta/version` is checked when the socket is quiet.
  final Duration pollInterval;

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _subscription;
  Timer? _reconnectTimer;
  Timer? _refreshDebounce;
  Timer? _pollTimer;

  bool _started = false;
  bool _connecting = false;
  int _attempt = 0;

  /// Last version reported by the socket or the version endpoint.
  int? _lastVersion;

  bool get isConnected => _channel != null;

  /// Start listening. Safe to call more than once. Does nothing in mock mode
  /// where no real backend base URL exists.
  void start() {
    if (_started) return;
    if (_baseUrl() == null) return;
    _started = true;
    _connect();
    _startPolling();
  }

  /// Stop listening (logout / shell disposed / app moved to the background).
  void stop() {
    _started = false;
    _reconnectTimer?.cancel();
    _refreshDebounce?.cancel();
    _pollTimer?.cancel();
    _pollTimer = null;
    _subscription?.cancel();
    _subscription = null;
    _channel?.sink.close();
    _channel = null;
  }

  Future<void> _connect() async {
    if (!_started || _connecting) return;

    final base = _baseUrl();
    if (base == null || base.isEmpty) {
      _scheduleReconnect();
      return;
    }

    _connecting = true;
    WebSocketChannel? channel;
    try {
      final httpUri = Uri.parse(base);
      final wsUri = httpUri.replace(
        scheme: httpUri.scheme == 'https' ? 'wss' : 'ws',
        path: '/ws',
        query: null,
      );

      channel = WebSocketChannel.connect(wsUri);
      // Without a timeout a half-open connection would block every reconnect
      // attempt until the app is restarted.
      await channel.ready.timeout(const Duration(seconds: 8));
      if (!_started) {
        await channel.sink.close();
        return;
      }

      _channel = channel;
      _attempt = 0;
      _subscription = channel.stream.listen(
        _handleMessage,
        onDone: _handleDisconnect,
        onError: (Object _) => _handleDisconnect(),
        cancelOnError: true,
      );

      // Catch up on anything that changed while we were disconnected. A
      // reconnect can happen after minutes in the background, so this is a
      // full refresh instead of only "if stale".
      _requestRefresh();
    } catch (_) {
      await _closeQuietly(channel);
      _handleDisconnect();
    } finally {
      _connecting = false;
    }
  }

  Future<void> _closeQuietly(WebSocketChannel? channel) async {
    if (channel == null) return;
    try {
      await channel.sink.close();
    } catch (_) {
      // Already closed / never opened.
    }
  }

  void _handleMessage(dynamic message) {
    if (message is! String) return;

    // Keep the poll baseline in sync so one write does not refresh twice.
    final version = _versionFrom(message);
    if (version != null) _lastVersion = version;

    if (!message.contains('data-changed')) return;
    _requestRefresh();
  }

  int? _versionFrom(String raw) {
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        final value = decoded['version'];
        if (value is int) return value;
        if (value is num) return value.toInt();
        if (value is String) return int.tryParse(value);
      }
    } catch (_) {
      // Not JSON (or an old backend): nothing to compare.
    }
    return null;
  }

  void _startPolling() {
    _pollTimer?.cancel();
    if (!_started) return;
    unawaited(_pollVersion());
    _pollTimer = Timer.periodic(pollInterval, (_) => _pollVersion());
  }

  Future<void> _pollVersion() async {
    if (!_started) return;
    final base = _baseUrl();
    if (base == null || base.isEmpty) return;

    try {
      final res = await _client
          .get(Uri.parse('$base/meta/version'))
          .timeout(const Duration(seconds: 5));
      if (!_started || res.statusCode != 200) return;

      final version = _versionFrom(res.body);
      if (version == null) return;

      final previous = _lastVersion;
      _lastVersion = version;

      // The first sample doubles as a catch-up: it covers a write that landed
      // before the socket could connect. Later samples refresh only on change.
      if (previous == null || previous != version) {
        _requestRefresh();
      }
    } catch (_) {
      // Old backend without /meta/version, or a temporary network error. The
      // WebSocket and the periodic fallback in MainShell still cover us.
    }
  }

  void _requestRefresh() {
    if (!_started) return;
    // Collapse bursts of writes. If a change arrives while a refresh is
    // already running, SyncState queues another one so it is not lost.
    if (_refreshDebounce?.isActive ?? false) return;
    _refreshDebounce = Timer(const Duration(milliseconds: 120), () {
      unawaited(_sync.refresh());
    });
  }

  void _handleDisconnect() {
    _subscription?.cancel();
    _subscription = null;
    _channel = null;
    if (!_started) return;
    _scheduleReconnect();
  }

  void _scheduleReconnect() {
    if (!_started) return;
    _reconnectTimer?.cancel();
    _attempt += 1;
    final seconds = _attempt < 10 ? 1 : 5;
    _reconnectTimer = Timer(Duration(seconds: seconds), _connect);
  }
}

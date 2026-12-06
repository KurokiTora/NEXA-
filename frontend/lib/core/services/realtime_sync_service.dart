import 'dart:async';

import 'package:web_socket_channel/web_socket_channel.dart';

import '../../state/sync_state.dart';

/// Listens to the backend WebSocket (`/ws`) and refreshes the local cache as
/// soon as another client (desktop/web) changes data.
///
/// The socket only carries notifications, never data: on every
/// `data-changed` event the normal [SyncState.refresh] flow pulls the latest
/// snapshot from the API.
class RealtimeSyncService {
  RealtimeSyncService({
    required SyncState sync,
    required String? Function() baseUrl,
  })  : _sync = sync,
        _baseUrl = baseUrl;

  final SyncState _sync;
  final String? Function() _baseUrl;

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _subscription;
  Timer? _reconnectTimer;
  Timer? _refreshDebounce;

  bool _started = false;
  bool _connecting = false;
  int _attempt = 0;

  bool get isConnected => _channel != null;

  /// Start listening. Safe to call more than once. Does nothing in mock mode
  /// where no real backend base URL exists.
  void start() {
    if (_started) return;
    if (_baseUrl() == null) return;
    _started = true;
    _connect();
  }

  /// Stop listening (logout / shell disposed).
  void stop() {
    _started = false;
    _reconnectTimer?.cancel();
    _refreshDebounce?.cancel();
    _subscription?.cancel();
    _subscription = null;
    _channel?.sink.close();
    _channel = null;
  }

  /// Reconnect after the app comes back to the foreground.
  void ensureConnected() {
    if (_started && _channel == null) {
      _connect();
    }
  }

  Future<void> _connect() async {
    if (!_started || _connecting) return;

    final base = _baseUrl();
    if (base == null || base.isEmpty) {
      _scheduleReconnect();
      return;
    }

    _connecting = true;
    try {
      final httpUri = Uri.parse(base);
      final wsUri = httpUri.replace(
        scheme: httpUri.scheme == 'https' ? 'wss' : 'ws',
        path: '/ws',
        query: null,
      );

      final channel = WebSocketChannel.connect(wsUri);
      await channel.ready;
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

      // Catch up on anything that changed while we were disconnected.
      unawaited(_sync.refreshIfStale());
    } catch (_) {
      _handleDisconnect();
    } finally {
      _connecting = false;
    }
  }

  void _handleMessage(dynamic message) {
    if (message is String && message.contains('data-changed')) {
      // Debounce bursts of writes (e.g. saving several fields quickly).
      _refreshDebounce?.cancel();
      _refreshDebounce = Timer(const Duration(milliseconds: 250), () {
        unawaited(_sync.refresh());
      });
    }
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

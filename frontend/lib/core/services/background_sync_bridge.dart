import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Bridges Flutter auth/sync state to the Android background foreground service
/// (`NexaBackgroundSyncService`) so notifications continue to arrive even when
/// the app is minimized or closed.
///
/// Safe no-op on non-Android platforms and in unit tests.
class BackgroundSyncBridge {
  BackgroundSyncBridge({MethodChannel? channel})
      : _channel = channel ?? const MethodChannel(_channelName);

  static const _channelName = 'com.example.mobile/background_sync';

  final MethodChannel _channel;
  void Function(String? payload)? _onTap;
  bool _handlerAttached = false;

  bool get _supported =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  void attachTapHandler(void Function(String? payload)? onTap) {
    _onTap = onTap;
    if (!_supported || _handlerAttached) return;
    _handlerAttached = true;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'onNotificationTap') {
        final payload = call.arguments as String?;
        _onTap?.call(payload);
      }
    });
  }

  Future<String?> takeInitialPayload() async {
    if (!_supported) return null;
    try {
      return await _channel.invokeMethod<String>('getInitialPayload');
    } on MissingPluginException {
      return null;
    } on PlatformException {
      return null;
    }
  }

  Future<void> startSync({
    required String baseUrl,
    required String accessToken,
    required String refreshToken,
    required bool rememberMe,
    List<String> seenSignatures = const [],
  }) async {
    if (!_supported || baseUrl.isEmpty || accessToken.isEmpty) return;
    try {
      await _channel.invokeMethod<void>('startSync', {
        'baseUrl': baseUrl,
        'accessToken': accessToken,
        'refreshToken': refreshToken,
        'rememberMe': rememberMe,
        'seenSignatures': seenSignatures,
      });
    } on MissingPluginException {
      // No-op in tests / non-Android hosts.
    } on PlatformException {
      // Best-effort background sync startup.
    }
  }

  Future<void> stopSync() async {
    if (!_supported) return;
    try {
      await _channel.invokeMethod<void>('stopSync');
    } on MissingPluginException {
      // No-op in tests.
    } on PlatformException {
      // Best-effort.
    }
  }

  Future<void> updateTokens({
    String? baseUrl,
    required String accessToken,
    required String refreshToken,
  }) async {
    if (!_supported || accessToken.isEmpty) return;
    try {
      await _channel.invokeMethod<void>('updateTokens', {
        if (baseUrl != null && baseUrl.isNotEmpty) 'baseUrl': baseUrl,
        'accessToken': accessToken,
        'refreshToken': refreshToken,
      });
    } on MissingPluginException {
      // No-op in tests.
    } on PlatformException {
      // Best-effort.
    }
  }

  Future<void> updateSeenSignatures(Iterable<String> signatures) async {
    if (!_supported) return;
    try {
      await _channel.invokeMethod<void>('updateSeenSignatures', {
        'seenSignatures': signatures.toList(growable: false),
      });
    } on MissingPluginException {
      // No-op in tests.
    } on PlatformException {
      // Best-effort.
    }
  }

  Future<Set<String>> getSeenSignatures() async {
    if (!_supported) return const {};
    try {
      final list = await _channel.invokeListMethod<String>('getSeenSignatures');
      return list == null ? const {} : list.toSet();
    } on MissingPluginException {
      return const {};
    } on PlatformException {
      return const {};
    }
  }
}

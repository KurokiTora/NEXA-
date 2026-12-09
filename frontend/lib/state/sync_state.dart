import 'dart:async';

import 'package:flutter/foundation.dart';

import '../core/errors.dart';
import '../core/services/background_sync_bridge.dart';
import '../core/services/nexa_notification_service.dart';
import '../core/storage/secure_token_storage.dart';
import '../data/models/class_schedule.dart';
import '../data/repositories/nexa_repository.dart';

/// Global "is the app syncing with the backend right now?" state.
/// The data itself is NOT held here: screens read it from Drift streams.
class SyncState extends ChangeNotifier {
  SyncState(
    this._repository, {
    NexaNotificationService? notifications,
    BackgroundSyncBridge? backgroundSync,
    SecureTokenStorage? tokens,
    String? Function()? baseUrl,
    bool Function()? rememberMe,
  })  : _notifications = notifications,
        _backgroundSync = backgroundSync,
        _tokens = tokens,
        _baseUrl = baseUrl,
        _rememberMe = rememberMe;

  final NexaRepository _repository;
  final NexaNotificationService? _notifications;
  final BackgroundSyncBridge? _backgroundSync;
  final SecureTokenStorage? _tokens;
  final String? Function()? _baseUrl;
  final bool Function()? _rememberMe;

  bool _isRefreshing = false;
  bool _refreshQueued = false;
  NexaException? _lastError;

  bool get isRefreshing => _isRefreshing;
  NexaException? get lastError => _lastError;

  /// Pull fresh data from the backend into the local database.
  /// Returns the failure (also kept in [lastError]) or null on success.
  Future<NexaException?> refresh() async {
    if (_isRefreshing) {
      // A realtime event arrived mid-refresh; run once more afterwards so the
      // change is not lost.
      _refreshQueued = true;
      return null;
    }
    _isRefreshing = true;
    _lastError = null;
    notifyListeners();

    try {
      // Remember which feedback notes we already had, so after the fetch we
      // can notify only for genuinely new ones. On the very first sync the
      // cache is empty -> don't notify for the entire history.
      final hadCache = await _repository.hasCachedCourses();
      final seenSignatures =
          hadCache ? await _repository.feedbackSignatures() : <String>{};
      if (hadCache && _backgroundSync != null) {
        final bgSeen = await _backgroundSync.getSeenSignatures();
        seenSignatures.addAll(bgSeen);
      }

      await _repository.refresh();

      if (hadCache) {
        try {
          final alerts = await _repository.feedbackAlertsNotIn(seenSignatures);
          await _notifications?.notifyNewFeedback(alerts);
        } catch (_) {
          // A notification failure must never break syncing.
        }
      }
      await syncClassReminders();
      await syncBackgroundRegistration();
      return null;
    } on UnauthorizedFailure catch (e) {
      await _backgroundSync?.stopSync();
      await _notifications?.notifySessionExpired();
      _lastError = e;
      return e;
    } on NexaException catch (e) {
      _lastError = e;
      return e;
    } catch (e) {
      final failure = ServerFailure(e.toString());
      _lastError = failure;
      return failure;
    } finally {
      _isRefreshing = false;
      notifyListeners();
      if (_refreshQueued) {
        _refreshQueued = false;
        unawaited(refresh());
      }
    }
  }

  /// Only hits the network when the cache is empty or older than the TTL.
  Future<NexaException?> refreshIfStale() async {
    if (_isRefreshing) return null;
    if (!await _repository.isCacheStale()) return null;
    return refresh();
  }

  /// Re-register class reminders from the schedules already in the cache.
  /// Safe to call on app start and whenever the user enables notifications.
  Future<void> syncClassReminders() async {
    try {
      final schedules = await _repository.schedules();
      await _notifications?.syncClassReminders(schedules);
    } catch (_) {
      // Scheduling is best-effort.
    }
  }

  /// Syncs tokens, seen feedback signatures, and session expiry schedules with
  /// the Android background service and local notification scheduler.
  Future<void> syncBackgroundRegistration() async {
    try {
      final enabled = _notifications?.enabled ?? false;
      if (!enabled) {
        await _backgroundSync?.stopSync();
        await _notifications?.cancelSessionNotifications();
        return;
      }

      final access = await _tokens?.readAccessToken();
      final refresh = await _tokens?.readRefreshToken();
      if (access == null || access.isEmpty) {
        await _backgroundSync?.stopSync();
        return;
      }

      final remember = _rememberMe?.call() ?? false;
      await _notifications?.scheduleSessionNotifications(
        refreshToken: refresh,
        accessToken: access,
        rememberMe: remember,
      );

      final url = _baseUrl?.call();
      if (url != null && url.isNotEmpty) {
        final seen = await _repository.feedbackSignatures();
        await _backgroundSync?.startSync(
          baseUrl: url,
          accessToken: access,
          refreshToken: refresh ?? '',
          rememberMe: remember,
          seenSignatures: seen.toList(growable: false),
        );
      }
    } catch (_) {
      // Background registration is best-effort.
    }
  }

  /// Exposed for tests / callers that want to know whether anything is cached.
  Future<List<ClassSchedule>> cachedSchedules() => _repository.schedules();
}

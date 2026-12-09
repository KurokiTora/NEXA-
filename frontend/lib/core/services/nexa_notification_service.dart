import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:timezone/data/latest_all.dart' as tz;
import 'package:timezone/timezone.dart' as tz;

import '../../data/models/class_schedule.dart';
import '../../data/models/feedback_alert.dart';
import '../storage/settings_storage.dart';

/// Handles all local notifications for NEXA:
///  - Reminders before class starts (e.g. 30 minutes before)
///  - Alerts when new lecturer feedback appears
///  - Alerts when the login session is about to expire or has expired
class NexaNotificationService {
  NexaNotificationService({required SettingsStorage settings})
      : _settings = settings;

  final SettingsStorage _settings;
  final _plugin = FlutterLocalNotificationsPlugin();

  bool _initialized = false;
  Future<void>? _initializing;
  void Function(String? payload)? _onSelect;

  static const _classChannelId = 'nexa_class_reminders';
  static const _classChannelName = 'Class Reminders';
  static const _classChannelDesc = 'Reminders for upcoming classes';

  static const _feedbackChannelId = 'nexa_feedback';
  static const _feedbackChannelName = 'Feedback Alerts';
  static const _feedbackChannelDesc =
      'Notifications when new lecturer feedback is available';

  static const _sessionChannelId = 'nexa_session';
  static const _sessionChannelName = 'Session Alerts';
  static const _sessionChannelDesc =
      'Notifications when your login session is about to expire or has expired';

  static const _sessionWarningId = 300001;
  static const _sessionExpiredId = 300002;

  /// Whether the user wants notifications (stored preference).
  bool get enabled => _settings.notificationsEnabled;

  /// Call once at app start (after WidgetsFlutterBinding.ensureInitialized()).
  /// Safe to call from several places: concurrent callers await one setup.
  Future<void> initialize({void Function(String? payload)? onSelect}) {
    _onSelect = onSelect ?? _onSelect;
    if (_initialized || kIsWeb) return Future.value();
    return _initializing ??= _doInitialize();
  }

  Future<void> _doInitialize() async {
    try {
      tz.initializeTimeZones();
      try {
        final tzInfo = await FlutterTimezone.getLocalTimezone();
        tz.setLocalLocation(tz.getLocation(tzInfo.identifier));
      } catch (_) {
        tz.setLocalLocation(tz.getLocation('Asia/Jakarta'));
      }

      const android = AndroidInitializationSettings('@mipmap/ic_launcher');
      // Don't prompt during initialization; [requestPermission] does that.
      const darwin = DarwinInitializationSettings(
        requestAlertPermission: false,
        requestBadgePermission: false,
        requestSoundPermission: false,
      );
      const linux = LinuxInitializationSettings(defaultActionName: 'Open NEXA');
      const windows = WindowsInitializationSettings(
        appName: 'NEXA',
        appUserModelId: 'com.example.mobile.NEXA',
        guid: '7f3a6d42-9b82-4e01-b7c1-8a90265ed471',
      );

      await _plugin.initialize(
        settings: const InitializationSettings(
          android: android,
          iOS: darwin,
          macOS: darwin,
          linux: linux,
          windows: windows,
        ),
        onDidReceiveNotificationResponse: (response) {
          _onSelect?.call(response.payload);
        },
      );

      if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
        await _createAndroidChannels();
      }

      _initialized = true;
    } finally {
      _initializing = null;
    }
  }

  /// Waits for an in-flight setup so callers that arrive early (e.g. the first
  /// sync) still get their reminders scheduled instead of silently skipping.
  Future<bool> _ensureInitialized() async {
    if (_initialized) return true;
    final pending = _initializing;
    if (pending == null) return false;
    try {
      await pending;
    } catch (_) {
      return false;
    }
    return _initialized;
  }

  Future<void> _createAndroidChannels() async {
    final android = _plugin.resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin>();
    if (android == null) return;

    await android.createNotificationChannel(
      const AndroidNotificationChannel(
        _classChannelId,
        _classChannelName,
        description: _classChannelDesc,
        importance: Importance.high,
      ),
    );
    await android.createNotificationChannel(
      const AndroidNotificationChannel(
        _feedbackChannelId,
        _feedbackChannelName,
        description: _feedbackChannelDesc,
        importance: Importance.high,
      ),
    );
    await android.createNotificationChannel(
      const AndroidNotificationChannel(
        _sessionChannelId,
        _sessionChannelName,
        description: _sessionChannelDesc,
        importance: Importance.high,
      ),
    );
  }

  /// Persist the user's choice and immediately apply it.
  /// Returns the OS permission state when enabling.
  Future<bool> setEnabled(bool value) async {
    await _settings.setNotificationsEnabled(value);
    if (!value) {
      await cancelAll();
      return false;
    }

    if (!_initialized) await initialize();
    return requestPermission();
  }

  /// Ask for runtime notification permission (Android 13+, iOS).
  Future<bool> requestPermission() async {
    if (kIsWeb) return true;
    if (!_initialized) await initialize();

    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      final android = _plugin.resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>();
      final granted = await android?.requestNotificationsPermission();
      return granted ?? true;
    }

    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.iOS) {
      final ios = _plugin.resolvePlatformSpecificImplementation<
          IOSFlutterLocalNotificationsPlugin>();
      final granted = await ios?.requestPermissions(
        alert: true,
        badge: true,
        sound: true,
      );
      return granted ?? true;
    }

    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.macOS) {
      final macos = _plugin.resolvePlatformSpecificImplementation<
          MacOSFlutterLocalNotificationsPlugin>();
      final granted = await macos?.requestPermissions(
        alert: true,
        badge: true,
        sound: true,
      );
      return granted ?? true;
    }

    return true;
  }

  /// Schedule weekly reminders for the given schedules. Old pending class
  /// reminders are cancelled first so re-syncing doesn't create duplicates,
  /// without cancelling session expiry alerts.
  Future<void> syncClassReminders(
    List<ClassSchedule> schedules, {
    int minutesBefore = 30,
  }) async {
    if (!enabled || kIsWeb) return;
    if (!await _ensureInitialized()) return;

    final pending = await _plugin.pendingNotificationRequests();
    for (final request in pending) {
      if (request.id >= 100000 && request.id < 200000) {
        await _plugin.cancel(id: request.id);
      }
    }

    for (final s in schedules) {
      var when = s.nextReminder(minutesBefore: minutesBefore);
      if (!when.isAfter(DateTime.now().add(const Duration(minutes: 1)))) {
        when = s.nextReminder(
          from: DateTime.now().add(const Duration(days: 7)),
          minutesBefore: minutesBefore,
        );
        if (!when.isAfter(DateTime.now())) continue;
      }
      await _scheduleClassReminder(s, when, minutesBefore);
    }
  }

  Future<void> _scheduleClassReminder(
    ClassSchedule s,
    DateTime when,
    int minutesBefore,
  ) async {
    final details = NotificationDetails(
      android: AndroidNotificationDetails(
        _classChannelId,
        _classChannelName,
        channelDescription: _classChannelDesc,
        importance: Importance.high,
        priority: Priority.high,
        ticker: 'NEXA',
      ),
      iOS: const DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
      ),
      macOS: const DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
      ),
    );

    final body = minutesBefore == 0
        ? 'Kelas ${s.courseName} dimulai sekarang di ${s.room}.'
        : 'Kelas ${s.courseName} dimulai dalam $minutesBefore menit '
            'di ${s.room}. (${s.startLabel})';

    await _plugin.zonedSchedule(
      id: _classReminderId(s),
      title: 'Pengingat Jadwal Kelas',
      body: body,
      scheduledDate: tz.TZDateTime.from(when, tz.local),
      notificationDetails: details,
      // inexact avoids requiring the SCHEDULE_EXACT_ALARM permission while
      // still allowing the notification while the phone is idle.
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      // Repeats every week at the same time.
      matchDateTimeComponents: DateTimeComponents.dayOfWeekAndTime,
      payload: 'class:${s.courseId}:${s.id}',
    );
  }

  int _classReminderId(ClassSchedule s) =>
      100000 + (s.courseId * 500 + s.id % 500);

  /// Show a notification for each newly added feedback note.
  Future<void> notifyNewFeedback(List<FeedbackAlert> alerts) async {
    if (!enabled || kIsWeb || alerts.isEmpty) return;
    if (!await _ensureInitialized()) return;

    for (final a in alerts) {
      final details = NotificationDetails(
        android: AndroidNotificationDetails(
          _feedbackChannelId,
          _feedbackChannelName,
          channelDescription: _feedbackChannelDesc,
          importance: Importance.high,
          priority: Priority.high,
        ),
        iOS: const DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
        macOS: const DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
      );

      await _plugin.show(
        id: _feedbackId(a),
        title: 'Feedback baru: ${a.courseName}',
        body: a.note.title,
        notificationDetails: details,
        payload: 'feedback:${a.courseId}',
      );
    }
  }

  int _feedbackId(FeedbackAlert a) {
    // Deterministic id, so a repeated call replaces instead of duplicating.
    final h = a.signature.hashCode & 0x7fffffff;
    return 200000 + (h % 100000);
  }

  /// Extracts `iat` and `exp` from a JWT without requiring signature secrets.
  static ({DateTime? issuedAt, DateTime? expiresAt}) parseJwtTimes(
    String? token,
  ) {
    if (token == null || token.isEmpty) {
      return (issuedAt: null, expiresAt: null);
    }
    final parts = token.split('.');
    if (parts.length < 2) return (issuedAt: null, expiresAt: null);
    try {
      final decoded = utf8.decode(
        base64Url.decode(base64Url.normalize(parts[1])),
      );
      final map = jsonDecode(decoded);
      if (map is! Map<String, dynamic>) {
        return (issuedAt: null, expiresAt: null);
      }
      final iatRaw = map['iat'];
      final expRaw = map['exp'];
      final iatSec = iatRaw is num ? iatRaw.toInt() : null;
      final expSec = expRaw is num ? expRaw.toInt() : null;
      return (
        issuedAt: iatSec != null && iatSec > 0
            ? DateTime.fromMillisecondsSinceEpoch(iatSec * 1000, isUtc: true)
                .toLocal()
            : null,
        expiresAt: expSec != null && expSec > 0
            ? DateTime.fromMillisecondsSinceEpoch(expSec * 1000, isUtc: true)
                .toLocal()
            : null,
      );
    } catch (_) {
      return (issuedAt: null, expiresAt: null);
    }
  }

  /// Computes how early before `exp` the warning notification should trigger.
  static Duration sessionWarningLead(Duration? lifetime) {
    if (lifetime == null || lifetime <= Duration.zero) {
      return const Duration(minutes: 15);
    }
    if (lifetime >= const Duration(hours: 2)) {
      return const Duration(minutes: 15);
    }
    final seconds = math.max(15, (lifetime.inSeconds * 0.2).round());
    return Duration(seconds: seconds);
  }

  NotificationDetails _sessionNotificationDetails() => const NotificationDetails(
        android: AndroidNotificationDetails(
          _sessionChannelId,
          _sessionChannelName,
          channelDescription: _sessionChannelDesc,
          importance: Importance.high,
          priority: Priority.high,
        ),
        iOS: DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
        macOS: DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
      );

  /// Schedules local notifications before the session expires and at expiry
  /// so the student is warned even when the app is closed.
  Future<void> scheduleSessionNotifications({
    required String? refreshToken,
    required String? accessToken,
    required bool rememberMe,
  }) async {
    if (!enabled || kIsWeb) return;
    if (!await _ensureInitialized()) return;

    await cancelSessionNotifications();

    final token =
        (rememberMe && refreshToken != null && refreshToken.isNotEmpty)
            ? refreshToken
            : accessToken;
    final times = parseJwtTimes(token);
    final expiresAt = times.expiresAt;
    if (expiresAt == null) return;

    final now = DateTime.now();
    if (!expiresAt.isAfter(now)) {
      await notifySessionExpired();
      return;
    }

    final lifetime =
        times.issuedAt != null && expiresAt.isAfter(times.issuedAt!)
            ? expiresAt.difference(times.issuedAt!)
            : null;
    final lead = sessionWarningLead(lifetime);
    final warnAt = expiresAt.subtract(lead);
    final details = _sessionNotificationDetails();

    if (warnAt.isAfter(now.add(const Duration(seconds: 2)))) {
      await _plugin.zonedSchedule(
        id: _sessionWarningId,
        title: 'Sesi Hampir Habis',
        body: 'Session sebentar lagi habis, mohon login ulang lagi.',
        scheduledDate: tz.TZDateTime.from(warnAt, tz.local),
        notificationDetails: details,
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        payload: 'session:warning',
      );
    } else {
      await _plugin.show(
        id: _sessionWarningId,
        title: 'Sesi Hampir Habis',
        body: 'Session sebentar lagi habis, mohon login ulang lagi.',
        notificationDetails: details,
        payload: 'session:warning',
      );
    }

    await _plugin.zonedSchedule(
      id: _sessionExpiredId,
      title: 'Sesi Berakhir',
      body: 'Session Anda telah habis, mohon login ulang lagi.',
      scheduledDate: tz.TZDateTime.from(expiresAt, tz.local),
      notificationDetails: details,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      payload: 'session:expired',
    );
  }

  Future<void> notifySessionExpired() async {
    if (!enabled || kIsWeb) return;
    if (!await _ensureInitialized()) return;
    await _plugin.show(
      id: _sessionExpiredId,
      title: 'Sesi Berakhir',
      body: 'Session Anda telah habis, mohon login ulang lagi.',
      notificationDetails: _sessionNotificationDetails(),
      payload: 'session:expired',
    );
  }

  Future<void> cancelSessionNotifications() async {
    if (!_initialized || kIsWeb) return;
    await _plugin.cancel(id: _sessionWarningId);
    await _plugin.cancel(id: _sessionExpiredId);
  }

  /// Remove pending reminders and any notification already shown.
  Future<void> cancelAll() async {
    if (!_initialized) return;
    await _plugin.cancelAll();
  }
}

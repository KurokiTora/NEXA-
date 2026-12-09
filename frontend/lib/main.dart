import 'dart:async';

import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/foundation.dart' show kProfileMode, kReleaseMode;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'core/app_config.dart';
import 'core/services/background_sync_bridge.dart';
import 'core/services/nexa_notification_service.dart';
import 'core/services/realtime_sync_service.dart';
import 'core/storage/secure_token_storage.dart';
import 'core/storage/settings_storage.dart';
import 'data/local/app_database.dart';
import 'data/local/nexa_local_data_source.dart';
import 'data/models/course.dart';
import 'data/models/student.dart';
import 'data/remote/http_nexa_api.dart';
import 'data/remote/mock_nexa_api.dart';
import 'data/remote/nexa_api.dart';
import 'data/repositories/nexa_repository.dart';
import 'page/feedback_detail.dart';
import 'page/login.dart';
import 'page/main_shell.dart';
import 'page/splash.dart';
import 'state/auth_state.dart';
import 'state/sync_state.dart';
import 'style/text_style.dart';

/// Startup timings are printed in every build mode (including --release), so
/// the numbers can be checked on a real device:
///   I/flutter: [NEXA boot] ...
final _bootStopwatch = Stopwatch();

void _logBoot(String label) {
  debugPrint('[NEXA boot] $label @ ${_bootStopwatch.elapsedMilliseconds} ms');
}

/// Lets a tapped notification open the relevant screen from anywhere.
final navigatorKey = GlobalKey<NavigatorState>();

void _openNotification(String? payload) {
  if (payload == null) return;
  if (payload.startsWith('feedback:')) {
    final courseId = int.tryParse(payload.substring('feedback:'.length));
    if (courseId == null) return;
    navigatorKey.currentState?.push(
      MaterialPageRoute(
        builder: (context) => FeedbackDetailPage(courseId: courseId),
      ),
    );
  }
}

void main() {
  _bootStopwatch.start();
  WidgetsFlutterBinding.ensureInitialized();
  _logBoot(
    'engine binding ready (${kReleaseMode
        ? 'release'
        : kProfileMode
        ? 'profile'
        : 'debug'})',
  );
  // Draw the branded splash right away; storage/plugins/session restore run
  // behind it instead of holding up the first Flutter frame.
  runApp(const NexaBootstrap());
}

/// Everything the screens need, created once while the splash is visible.
class _AppServices {
  const _AppServices({
    required this.repository,
    required this.notifications,
    required this.backgroundSync,
    required this.auth,
    required this.sync,
    required this.realtime,
  });

  final NexaRepository repository;
  final NexaNotificationService notifications;
  final BackgroundSyncBridge backgroundSync;
  final AuthState auth;
  final SyncState sync;
  final RealtimeSyncService realtime;
}

class NexaBootstrap extends StatefulWidget {
  const NexaBootstrap({super.key});

  @override
  State<NexaBootstrap> createState() => _NexaBootstrapState();
}

class _NexaBootstrapState extends State<NexaBootstrap> {
  _AppServices? _services;
  Object? _bootstrapError;
  bool _splashFinished = false;
  int _initGeneration = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _logBoot('first frame rendered');
    });
    _startInitialization();
  }

  /// Starts (or restarts) the startup work. The splash never waits for it, so
  /// a slow Keystore/preferences read cannot stretch the brand animation.
  void _startInitialization() {
    final generation = ++_initGeneration;
    final initialization = _initialize();
    initialization.then(
      (services) {
        if (!mounted || generation != _initGeneration) return;
        setState(() => _services = services);
      },
      onError: (Object error) {
        if (!mounted || generation != _initGeneration) return;
        debugPrint('NEXA bootstrap failed: $error');
        setState(() => _bootstrapError = error);
      },
    );
  }

  void _retryInitialization() {
    setState(() {
      _services = null;
      _bootstrapError = null;
    });
    _startInitialization();
  }

  Future<_AppServices> _initialize() async {
    //   settings -> shared_preferences   (non-sensitive flags)
    //   tokens   -> flutter_secure_storage (secrets)
    //   database -> Drift / SQLite        (cached backend data)
    final tokens = SecureTokenStorage();
    final sessionProbe = tokens.hasSession().then<bool>(
      (value) => value,
      onError: (Object _) => false,
    );
    _logBoot('session probe started');

    final settings = await SettingsStorage.create();
    _logBoot('settings ready');

    final database = AppDatabase();

    final NexaApi api = AppConfig.useMockApi
        ? MockNexaApi(simulateOffline: AppConfig.mockSimulateOffline)
        : HttpNexaApi(
            baseUrls: AppConfig.baseUrls,
            preferredBaseUrl: AppConfig.normalizeBaseUrl(
              settings.serverBaseUrl,
            ),
            timeout: AppConfig.requestTimeout,
            probeTimeout: AppConfig.probeTimeout,
            chatTimeout: AppConfig.chatTimeout,
          );

    final repository = NexaRepository(
      api: api,
      local: NexaLocalDataSource(database),
      tokens: tokens,
    );
    _logBoot('database + api + repository ready');

    final notifications = NexaNotificationService(settings: settings);
    final backgroundSync = BackgroundSyncBridge()
      ..attachTapHandler(_openNotification);
    // Notification setup (timezone + channels) is slow and not needed for the
    // first frame. Start it in the background; callers wait for the same
    // future when they actually need it.
    unawaited(
      notifications
          .initialize(onSelect: _openNotification)
          .catchError((Object _) {}),
    );
    unawaited(
      backgroundSync
          .takeInitialPayload()
          .then(_openNotification)
          .catchError((_) {}),
    );
    _logBoot('notification setup started (background)');

    final hasSession = await sessionProbe;
    _logBoot('session probe ready');

    final auth = AuthState(
      api: api,
      tokens: tokens,
      settings: settings,
      repository: repository,
      notifications: notifications,
      backgroundSync: backgroundSync,
    );
    try {
      await auth.restore(hasSession: hasSession); // Login vs Dashboard
    } catch (_) {
      // Unreadable storage -> treat the user as logged out.
    }
    _logBoot(
      'auth restore done (${auth.isLoggedIn ? 'logged in' : 'logged out'})',
    );

    final sync = SyncState(
      repository,
      notifications: notifications,
      backgroundSync: backgroundSync,
      tokens: tokens,
      baseUrl: () => api is HttpNexaApi ? api.currentBaseUrl : null,
      rememberMe: () => auth.rememberMe,
    );
    final realtime = RealtimeSyncService(
      sync: sync,
      baseUrl: () => api is HttpNexaApi ? api.currentBaseUrl : null,
    );
    _logBoot('bootstrap complete');
    return _AppServices(
      repository: repository,
      notifications: notifications,
      backgroundSync: backgroundSync,
      auth: auth,
      sync: sync,
      realtime: realtime,
    );
  }

  @override
  Widget build(BuildContext context) {
    final services = _services;
    if (services == null || !_splashFinished) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        title: 'NEXA',
        theme: _buildTheme(),
        home: SplashPage(
          bootstrapReady: services != null,
          bootstrapFailed: _bootstrapError != null,
          onRetry: _retryInitialization,
          onFinished: () {
            if (mounted) setState(() => _splashFinished = true);
          },
        ),
      );
    }

    return MultiProvider(
      providers: [
        Provider<NexaRepository>.value(value: services.repository),
        Provider<NexaNotificationService>.value(value: services.notifications),
        Provider<BackgroundSyncBridge>.value(value: services.backgroundSync),
        Provider<RealtimeSyncService>.value(value: services.realtime),
        ChangeNotifierProvider<AuthState>.value(value: services.auth),
        ChangeNotifierProvider<SyncState>.value(value: services.sync),
        // Live views of the local database: every screen that watches these
        // rebuilds by itself the moment a sync writes new data.
        StreamProvider<Student?>(
          create: (_) => services.repository.watchStudent(),
          initialData: null,
        ),
        // Null until the local database sends its first snapshot: screens can
        // tell "still loading" apart from "loaded but empty" and show a
        // skeleton instead of flashing the empty state.
        StreamProvider<List<Course>?>(
          create: (_) => services.repository.watchCourses(),
          initialData: null,
        ),
      ],
      child: MaterialApp(
        navigatorKey: navigatorKey,
        debugShowCheckedModeBanner: false,
        title: 'NEXA',
        theme: _buildTheme(),
        home: services.auth.isLoggedIn ? const MainShell() : const LoginPage(),
      ),
    );
  }
}

ThemeData _buildTheme() {
  return ThemeData(
    useMaterial3: true,
    fontFamily: AppTextStyles.fontFamily,
    // A calm fade-through instead of the default zoom keeps pushes to
    // detail pages from feeling heavy/janky on older devices.
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
        TargetPlatform.windows: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.linux: FadeForwardsPageTransitionsBuilder(),
      },
    ),
  );
}

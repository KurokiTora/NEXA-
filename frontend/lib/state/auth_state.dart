import 'package:flutter/foundation.dart';

import '../core/app_config.dart';
import '../core/storage/secure_token_storage.dart';
import '../core/storage/settings_storage.dart';
import '../data/remote/http_nexa_api.dart';
import '../data/remote/nexa_api.dart';
import '../data/repositories/nexa_repository.dart';

enum AuthStatus { loggedOut, loggedIn }

/// GLOBAL login status. Splash, Login, Dashboard (logout) and the sync error
/// handling all read/change it, so they always agree on who is signed in.
///
/// Where each kind of data lives:
///   tokens   -> SecureTokenStorage (flutter_secure_storage)
///   settings -> SettingsStorage    (shared_preferences)
///   courses  -> Drift database     (via NexaRepository)
class AuthState extends ChangeNotifier {
  AuthState({
    required NexaApi api,
    required SecureTokenStorage tokens,
    required SettingsStorage settings,
    required NexaRepository repository,
  })  : _api = api,
        _tokens = tokens,
        _settings = settings,
        _repository = repository;

  final NexaApi _api;
  final SecureTokenStorage _tokens;
  final SettingsStorage _settings;
  final NexaRepository _repository;

  AuthStatus _status = AuthStatus.loggedOut;

  AuthStatus get status => _status;
  bool get isLoggedIn => _status == AuthStatus.loggedIn;

  /// Value of the "Remember me" checkbox from the last login.
  bool get rememberMe => _settings.rememberMe;

  /// True when the app talks to a real server, so the login page can offer
  /// the "Server" address field. Hidden for the mock/offline mode.
  bool get canConfigureServer => _api is HttpNexaApi;

  /// Server address saved from the login page (null -> built-in defaults).
  /// Always normalised, so a stored "10.200.179.74" still shows ":3000".
  String? get serverBaseUrl =>
      AppConfig.normalizeBaseUrl(_settings.serverBaseUrl);

  /// Persist and immediately use a new backend address, e.g. the PC's LAN IP
  /// `192.168.1.10:3000`, so a phone on Wi-Fi needs no USB cable.
  /// Passing null/empty restores the built-in candidates.
  Future<void> setServerBaseUrl(String? raw) async {
    final normalized = AppConfig.normalizeBaseUrl(raw);
    await _settings.setServerBaseUrl(normalized);

    final api = _api;
    if (api is HttpNexaApi) {
      api.preferBaseUrl(normalized);
    }
    notifyListeners();
  }

  Future<void>? _backgroundPurge;

  /// Call once at app start, before showing the first screen.
  ///
  /// A saved session is only restored when the user ticked "Remember me";
  /// otherwise the leftover token and cached data are discarded.
  ///
  /// [hasSession] lets the caller start the (relatively slow) secure-storage
  /// read in parallel with other startup work.
  Future<void> restore({bool? hasSession}) async {
    final storedSession = hasSession ?? await _tokens.hasSession();
    if (storedSession && _settings.rememberMe) {
      _status = AuthStatus.loggedIn;
    } else {
      if (storedSession) {
        await _tokens.clear();
        // The cache can be large; wipe it in the background so the splash
        // doesn't wait for the database. Login/logout await it before their
        // own clear so two purges never race.
        _backgroundPurge = _repository
            .clearLocalData()
            .catchError((Object _) {});
      }
      _status = AuthStatus.loggedOut;
    }
    notifyListeners();
  }

  Future<void> _awaitBackgroundPurge() async {
    final pending = _backgroundPurge;
    if (pending == null) return;
    _backgroundPurge = null;
    try {
      await pending;
    } catch (_) {
      // A failed wipe must not block login/logout; the next one retries.
    }
  }

  /// Throws AuthFailure (wrong credentials) or NetworkFailure/ServerFailure.
  Future<void> login({
    required String nim,
    required String password,
    required bool rememberMe,
  }) async {
    final session = await _api.login(nim: nim, password: password);

    // Never leave a previous account's data around.
    await _awaitBackgroundPurge();
    await _repository.clearLocalData();
    await _tokens.saveTokens(
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    );
    await _settings.setRememberMe(rememberMe);

    _status = AuthStatus.loggedIn;
    notifyListeners();
  }

  Future<void> logout() async {
    await _tokens.clear();
    await _awaitBackgroundPurge();
    await _repository.clearLocalData();
    _status = AuthStatus.loggedOut;
    notifyListeners();
  }
}

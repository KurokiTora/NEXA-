package com.example.mobile

import android.content.Context
import android.content.Intent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "com.example.mobile/background_sync"
    }

    private var channel: MethodChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val methodChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
        channel = methodChannel

        methodChannel.setMethodCallHandler { call, result ->
            val prefs = getSharedPreferences(
                NexaBackgroundSyncService.PREFS_NAME,
                Context.MODE_PRIVATE
            )

            when (call.method) {
                "startSync" -> {
                    val baseUrl = call.argument<String>("baseUrl") ?: ""
                    val accessToken = call.argument<String>("accessToken") ?: ""
                    val refreshToken = call.argument<String>("refreshToken") ?: ""
                    val rememberMe = call.argument<Boolean>("rememberMe") ?: false
                    val seen = call.argument<List<String>>("seenSignatures") ?: emptyList()

                    val editor = prefs.edit()
                        .putBoolean(NexaBackgroundSyncService.KEY_ENABLED, true)
                        .putString(NexaBackgroundSyncService.KEY_BASE_URL, baseUrl)
                        .putString(NexaBackgroundSyncService.KEY_ACCESS_TOKEN, accessToken)
                        .putString(NexaBackgroundSyncService.KEY_REFRESH_TOKEN, refreshToken)
                        .putBoolean(NexaBackgroundSyncService.KEY_REMEMBER_ME, rememberMe)

                    if (seen.isNotEmpty()) {
                        val merged = HashSet(
                            prefs.getStringSet(NexaBackgroundSyncService.KEY_SEEN_SIGNATURES, emptySet())
                                ?: emptySet()
                        )
                        merged.addAll(seen)
                        editor.putStringSet(NexaBackgroundSyncService.KEY_SEEN_SIGNATURES, merged)
                    }
                    editor.apply()

                    NexaBackgroundSyncService.startIfConfigured(this)
                    result.success(null)
                }

                "stopSync" -> {
                    prefs.edit()
                        .putBoolean(NexaBackgroundSyncService.KEY_ENABLED, false)
                        .remove(NexaBackgroundSyncService.KEY_ACCESS_TOKEN)
                        .remove(NexaBackgroundSyncService.KEY_REFRESH_TOKEN)
                        .remove(NexaBackgroundSyncService.KEY_SEEN_SIGNATURES)
                        .putLong(NexaBackgroundSyncService.KEY_LAST_VERSION, -1L)
                        .apply()
                    stopService(Intent(this, NexaBackgroundSyncService::class.java))
                    result.success(null)
                }

                "updateTokens" -> {
                    val baseUrl = call.argument<String>("baseUrl")
                    val accessToken = call.argument<String>("accessToken") ?: ""
                    val refreshToken = call.argument<String>("refreshToken") ?: ""
                    val editor = prefs.edit()
                        .putString(NexaBackgroundSyncService.KEY_ACCESS_TOKEN, accessToken)
                        .putString(NexaBackgroundSyncService.KEY_REFRESH_TOKEN, refreshToken)
                    if (!baseUrl.isNullOrBlank()) {
                        editor.putString(NexaBackgroundSyncService.KEY_BASE_URL, baseUrl)
                    }
                    editor.apply()
                    result.success(null)
                }

                "updateSeenSignatures" -> {
                    val seen = call.argument<List<String>>("seenSignatures") ?: emptyList()
                    prefs.edit()
                        .putStringSet(
                            NexaBackgroundSyncService.KEY_SEEN_SIGNATURES,
                            HashSet(seen)
                        )
                        .apply()
                    result.success(null)
                }

                "getSeenSignatures" -> {
                    val seen = prefs.getStringSet(
                        NexaBackgroundSyncService.KEY_SEEN_SIGNATURES,
                        emptySet()
                    ) ?: emptySet()
                    result.success(ArrayList(seen))
                }

                "getInitialPayload" -> {
                    val payload = intent?.getStringExtra("nexa_payload")
                    if (payload != null) {
                        intent?.removeExtra("nexa_payload")
                    }
                    result.success(payload)
                }

                else -> result.notImplemented()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val payload = intent.getStringExtra("nexa_payload")
        if (!payload.isNullOrBlank()) {
            intent.removeExtra("nexa_payload")
            channel?.invokeMethod("onNotificationTap", payload)
        }
    }
}

package com.example.mobile

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.max

class NexaBackgroundSyncService : Service() {

    companion object {
        const val PREFS_NAME = "nexa_bg_sync"
        const val KEY_ENABLED = "enabled"
        const val KEY_BASE_URL = "base_url"
        const val KEY_ACCESS_TOKEN = "access_token"
        const val KEY_REFRESH_TOKEN = "refresh_token"
        const val KEY_REMEMBER_ME = "remember_me"
        const val KEY_SEEN_SIGNATURES = "seen_signatures"
        const val KEY_LAST_VERSION = "last_version"
        const val KEY_WARNED_EXP = "warned_exp"
        const val KEY_EXPIRED_EXP = "expired_exp"

        private const val FG_CHANNEL_ID = "nexa_background_sync"
        private const val FEEDBACK_CHANNEL_ID = "nexa_feedback"
        private const val SESSION_CHANNEL_ID = "nexa_session"

        private const val FG_NOTIFICATION_ID = 90001
        private const val SESSION_WARNING_ID = 300001
        private const val SESSION_EXPIRED_ID = 300002

        private const val POLL_INTERVAL_MS = 5000L
        private const val CONNECT_TIMEOUT_MS = 5000
        private const val READ_TIMEOUT_MS = 8000

        fun startIfConfigured(context: Context) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val enabled = prefs.getBoolean(KEY_ENABLED, false)
            val baseUrl = prefs.getString(KEY_BASE_URL, "") ?: ""
            val accessToken = prefs.getString(KEY_ACCESS_TOKEN, "") ?: ""
            if (!enabled || baseUrl.isBlank() || accessToken.isBlank()) return

            val intent = Intent(context, NexaBackgroundSyncService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }

    @Volatile
    private var running = false
    private var workerThread: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val enabled = prefs.getBoolean(KEY_ENABLED, false)
        val accessToken = prefs.getString(KEY_ACCESS_TOKEN, "") ?: ""
        if (!enabled || accessToken.isBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }

        val fgNotification = buildForegroundNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                FG_NOTIFICATION_ID,
                fgNotification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(FG_NOTIFICATION_ID, fgNotification)
        }

        if (!running) {
            running = true
            workerThread = Thread({ runSyncLoop() }, "NexaBgSyncWorker").apply {
                isDaemon = true
                start()
            }
        }

        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        workerThread?.interrupt()
        workerThread = null
        super.onDestroy()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val enabled = prefs.getBoolean(KEY_ENABLED, false)
        val rememberMe = prefs.getBoolean(KEY_REMEMBER_ME, false)
        val accessToken = prefs.getString(KEY_ACCESS_TOKEN, "") ?: ""
        if (!enabled || !rememberMe || accessToken.isBlank()) return

        try {
            val restartIntent = Intent(applicationContext, NexaBackgroundSyncService::class.java)
            val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_ONE_SHOT
            }
            val pending = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                PendingIntent.getForegroundService(applicationContext, 1, restartIntent, pendingFlags)
            } else {
                PendingIntent.getService(applicationContext, 1, restartIntent, pendingFlags)
            }
            val alarm = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarm.set(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + 1500L,
                pending
            )
        } catch (_: Exception) {
            // Best-effort restart when task is swiped away.
        }
    }

    private fun runSyncLoop() {
        var didInitialCatchUp = false

        while (running) {
            try {
                val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val enabled = prefs.getBoolean(KEY_ENABLED, false)
                val baseUrl = (prefs.getString(KEY_BASE_URL, "") ?: "").trimEnd('/')
                val accessToken = prefs.getString(KEY_ACCESS_TOKEN, "") ?: ""
                val refreshToken = prefs.getString(KEY_REFRESH_TOKEN, "") ?: ""
                val rememberMe = prefs.getBoolean(KEY_REMEMBER_ME, false)

                if (!enabled || baseUrl.isBlank() || accessToken.isBlank()) {
                    stopSelf()
                    break
                }

                // 1. Check local JWT expiry so warning/expired alerts fire even offline.
                val sessionToken = if (rememberMe && refreshToken.isNotBlank()) refreshToken else accessToken
                if (!checkJwtSessionState(sessionToken)) {
                    clearTokensAndStop()
                    break
                }

                // 2. Poll version endpoint and fetch courses if changed (or initial catch-up).
                val currentVersion = fetchVersion(baseUrl)
                val lastVersion = prefs.getLong(KEY_LAST_VERSION, -1L)

                val shouldFetch = if (!didInitialCatchUp) {
                    didInitialCatchUp = true
                    if (currentVersion != null && lastVersion == -1L) {
                        prefs.edit().putLong(KEY_LAST_VERSION, currentVersion).apply()
                    }
                    true
                } else {
                    currentVersion != null && currentVersion != lastVersion
                }

                if (shouldFetch) {
                    if (currentVersion != null) {
                        prefs.edit().putLong(KEY_LAST_VERSION, currentVersion).apply()
                    }
                    val ok = syncCoursesAndNotify(baseUrl, accessToken, refreshToken)
                    if (!ok) {
                        // Refresh failed with 401 -> session expired notification already shown.
                        clearTokensAndStop()
                        break
                    }
                }
            } catch (_: InterruptedException) {
                break
            } catch (_: Exception) {
                // Network hiccup: keep waiting and retry next interval.
            }

            try {
                Thread.sleep(POLL_INTERVAL_MS)
            } catch (_: InterruptedException) {
                break
            }
        }
    }

    private fun checkJwtSessionState(token: String): Boolean {
        val claims = decodeJwtClaims(token) ?: return true
        val exp = claims.optLong("exp", 0L)
        if (exp <= 0L) return true
        val iat = claims.optLong("iat", 0L)
        val nowSec = System.currentTimeMillis() / 1000L

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (nowSec >= exp) {
            val notifiedExp = prefs.getLong(KEY_EXPIRED_EXP, 0L)
            if (notifiedExp != exp) {
                prefs.edit().putLong(KEY_EXPIRED_EXP, exp).apply()
                showSessionNotification(
                    id = SESSION_EXPIRED_ID,
                    title = "Sesi Berakhir",
                    body = "Session Anda telah habis, mohon login ulang lagi.",
                    payload = "session:expired"
                )
            }
            return false
        }

        val lifetime = if (iat in 1 until exp) exp - iat else 0L
        val leadSeconds = when {
            lifetime <= 0L -> 900L
            lifetime >= 7200L -> 900L // 15 minutes before expiry
            else -> max(15L, (lifetime * 0.2).toLong())
        }

        if (nowSec >= (exp - leadSeconds)) {
            val warnedExp = prefs.getLong(KEY_WARNED_EXP, 0L)
            if (warnedExp != exp) {
                prefs.edit().putLong(KEY_WARNED_EXP, exp).apply()
                showSessionNotification(
                    id = SESSION_WARNING_ID,
                    title = "Sesi Hampir Habis",
                    body = "Session sebentar lagi habis, mohon login ulang lagi.",
                    payload = "session:warning"
                )
            }
        }
        return true
    }

    private fun fetchVersion(baseUrl: String): Long? {
        val conn = (URL("$baseUrl/meta/version").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            setRequestProperty("Accept", "application/json")
        }
        return try {
            if (conn.responseCode != 200) null
            else {
                val body = readBody(conn)
                val json = JSONObject(body)
                if (json.has("version")) json.optLong("version", -1L).takeIf { it >= 0L } else null
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun syncCoursesAndNotify(
        baseUrl: String,
        initialAccess: String,
        initialRefresh: String
    ): Boolean {
        var access = initialAccess
        var refresh = initialRefresh

        var result = httpGet("$baseUrl/student/courses", access)
        if (result.first == 401 && refresh.isNotBlank()) {
            val refreshed = refreshTokens(baseUrl, refresh)
            if (refreshed == null) {
                showSessionNotification(
                    id = SESSION_EXPIRED_ID,
                    title = "Sesi Berakhir",
                    body = "Session Anda telah habis, mohon login ulang lagi.",
                    payload = "session:expired"
                )
                return false
            }
            access = refreshed.first
            refresh = refreshed.second
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putString(KEY_ACCESS_TOKEN, access)
                .putString(KEY_REFRESH_TOKEN, refresh)
                .apply()
            result = httpGet("$baseUrl/student/courses", access)
        }

        if (result.first == 401) {
            showSessionNotification(
                id = SESSION_EXPIRED_ID,
                title = "Sesi Berakhir",
                body = "Session Anda telah habis, mohon login ulang lagi.",
                payload = "session:expired"
            )
            return false
        }

        if (result.first != 200 || result.second.isBlank()) return true

        val courses = JSONArray(result.second)
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val seen = HashSet(prefs.getStringSet(KEY_SEEN_SIGNATURES, emptySet()) ?: emptySet())
        val hadBaseline = seen.isNotEmpty()
        var changed = false

        for (i in 0 until courses.length()) {
            val course = courses.optJSONObject(i) ?: continue
            val courseId = course.optInt("id", 0)
            val courseName = course.optString("name", "Mata Kuliah")
            val feedbacks = course.optJSONArray("feedback") ?: continue

            for (j in 0 until feedbacks.length()) {
                val fb = feedbacks.optJSONObject(j) ?: continue
                val title = fb.optString("title", "")
                val body = fb.optString("body", "")
                if (title.isBlank() && body.isBlank()) continue

                val signature = "$courseId|$title|$body"
                if (!seen.contains(signature)) {
                    seen.add(signature)
                    changed = true
                    if (hadBaseline) {
                        showFeedbackNotification(courseId, courseName, title, signature)
                    }
                }
            }
        }

        if (changed) {
            prefs.edit().putStringSet(KEY_SEEN_SIGNATURES, seen).apply()
        }
        return true
    }

    private fun refreshTokens(baseUrl: String, refreshToken: String): Pair<String, String>? {
        val conn = (URL("$baseUrl/auth/refresh").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(JSONObject().put("refreshToken", refreshToken).toString())
            }
            if (conn.responseCode != 200) null
            else {
                val json = JSONObject(readBody(conn))
                val nextAccess = json.optString("accessToken", "")
                val nextRefresh = json.optString("refreshToken", "")
                if (nextAccess.isBlank() || nextRefresh.isBlank()) null
                else Pair(nextAccess, nextRefresh)
            }
        } catch (_: Exception) {
            null
        } finally {
            conn.disconnect()
        }
    }

    private fun httpGet(urlString: String, accessToken: String): Pair<Int, String> {
        val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            val code = conn.responseCode
            val body = if (code in 200..299) readBody(conn) else ""
            Pair(code, body)
        } finally {
            conn.disconnect()
        }
    }

    private fun readBody(conn: HttpURLConnection): String {
        val stream = conn.inputStream ?: return ""
        return BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
    }

    private fun decodeJwtClaims(token: String): JSONObject? {
        val parts = token.split(".")
        if (parts.size < 2) return null
        return try {
            val decoded = Base64.decode(
                parts[1],
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
            )
            JSONObject(String(decoded, Charsets.UTF_8))
        } catch (_: Exception) {
            null
        }
    }

    private fun clearTokensAndStop() {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putBoolean(KEY_ENABLED, false)
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .apply()
        stopSelf()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val fgChannel = NotificationChannel(
            FG_CHANNEL_ID,
            "Background Sync",
            NotificationManager.IMPORTANCE_MIN
        ).apply {
            description = "Keeps NEXA notification sync active when app is closed"
            setShowBadge(false)
        }
        nm.createNotificationChannel(fgChannel)

        val feedbackChannel = NotificationChannel(
            FEEDBACK_CHANNEL_ID,
            "Feedback Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Notifications when new lecturer feedback is available"
        }
        nm.createNotificationChannel(feedbackChannel)

        val sessionChannel = NotificationChannel(
            SESSION_CHANNEL_ID,
            "Session Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Alerts when your login session is about to expire or has expired"
        }
        nm.createNotificationChannel(sessionChannel)
    }

    private fun buildForegroundNotification(): Notification {
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val contentIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingFlags)

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, FG_CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        builder
            .setSmallIcon(applicationInfo.icon)
            .setContentTitle("NEXA Aktif")
            .setContentText("Sinkronisasi notifikasi berjalan di latar belakang")
            .setContentIntent(contentIntent)
            .setOngoing(true)

        return builder.build()
    }

    private fun showFeedbackNotification(
        courseId: Int,
        courseName: String,
        noteTitle: String,
        signature: String
    ) {
        val h = signature.hashCode() and 0x7fffffff
        val id = 200000 + (h % 100000)
        showAlertNotification(
            id = id,
            channelId = FEEDBACK_CHANNEL_ID,
            title = "Feedback baru: $courseName",
            body = noteTitle,
            payload = "feedback:$courseId"
        )
    }

    private fun showSessionNotification(
        id: Int,
        title: String,
        body: String,
        payload: String
    ) {
        showAlertNotification(
            id = id,
            channelId = SESSION_CHANNEL_ID,
            title = title,
            body = body,
            payload = payload
        )
    }

    private fun showAlertNotification(
        id: Int,
        channelId: String,
        title: String,
        body: String,
        payload: String
    ) {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("nexa_payload", payload)
        }
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val contentIntent = PendingIntent.getActivity(this, id, intent, pendingFlags)

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this).setPriority(Notification.PRIORITY_HIGH)
        }

        val notification = builder
            .setSmallIcon(applicationInfo.icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(contentIntent)
            .build()

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(id, notification)
    }
}

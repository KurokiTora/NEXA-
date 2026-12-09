package com.example.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class NexaBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            val prefs = context.getSharedPreferences(
                NexaBackgroundSyncService.PREFS_NAME,
                Context.MODE_PRIVATE
            )
            val rememberMe = prefs.getBoolean(NexaBackgroundSyncService.KEY_REMEMBER_ME, false)
            if (rememberMe) {
                NexaBackgroundSyncService.startIfConfigured(context)
            }
        }
    }
}

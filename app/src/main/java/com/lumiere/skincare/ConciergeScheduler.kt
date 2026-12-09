package com.lumiere.skincare

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.work.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.concurrent.TimeUnit

class ConciergeNotificationWorker(
    context: Context,
    params: WorkerParameters
) : Worker(context, params) {

    override fun doWork(): Result {
        val slot = inputData.getString("SLOT") ?: "MORNING"
        val title = inputData.getString("TITLE") ?: "LUMIÈRE Skincare"
        val message = inputData.getString("MESSAGE") ?: "Time for your daily skincare ritual."
        val prefs = applicationContext.getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)

        val cal = Calendar.getInstance()
        val todayKey = String.format(
            "%04d-%02d-%02d",
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH)
        )
        if (slot == "MORNING" && prefs.getString("last_am_date", "") == todayKey) {
            return Result.success()
        }
        if (slot == "NIGHT" && prefs.getString("last_pm_date", "") == todayKey) {
            return Result.success()
        }
        if (slot != "NIGHT") {
            val lastLogMs = prefs.getLong("last_ritual_ts", 0L)
            val hoursSinceLast = (System.currentTimeMillis() - lastLogMs) / (1000.0 * 60.0 * 60.0)
            if (hoursSinceLast < 2.0) {
                return Result.success()
            }
        }

        ConciergeScheduler.sendImmediateNotification(applicationContext, slot, title, message)
        return Result.success()
    }
}

object ConciergeScheduler {
    private const val CHANNEL_ID = "lumiere_reminders_v14"

    private val defaultRemindersJson = """[
        {"id":"MORNING","time":"07:00","enabled":true,"title":"Your skin is still asleep","message":"Heyy you woke up already, but your skin is still sleeping beneath a layer of dead cells. Complete your skincare to peel them off."},
        {"id":"UV","time":"10:00","enabled":true,"title":"Warning: The sun is attacking","message":"Warning ⚠️ The sun is attacking your skin. Prepare quickly and set up the barriers—apply your sunscreen so you can look directly in the eyes of the sun."},
        {"id":"BATH","time":"13:00","enabled":true,"title":"Post-bath hydration lock","message":"Heyyy you bathed already and wow you cleansed your face also! Now quickly apply that moisturizer—didn't you want glass skin?"},
        {"id":"NIGHT","time":"20:00","enabled":true,"title":"Night shift skin repair","message":"Your skin cells are clocking in for the night shift. Don't send them to work empty-handed—apply your serum and seal the barrier."}
    ]"""

    fun markRitualLogged(context: Context, period: String? = null) {
        val prefs = context.getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)
        val cal = Calendar.getInstance()
        val todayKey = String.format(
            "%04d-%02d-%02d",
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH)
        )
        val resolvedPeriod = period ?: if (cal.get(Calendar.HOUR_OF_DAY) < 16) "AM" else "PM"
        val editor = prefs.edit().putLong("last_ritual_ts", System.currentTimeMillis())
        if (resolvedPeriod == "PM") editor.putString("last_pm_date", todayKey)
        else editor.putString("last_am_date", todayKey)
        editor.apply()
    }

    fun scheduleFromPrefs(context: Context) {
        val prefs = context.getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)
        val json = prefs.getString("reminders_json", null) ?: defaultRemindersJson
        updateReminders(context, json)
    }

    fun updateReminders(context: Context, remindersJson: String) {
        val prefs = context.getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)
        prefs.edit().putString("reminders_json", remindersJson).apply()

        try {
            val arr = JSONArray(remindersJson)
            for (i in 0 until arr.length()) {
                val item: JSONObject = arr.getJSONObject(i)
                val id = item.optString("id", "SLOT_$i")
                val time = item.optString("time", "08:00")
                val enabled = item.optBoolean("enabled", true)
                val title = item.optString("title", "LUMIÈRE Reminder")
                val message = item.optString("message", "Complete your skincare ritual.")

                val workName = "lumiere_v14_$id"
                if (!enabled) {
                    WorkManager.getInstance(context).cancelUniqueWork(workName)
                } else {
                    scheduleSlot(context, workName, id, time, title, message)
                }
            }
        } catch (_: Exception) { }
    }

    private fun scheduleSlot(
        context: Context,
        workName: String,
        slot: String,
        hhmm: String,
        title: String,
        message: String
    ) {
        val parts = hhmm.split(":")
        val hour = parts.getOrNull(0)?.toIntOrNull() ?: 8
        val minute = parts.getOrNull(1)?.toIntOrNull() ?: 0

        val now = Calendar.getInstance()
        val target = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (before(now)) add(Calendar.DAY_OF_YEAR, 1)
        }
        val initialDelay = (target.timeInMillis - now.timeInMillis).coerceAtLeast(1000L)

        val request = PeriodicWorkRequestBuilder<ConciergeNotificationWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(initialDelay, TimeUnit.MILLISECONDS)
            .setInputData(
                workDataOf(
                    "SLOT" to slot,
                    "TITLE" to title,
                    "MESSAGE" to message
                )
            )
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            workName,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }

    fun sendImmediateNotification(context: Context, slot: String, title: String, body: String) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val channel = NotificationChannel(
            CHANNEL_ID,
            "LUMIÈRE Skincare Reminders",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Daily skincare ritual reminders"
            enableVibration(true)
        }
        manager.createNotificationChannel(channel)

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            slot.hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .build()

        manager.notify(slot.hashCode() + (System.currentTimeMillis() % 1000).toInt(), notification)
    }
}

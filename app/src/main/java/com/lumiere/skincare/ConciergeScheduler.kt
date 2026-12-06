package com.lumiere.skincare

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.work.*
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

class ConciergeNotificationWorker(
    context: Context,
    params: WorkerParameters
) : Worker(context, params) {

    override fun doWork(): Result {
        val slot = inputData.getString("SLOT") ?: "MORNING"
        val prefs = applicationContext.getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)
        val vibe = prefs.getString("vibe", "playful") ?: "playful"

        // Context-Aware Smart Suppression: check if user already logged a ritual in the last 3 hours
        val lastLogMs = prefs.getLong("last_ritual_ts", 0L)
        val hoursSinceLast = (System.currentTimeMillis() - lastLogMs) / (1000.0 * 60.0 * 60.0)
        if (hoursSinceLast < 2.5) {
            return Result.success()
        }

        ConciergeScheduler.sendImmediateNotification(applicationContext, slot, vibe)
        return Result.success()
    }
}

object ConciergeScheduler {
    private const val CHANNEL_ID = "lumiere_concierge_v3"

    fun markRitualLogged(context: Context) {
        val prefs = context.getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)
        prefs.edit().putLong("last_ritual_ts", System.currentTimeMillis()).apply()
    }

    fun setVibe(context: Context, vibe: String) {
        val prefs = context.getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)
        prefs.edit().putString("vibe", vibe).apply()
    }

    fun scheduleAllDailyWindows(context: Context) {
        scheduleSlot(context, "MORNING", 7, 30)
        scheduleSlot(context, "UV_10AM", 10, 0)
        scheduleSlot(context, "BATH_2PM", 14, 0)
        scheduleSlot(context, "NIGHT", 22, 0)
    }

    private fun scheduleSlot(context: Context, slot: String, hour: Int, minute: Int) {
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
            .setInputData(workDataOf("SLOT" to slot))
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "lumiere_v3_$slot",
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun sendImmediateNotification(context: Context, slot: String, vibe: String) {
        val (title, body) = pickScript(slot, vibe)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val channel = NotificationChannel(
            CHANNEL_ID,
            "LUMIÈRE Skin Concierge",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Built-in daily skincare ritual alerts"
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

    private fun pickScript(slot: String, vibe: String): Pair<String, String> {
        return when (vibe) {
            "luxury" -> when (slot) {
                "MORNING" -> "Morning Atelier" to "Awaken your complexion with a gentle cleanse and luminous morning hydration."
                "UV_10AM" -> "Solar Protection" to "Mid-morning light is peaking. Apply your invisible UV shield to preserve radiance."
                "BATH_2PM" -> "Post-Bath Infusion" to "While your skin is still dewy, seal in lasting moisture for a glass-skin finish."
                else -> "Evening Restoration" to "Unwind with your evening actives and let your skin barrier repair overnight."
            }
            "ruthless" -> when (slot) {
                "MORNING" -> "No excuses. Wash up." to "Your face still has last night's oil and dead cells. 2 minutes. Go."
                "UV_10AM" -> "UV Damage Incoming" to "Skipping sunscreen today means undoing a month of serums. Apply SPF now."
                "BATH_2PM" -> "Don't let it dry out" to "You literally just washed your face. Put moisturizer on before your barrier tightens."
                else -> "Clock in for Night Shift" to "Your 3D bottles don't fill themselves. Finish tonight's ritual before bed."
            }
            else -> when (slot) {
                "MORNING" -> listOf(
                    "Your skin is still asleep ✨" to "Heyy you woke up already, but your skin is still sleeping beneath a layer of dead cells. Complete your skincare to peel them off.",
                    "Rise & Glow 🌅" to "Good morning! Your pores are waiting for that fresh cleanse—don't leave them hanging."
                ).random()
                "UV_10AM" -> listOf(
                    "Warning ⚠️ The Sun is Attacking" to "Prepare quickly and set up the barriers! Apply your sunscreen so you can look directly in the eyes of the sun.",
                    "UV Shield Alert ☀️" to "The sun is out there plotting against your glow. Drop that SPF layer right now."
                ).random()
                "BATH_2PM" -> listOf(
                    "Glass Skin Check 💧" to "Heyyy you bathed already and wow you cleansed your face also! Now quickly apply that moisturizer—didn't you want glass skin?",
                    "Hydration Window Open 🫧" to "Post-bath damp skin is basically a sponge. Lock in your moisturizer before the magic fades!"
                ).random()
                else -> listOf(
                    "Night Shift Calling 🌙" to "Your skin cells are clocking in for the night shift. Don't send them to work empty-handed—infuse your serum!",
                    "One Last Ritual ✨" to "Wash the whole day off and watch your glass bottles climb tonight."
                ).random()
            }
        }
    }
}

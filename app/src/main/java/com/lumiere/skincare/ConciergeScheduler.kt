package com.lumiere.skincare

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.work.*
import java.util.Calendar
import java.util.concurrent.TimeUnit

class ConciergeNotificationWorker(
    context: Context,
    params: WorkerParameters
) : Worker(context, params) {

    override fun doWork(): Result {
        val slot = inputData.getString("SLOT") ?: "MORNING"
        val (title, body) = pickScript(slot)
        sendNotification(title, body)
        return Result.success()
    }

    private fun pickScript(slot: String): Pair<String, String> = when (slot) {
        "MORNING" -> listOf(
            "Your skin is still asleep ✨" to "Heyy you woke up already, but your skin is still sleeping beneath a layer of dead cells. Complete your skincare to peel them off.",
            "Dawn Ritual Ready 🌅" to "Fresh morning, fresh barrier. Give your skin 2 minutes of glass-skin discipline."
        ).random()
        "UV_10AM" -> listOf(
            "Warning ⚠️ UV Attack" to "The sun is attacking your skin. Set up the barriers—apply your sunscreen so you can look directly in the eyes of the sun.",
            "SPF Shield Check ☀️" to "UV index is climbing. Lock in your invisible shield before stepping out."
        ).random()
        "BATH_2PM" -> listOf(
            "Post-Bath Hydration Lock 💧" to "Heyyy you bathed already and cleansed your face too! Now quickly apply that moisturizer—didn't you want glass skin?",
            "Seal the Moisture 🫧" to "Damp skin absorbs hydration 10x better. Apply your moisturizer right now."
        ).random()
        else -> listOf(
            "Night Shift Repair 🌙" to "Your skin cells are clocking in for the night shift. Drop the serum and seal the barrier.",
            "Obsidian Recovery ✨" to "Wash the day off. Your 3D bottles are waiting for tonight's infusion."
        ).random()
    }

    private fun sendNotification(title: String, body: String) {
        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "lumiere_concierge"
        val channel = NotificationChannel(channelId, "LUMIÈRE Skin Concierge", NotificationManager.IMPORTANCE_HIGH)
        manager.createNotificationChannel(channel)

        val notification = NotificationCompat.Builder(applicationContext, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        manager.notify(title.hashCode(), notification)
    }
}

object ConciergeScheduler {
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
            if (before(now)) add(Calendar.DAY_OF_YEAR, 1)
        }
        val initialDelay = target.timeInMillis - now.timeInMillis

        val request = PeriodicWorkRequestBuilder<ConciergeNotificationWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(initialDelay, TimeUnit.MILLISECONDS)
            .setInputData(workDataOf("SLOT" to slot))
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "concierge_$slot",
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }
}

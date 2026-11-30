package com.outing

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class OutingMessagingService : FirebaseMessagingService() {
    companion object {
        const val channelId = "outing_activity"
        const val openNotification = "com.outing.OPEN_NOTIFICATION"

        fun createChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                manager.createNotificationChannel(
                    NotificationChannel(channelId, context.getString(R.string.notification_channel_activity), NotificationManager.IMPORTANCE_DEFAULT).apply {
                        description = context.getString(R.string.notification_channel_activity_description)
                    }
                )
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val alert = message.notification ?: return
        val id = message.data["notification_id"]?.toLongOrNull()?.takeIf { it > 0 }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!manager.areNotificationsEnabled()) return
        createChannel(this)
        val route = Uri.Builder().scheme("outing").authority("notifications")
        if (id != null) route.appendPath(id.toString())
        val open = Intent(this, MainActivity::class.java).setAction(openNotification).setData(route.build())
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("notification_id", id?.toString())
            .putExtra("kind", message.data["kind"])
        val tap = PendingIntent.getActivity(this, 0, open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notice = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.ic_push)
            .setColor(getColor(R.color.outing_notification_accent))
            .setContentTitle(alert.title ?: getString(R.string.app_name))
            .setContentText(alert.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(alert.body))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .setContentIntent(tap)
            .build()
        manager.notify("outing-${id?.toString() ?: message.messageId}", 0, notice)
    }
}

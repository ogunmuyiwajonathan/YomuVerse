package app.yomuverse.android

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.yomuverse.source.UpdateGroupRow

/**
 * All user-facing notifications: new chapters (one per title, grouped, plus a summary) and
 * chapter download progress / completion / failure with a Retry action. Every call is a no-op
 * when the user has not granted notification permission; the in-app screens still work.
 */
object Notifier {
    const val CHANNEL_UPDATES = "new_chapters"
    const val CHANNEL_DOWNLOADS = "downloads"

    private const val GROUP_UPDATES = "yomuverse.updates"
    private const val ID_UPDATES_SUMMARY = 4100
    private const val ID_UPDATES_BASE = 4200
    private const val ID_DOWNLOAD = 4300

    private val postedUpdateIds = HashSet<Int>()

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_UPDATES, "New chapters", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Tells you when a title in your library has new chapters."
            },
        )
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_DOWNLOADS, "Downloads", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Progress and results for chapter downloads."
            },
        )
    }

    fun hasPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun deepLinkIntent(context: Context, uri: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse(uri)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        return PendingIntent.getActivity(
            context,
            uri.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    @Synchronized
    fun notifyNewChapters(context: Context, groups: List<UpdateGroupRow>) {
        if (groups.isEmpty() || !hasPermission(context)) return
        val manager = NotificationManagerCompat.from(context)
        val summaryLines = ArrayList<String>()
        var index = 0
        for (group in groups) {
            val count = group.chapters.size
            val newest = group.chapters.firstOrNull()?.chapterName ?: ""
            val text = if (count == 1) "1 new chapter · $newest" else "$count new chapters · newest: $newest"
            val id = ID_UPDATES_BASE + (index++ % 500)
            val builder = NotificationCompat.Builder(context, CHANNEL_UPDATES)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(group.title)
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText("$text\nTap to open the title."))
                .setContentIntent(deepLinkIntent(context, "yomuverse://manga/${group.mangaId}"))
                .setAutoCancel(true)
                .setGroup(GROUP_UPDATES)
                .setGroupSummary(false)
                .setOnlyAlertOnce(true)
            manager.notify(id, builder.build())
            postedUpdateIds.add(id)
            summaryLines.add("${group.title}: $text")
        }
        val summary = NotificationCompat.Builder(context, CHANNEL_UPDATES)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(
                if (groups.size == 1) groups.first().title else "${groups.size} titles have new chapters",
            )
            .setContentText(summaryLines.firstOrNull() ?: "")
            .setStyle(
                NotificationCompat.InboxStyle().also { style ->
                    summaryLines.take(5).forEach { style.addLine(it) }
                },
            )
            .setContentIntent(deepLinkIntent(context, "yomuverse://updates"))
            .setAutoCancel(true)
            .setGroup(GROUP_UPDATES)
            .setGroupSummary(true)
        manager.notify(ID_UPDATES_SUMMARY, summary.build())
        postedUpdateIds.add(ID_UPDATES_SUMMARY)
    }

    @Synchronized
    fun clearUpdateNotifications(context: Context) {
        val manager = NotificationManagerCompat.from(context)
        for (id in postedUpdateIds) manager.cancel(id)
        postedUpdateIds.clear()
    }

    fun downloadStarted(context: Context, request: DownloadRequest, total: Int) {
        if (!hasPermission(context)) return
        val builder = NotificationCompat.Builder(context, CHANNEL_DOWNLOADS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Downloading ${request.chapterTitle}")
            .setContentText(request.mangaTitle)
            .setProgress(total.coerceAtLeast(1), 0, total <= 0)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(deepLinkIntent(context, "yomuverse://manga/${request.mangaId}"))
        NotificationManagerCompat.from(context).notify(ID_DOWNLOAD, builder.build())
    }

    fun downloadProgress(context: Context, request: DownloadRequest, done: Int, total: Int) {
        if (!hasPermission(context)) return
        val builder = NotificationCompat.Builder(context, CHANNEL_DOWNLOADS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Downloading ${request.chapterTitle}")
            .setContentText("${request.mangaTitle} · page $done of $total")
            .setProgress(total.coerceAtLeast(1), done, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(deepLinkIntent(context, "yomuverse://manga/${request.mangaId}"))
        NotificationManagerCompat.from(context).notify(ID_DOWNLOAD, builder.build())
    }

    fun downloadComplete(context: Context, request: DownloadRequest) {
        if (!hasPermission(context)) return
        val builder = NotificationCompat.Builder(context, CHANNEL_DOWNLOADS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Download complete")
            .setContentText("${request.chapterTitle} · ${request.mangaTitle} is ready offline.")
            .setContentIntent(deepLinkIntent(context, "yomuverse://manga/${request.mangaId}"))
            .setAutoCancel(true)
        NotificationManagerCompat.from(context).notify(ID_DOWNLOAD, builder.build())
    }

    fun downloadFailed(context: Context, request: DownloadRequest, message: String) {
        if (!hasPermission(context)) return
        val retry = PendingIntent.getBroadcast(
            context,
            request.key.hashCode(),
            request.toRetryIntent(context),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = NotificationCompat.Builder(context, CHANNEL_DOWNLOADS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Download failed")
            .setContentText("${request.mangaTitle} · ${request.chapterTitle}: $message")
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("${request.mangaTitle} · ${request.chapterTitle}\n$message"),
            )
            .setContentIntent(deepLinkIntent(context, "yomuverse://manga/${request.mangaId}"))
            .addAction(0, "Retry", retry)
            .setAutoCancel(true)
        NotificationManagerCompat.from(context).notify(ID_DOWNLOAD, builder.build())
    }
}

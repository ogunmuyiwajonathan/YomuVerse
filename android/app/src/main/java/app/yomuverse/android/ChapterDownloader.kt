package app.yomuverse.android

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import app.yomuverse.source.DownloadStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray

/**
 * Downloads one chapter: fetches the page list when the caller did not supply it, saves the
 * images through DownloadStore (which records progress/failure in the shared database) and
 * posts the progress, complete and failed notifications.
 */
object ChapterDownloader {
    private const val TAG = "YomuDownload"

    suspend fun download(context: Context, request: DownloadRequest): String = withContext(Dispatchers.IO) {
        val app = context.applicationContext
        var pages = request.pages
        if (pages.isEmpty()) {
            val arr = JSONArray(YomuApp.host.pages(request.sourceId, request.chapterUrl))
            pages = (0 until arr.length()).mapNotNull { i ->
                arr.optJSONObject(i)?.optString("imageUrl")?.takeIf { it.isNotEmpty() }
            }
        }
        if (pages.isEmpty()) error("This chapter returned no pages.")
        Notifier.downloadStarted(app, request, pages.size)
        try {
            val result = DownloadStore(app).save(
                key = request.key,
                mangaTitle = request.mangaTitle,
                chapterTitle = request.chapterTitle,
                sourceId = request.sourceId,
                mangaUrl = request.mangaUrl,
                chapterUrl = request.chapterUrl,
                pageUrls = pages,
                onProgress = { done, total -> Notifier.downloadProgress(app, request, done, total) },
            )
            Notifier.downloadComplete(app, request)
            result
        } catch (t: Throwable) {
            Notifier.downloadFailed(app, request, friendlyMessage(t))
            throw t
        }
    }

    /** Plain-language reason for a failed download (never a stack trace or raw HTTP text). */
    fun friendlyMessage(t: Throwable): String {
        val raw = (t.message ?: t.javaClass.simpleName).lowercase()
        return when {
            raw.contains("http 404") || raw.contains("http 410") -> "That chapter is no longer on the source."
            raw.contains("http 403") || raw.contains("http 401") -> "The source refused the request."
            raw.contains("http 5") -> "The source is having trouble right now."
            raw.contains("unable to resolve host") ||
                raw.contains("failed to connect") ||
                raw.contains("timeout") ||
                raw.contains("timed out") ||
                raw.contains("network") ||
                raw.contains("socket") -> "Check your connection and try again."
            else -> t.message ?: "Something went wrong while downloading."
        }
    }
}

/** Re-runs a failed chapter download from the failure notification's Retry action. */
class DownloadRetryReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != DownloadRequest.ACTION_RETRY) return
        val request = DownloadRequest.fromIntent(intent) ?: return
        val pendingResult = goAsync()
        val app = context.applicationContext
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                ChapterDownloader.download(app, request)
            } catch (t: Throwable) {
                Log.w(TAG, "Retry failed for ${request.key}", t)
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        private const val TAG = "YomuDownload"
    }
}

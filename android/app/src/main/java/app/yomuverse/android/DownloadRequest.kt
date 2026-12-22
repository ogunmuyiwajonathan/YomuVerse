package app.yomuverse.android

import android.content.Context
import android.content.Intent

/** One chapter download: what is being saved and where it came from. */
data class DownloadRequest(
    val key: String,
    val mangaId: Long,
    val mangaTitle: String,
    val chapterTitle: String,
    val sourceId: Long,
    val mangaUrl: String,
    val chapterUrl: String,
    val pages: List<String> = emptyList(),
) {
    fun toRetryIntent(context: Context): Intent = Intent(context, DownloadRetryReceiver::class.java).apply {
        action = ACTION_RETRY
        putExtra(EXTRA_KEY, key)
        putExtra(EXTRA_MANGA_ID, mangaId)
        putExtra(EXTRA_MANGA_TITLE, mangaTitle)
        putExtra(EXTRA_CHAPTER_TITLE, chapterTitle)
        putExtra(EXTRA_SOURCE_ID, sourceId)
        putExtra(EXTRA_MANGA_URL, mangaUrl)
        putExtra(EXTRA_CHAPTER_URL, chapterUrl)
    }

    companion object {
        const val ACTION_RETRY = "app.yomuverse.android.action.RETRY_DOWNLOAD"
        private const val EXTRA_KEY = "key"
        private const val EXTRA_MANGA_ID = "manga_id"
        private const val EXTRA_MANGA_TITLE = "manga_title"
        private const val EXTRA_CHAPTER_TITLE = "chapter_title"
        private const val EXTRA_SOURCE_ID = "source_id"
        private const val EXTRA_MANGA_URL = "manga_url"
        private const val EXTRA_CHAPTER_URL = "chapter_url"

        fun fromIntent(intent: Intent): DownloadRequest? {
            val key = intent.getStringExtra(EXTRA_KEY) ?: return null
            return DownloadRequest(
                key = key,
                mangaId = intent.getLongExtra(EXTRA_MANGA_ID, 0L),
                mangaTitle = intent.getStringExtra(EXTRA_MANGA_TITLE) ?: "",
                chapterTitle = intent.getStringExtra(EXTRA_CHAPTER_TITLE) ?: "",
                sourceId = intent.getLongExtra(EXTRA_SOURCE_ID, 0L),
                mangaUrl = intent.getStringExtra(EXTRA_MANGA_URL) ?: "",
                chapterUrl = intent.getStringExtra(EXTRA_CHAPTER_URL) ?: "",
                pages = emptyList(),
            )
        }
    }
}

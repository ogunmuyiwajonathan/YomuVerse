package app.yomuverse.source

import android.content.Context
import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.NetworkHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Keeps downloaded chapters on the phone: image files under files/downloads/<key>/ and the
 * index rows in the shared YomuStore `downloads` table (so widgets, workers and the web UI
 * read the same data). Reports page progress and records failures with their reason.
 */
class DownloadStore(private val context: Context) {

    private val store: YomuStore get() = YomuStore.get(context)
    private val root: File get() = File(context.filesDir, "downloads").apply { mkdirs() }

    fun listJson(): String = store.downloadsJson()

    suspend fun save(
        key: String,
        mangaTitle: String,
        chapterTitle: String,
        sourceId: Long,
        mangaUrl: String,
        chapterUrl: String,
        pageUrls: List<String>,
        onProgress: ((done: Int, total: Int) -> Unit)? = null,
    ): String = withContext(Dispatchers.IO) {
        val safeKey = key.filter { it.isLetterOrDigit() || it == '-' || it == '_' }.ifEmpty { "chapter" }
        val dir = File(root, safeKey).apply { mkdirs() }
        val client = NetworkHelper.instance.client
        val files = JSONArray()
        val total = pageUrls.size
        val source = sourceId.toString()
        val mangaId = store.mangaBySourceUrl(source, mangaUrl)?.id ?: 0L
        store.saveDownload(
            key = safeKey,
            mangaId = mangaId,
            mangaTitle = mangaTitle,
            chapterTitle = chapterTitle,
            sourceId = source,
            mangaUrl = mangaUrl,
            chapterUrl = chapterUrl,
            files = emptyList(),
            state = "downloading",
            progress = 0,
            total = total,
            error = "",
            savedAt = System.currentTimeMillis(),
        )
        try {
            pageUrls.forEachIndexed { index, url ->
                val target = File(dir, "%03d.img".format(index))
                if (!target.exists() || target.length() == 0L) {
                    val response = client.newCall(GET(url)).execute()
                    response.use { resp ->
                        if (!resp.isSuccessful) error("Image download failed (HTTP ${resp.code})")
                        val body = resp.body ?: error("Empty image response")
                        target.outputStream().use { out -> body.byteStream().copyTo(out) }
                    }
                }
                files.put(target.absolutePath)
                onProgress?.invoke(index + 1, total)
            }
        } catch (t: Throwable) {
            store.saveDownload(
                key = safeKey,
                mangaId = mangaId,
                mangaTitle = mangaTitle,
                chapterTitle = chapterTitle,
                sourceId = source,
                mangaUrl = mangaUrl,
                chapterUrl = chapterUrl,
                files = emptyList(),
                state = "failed",
                progress = 0,
                total = total,
                error = t.message ?: t.javaClass.simpleName,
                savedAt = System.currentTimeMillis(),
            )
            throw t
        }
        val savedAt = System.currentTimeMillis()
        val fileList = (0 until files.length()).map { files.optString(it) }
        store.saveDownload(
            key = safeKey,
            mangaId = mangaId,
            mangaTitle = mangaTitle,
            chapterTitle = chapterTitle,
            sourceId = source,
            mangaUrl = mangaUrl,
            chapterUrl = chapterUrl,
            files = fileList,
            state = "done",
            progress = total,
            total = total,
            error = "",
            savedAt = savedAt,
        )
        JSONObject()
            .put("key", safeKey)
            .put("mangaTitle", mangaTitle)
            .put("chapterTitle", chapterTitle)
            .put("sourceId", source)
            .put("mangaUrl", mangaUrl)
            .put("chapterUrl", chapterUrl)
            .put("files", files)
            .put("savedAt", savedAt)
            .toString()
    }

    fun delete(key: String): String {
        val safeKey = key.filter { it.isLetterOrDigit() || it == '-' || it == '_' }
        val dir = File(root, safeKey)
        if (dir.exists()) dir.deleteRecursively()
        store.deleteDownload(safeKey)
        return store.downloadsJson()
    }
}

package app.yomuverse.source

import android.content.Context
import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.NetworkHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Keeps downloaded chapters on the phone (files plus an index) for offline reading. */
class DownloadStore(private val context: Context) {

    private val root: File get() = File(context.filesDir, "downloads").apply { mkdirs() }
    private val indexFile: File get() = File(root, "index.json")

    fun listJson(): String = if (indexFile.exists()) indexFile.readText() else "[]"

    private fun readIndex(): JSONArray = try {
        if (indexFile.exists()) JSONArray(indexFile.readText()) else JSONArray()
    } catch (t: Throwable) {
        JSONArray()
    }

    private fun writeIndex(arr: JSONArray) {
        val tmp = File(root, "index.json.tmp")
        tmp.writeText(arr.toString())
        if (!tmp.renameTo(indexFile)) {
            indexFile.writeText(arr.toString())
            tmp.delete()
        }
    }

    private fun withoutKey(arr: JSONArray, key: String): JSONArray {
        val next = JSONArray()
        for (i in 0 until arr.length()) {
            val entry = arr.getJSONObject(i)
            if (entry.optString("key") != key) next.put(entry)
        }
        return next
    }

    suspend fun save(
        key: String,
        mangaTitle: String,
        chapterTitle: String,
        sourceId: Long,
        mangaUrl: String,
        chapterUrl: String,
        pageUrls: List<String>,
    ): String = withContext(Dispatchers.IO) {
        val safeKey = key.filter { it.isLetterOrDigit() || it == '-' || it == '_' }.ifEmpty { "chapter" }
        val dir = File(root, safeKey).apply { mkdirs() }
        val client = NetworkHelper.instance.client
        val files = JSONArray()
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
        }
        val entry = JSONObject()
            .put("key", safeKey)
            .put("mangaTitle", mangaTitle)
            .put("chapterTitle", chapterTitle)
            .put("sourceId", sourceId)
            .put("mangaUrl", mangaUrl)
            .put("chapterUrl", chapterUrl)
            .put("files", files)
            .put("savedAt", System.currentTimeMillis())
        val next = withoutKey(readIndex(), safeKey)
        next.put(entry)
        writeIndex(next)
        entry.toString()
    }

    fun delete(key: String): String {
        val safeKey = key.filter { it.isLetterOrDigit() || it == '-' || it == '_' }
        val dir = File(root, safeKey)
        if (dir.exists()) dir.deleteRecursively()
        val next = withoutKey(readIndex(), safeKey)
        writeIndex(next)
        return next.toString()
    }
}

package app.yomuverse.android

import android.content.Context
import android.util.Log
import app.yomuverse.source.ChapterInput
import app.yomuverse.source.MangaRow
import app.yomuverse.source.YomuStore
import app.yomuverse.android.widgets.YomuWidgets
import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.NetworkHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * One update check: for every title in the library, fetches the chapter list from its source,
 * records new chapters in the shared store, caches the cover for widgets and (when asked)
 * posts the new-chapter notifications. Used by both the background worker and "Check now".
 */
object UpdateChecker {
    private const val TAG = "YomuUpdates"

    data class Outcome(val checked: Int, val newChapters: Int, val failed: Int, val error: String) {
        fun toJson(): String = JSONObject()
            .put("checked", checked)
            .put("newChapters", newChapters)
            .put("failed", failed)
            .put("error", error)
            .toString()
    }

    suspend fun run(context: Context, notify: Boolean): Outcome = withContext(Dispatchers.IO) {
        val app = context.applicationContext
        val store = YomuStore.get(app)
        val library = store.listLibrary()
        if (library.isEmpty()) return@withContext Outcome(0, 0, 0, "")
        val host = YomuApp.host
        var checked = 0
        var added = 0
        var failed = 0
        val errors = ArrayList<String>()
        for (manga in library) {
            val sourceId = manga.sourceId.toLongOrNull()
            if (sourceId == null) {
                failed++
                errors.add("Unknown source for ${manga.title}")
                continue
            }
            try {
                val arr = JSONArray(host.chapters(sourceId, manga.url))
                val chapters = (0 until arr.length()).mapNotNull { i ->
                    val o = arr.optJSONObject(i) ?: return@mapNotNull null
                    val url = o.optString("url")
                    if (url.isEmpty()) {
                        null
                    } else {
                        ChapterInput(
                            url = url,
                            name = o.optString("name"),
                            number = o.optDouble("number", 0.0),
                            dateUpload = o.optLong("dateUpload", 0L),
                            scanlator = o.optString("scanlator"),
                        )
                    }
                }
                added += store.recordFetchedChapters(manga.id, chapters)
                checked++
                cacheCover(app, store, manga)
            } catch (t: Throwable) {
                failed++
                errors.add(t.message ?: manga.title)
                Log.w(TAG, "Update check failed for ${manga.title}", t)
            }
        }
        store.setLastCheck(System.currentTimeMillis())
        if (notify && added > 0) {
            val groups = store.listUpdates().filter { g -> g.chapters.any { !it.seen } }
            Notifier.notifyNewChapters(app, groups.take(5))
        }
        YomuWidgets.refreshAll(app)
        val error = if (checked == 0 && errors.isNotEmpty()) errors.first() else ""
        Outcome(checked, added, failed, error)
    }

    /** Keeps a small local copy of the cover so widgets can show it without the network. */
    private fun cacheCover(context: Context, store: YomuStore, manga: MangaRow) {
        val url = manga.thumbnailUrl
        if (url.isEmpty()) return
        val dir = File(context.filesDir, "covers").apply { mkdirs() }
        val target = File(dir, "${manga.id}.img")
        if (target.exists() && target.length() > 0L) {
            if (manga.coverPath != target.absolutePath) store.touchCover(manga.id, target.absolutePath)
            return
        }
        try {
            val response = NetworkHelper.instance.client.newCall(GET(url)).execute()
            response.use { resp ->
                if (!resp.isSuccessful) return
                val body = resp.body ?: return
                val tmp = File(dir, "${manga.id}.tmp")
                tmp.outputStream().use { out -> body.byteStream().copyTo(out) }
                if (!tmp.renameTo(target)) {
                    tmp.copyTo(target, overwrite = true)
                    tmp.delete()
                }
            }
            if (target.exists() && target.length() > 0L) store.touchCover(manga.id, target.absolutePath)
        } catch (t: Throwable) {
            Log.w(TAG, "Cover cache failed for ${manga.title}", t)
        }
    }
}

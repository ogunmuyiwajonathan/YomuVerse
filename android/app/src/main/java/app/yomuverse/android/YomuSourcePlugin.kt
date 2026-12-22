package app.yomuverse.android

import android.Manifest
import android.os.Build
import android.os.Handler
import android.os.Looper
import app.yomuverse.android.widgets.YomuWidgets
import app.yomuverse.source.DownloadStore
import app.yomuverse.source.ExtensionHost
import app.yomuverse.source.YomuStore
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.NetworkHelper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Bridge between the web UI and the native source runtime. */
@CapacitorPlugin(
    name = "YomuSource",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class YomuSourcePlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val host: ExtensionHost get() = YomuApp.host
    private val downloads: DownloadStore by lazy { DownloadStore(context) }
    private val store: YomuStore get() = YomuStore.get(context)

    override fun load() {
        val main = Handler(Looper.getMainLooper())
        YomuEvents.onStoreChanged = { main.post { notifyListeners("storeChanged", JSObject()) } }
        YomuEvents.onDeepLink = { url -> main.post { notifyListeners("deepLink", JSObject().put("url", url)) } }
    }

    private fun run(call: PluginCall, block: suspend () -> String) {
        scope.launch {
            try {
                val json = block()
                val ret = JSObject()
                when {
                    json.startsWith("{") -> ret.put("data", JSObject(json))
                    json.startsWith("[") -> ret.put("data", JSArray(json))
                    else -> ret.put("data", json)
                }
                call.resolve(ret)
            } catch (t: Throwable) {
                call.reject(t.message ?: t.javaClass.simpleName)
            }
        }
    }

    private fun sourceId(call: PluginCall): Long =
        call.getString("sourceId")?.toLongOrNull()
            ?: throw IllegalArgumentException("sourceId is required")

    private fun sourceIdText(call: PluginCall): String =
        call.getString("sourceId") ?: throw IllegalArgumentException("sourceId is required")

    private fun page(call: PluginCall): Int = call.getInt("page") ?: 1

    @PluginMethod
    fun sources(call: PluginCall) = run(call) { host.sourcesJson() }

    @PluginMethod
    fun installed(call: PluginCall) = run(call) { host.installedJson() }

    @PluginMethod
    fun installExtension(call: PluginCall) = run(call) {
        val url = call.getString("url") ?: throw IllegalArgumentException("url is required")
        host.installFromUrl(url)
    }

    @PluginMethod
    fun removeExtension(call: PluginCall) = run(call) {
        val packageName = call.getString("packageName") ?: throw IllegalArgumentException("packageName is required")
        host.removeInstalled(packageName)
        host.installedJson()
    }

    @PluginMethod
    fun repos(call: PluginCall) = run(call) { host.reposJson() }

    @PluginMethod
    fun addRepo(call: PluginCall) = run(call) {
        val url = call.getString("url") ?: throw IllegalArgumentException("url is required")
        host.addRepo(url)
    }

    @PluginMethod
    fun removeRepo(call: PluginCall) = run(call) {
        val url = call.getString("url") ?: throw IllegalArgumentException("url is required")
        host.removeRepo(url)
    }

    @PluginMethod
    fun repoExtensions(call: PluginCall) = run(call) { host.repoExtensionsJson() }

    @PluginMethod
    fun popular(call: PluginCall) = run(call) { host.popular(sourceId(call), page(call)) }

    @PluginMethod
    fun latest(call: PluginCall) = run(call) { host.latest(sourceId(call), page(call)) }

    @PluginMethod
    fun search(call: PluginCall) = run(call) {
        val query = call.getString("query") ?: ""
        host.search(sourceId(call), query, page(call))
    }

    @PluginMethod
    fun details(call: PluginCall) = run(call) {
        val url = call.getString("url") ?: throw IllegalArgumentException("url is required")
        host.details(sourceId(call), url)
    }

    @PluginMethod
    fun chapters(call: PluginCall) = run(call) {
        val url = call.getString("url") ?: throw IllegalArgumentException("url is required")
        host.chapters(sourceId(call), url)
    }

    @PluginMethod
    fun pages(call: PluginCall) = run(call) {
        val url = call.getString("url") ?: throw IllegalArgumentException("url is required")
        host.pages(sourceId(call), url)
    }

    @PluginMethod
    fun cacheImage(call: PluginCall) = run(call) {
        val url = call.getString("url") ?: throw IllegalArgumentException("url is required")
        val dir = File(context.cacheDir, "images").apply { mkdirs() }
        val target = File(dir, Integer.toHexString(url.hashCode()) + ".img")
        if (!target.exists() || target.length() == 0L) {
            val response = NetworkHelper.instance.client.newCall(GET(url)).execute()
            response.use { resp ->
                if (!resp.isSuccessful) throw IllegalStateException("Image failed (HTTP ${resp.code})")
                val body = resp.body ?: throw IllegalStateException("Empty image response")
                target.outputStream().use { out -> body.byteStream().copyTo(out) }
            }
        }
        target.absolutePath
    }

    @PluginMethod
    fun downloadChapter(call: PluginCall) = run(call) {
        val arr = call.getArray("pages") ?: JSArray()
        val urls = (0 until arr.length()).mapNotNull { arr.optString(it, null) }
        val sid = sourceId(call)
        val mangaUrl = call.getString("mangaUrl") ?: ""
        val manga = store.mangaBySourceUrl(sid.toString(), mangaUrl)
        ChapterDownloader.download(
            context,
            DownloadRequest(
                key = call.getString("key") ?: throw IllegalArgumentException("key is required"),
                mangaId = call.getLong("mangaId") ?: manga?.id ?: 0L,
                mangaTitle = call.getString("mangaTitle") ?: "",
                chapterTitle = call.getString("chapterTitle") ?: "",
                sourceId = sid,
                mangaUrl = mangaUrl,
                chapterUrl = call.getString("chapterUrl") ?: "",
                pages = urls,
            ),
        )
    }

    @PluginMethod
    fun listDownloads(call: PluginCall) = run(call) { downloads.listJson() }

    @PluginMethod
    fun deleteDownload(call: PluginCall) = run(call) {
        val key = call.getString("key") ?: throw IllegalArgumentException("key is required")
        downloads.delete(key)
    }

    // --- native store (SQLite yomuverse.db) ---------------------------------------------

    @PluginMethod
    fun library(call: PluginCall) = run(call) { store.libraryJson() }

    @PluginMethod
    fun addToLibrary(call: PluginCall) = run(call) {
        store.addToLibrary(
            sourceId = sourceIdText(call),
            url = call.getString("url") ?: throw IllegalArgumentException("url is required"),
            title = call.getString("title") ?: "",
            author = call.getString("author") ?: "",
            thumbnailUrl = call.getString("thumbnailUrl") ?: "",
        )
        store.libraryJson()
    }

    @PluginMethod
    fun removeFromLibrary(call: PluginCall) = run(call) {
        store.removeFromLibrary(
            sourceIdText(call),
            call.getString("url") ?: throw IllegalArgumentException("url is required"),
        )
        store.libraryJson()
    }

    @PluginMethod
    fun history(call: PluginCall) = run(call) { store.historyJson() }

    @PluginMethod
    fun addHistory(call: PluginCall) = run(call) {
        store.addHistory(
            sourceId = sourceIdText(call),
            mangaUrl = call.getString("mangaUrl") ?: "",
            mangaTitle = call.getString("mangaTitle") ?: "",
            chapterUrl = call.getString("chapterUrl") ?: "",
            chapterName = call.getString("chapterName") ?: "",
            thumbnailUrl = call.getString("thumbnailUrl") ?: "",
        )
        store.historyJson()
    }

    // --- new chapters, checks, settings, notifications, deep links ----------------------

    @PluginMethod
    fun updates(call: PluginCall) = run(call) { store.updatesJson() }

    @PluginMethod
    fun latestUpdates(call: PluginCall) = run(call) {
        val arr = JSONArray()
        for (row in store.latestUpdates(call.getInt("limit") ?: 5)) {
            arr.put(
                JSONObject()
                    .put("mangaId", row.mangaId)
                    .put("chapterId", row.chapterId)
                    .put("mangaTitle", row.mangaTitle)
                    .put("chapterName", row.chapterName)
                    .put("foundAt", row.foundAt)
                    .put("seen", row.seen)
                    .put("sourceId", row.sourceId)
                    .put("mangaUrl", row.mangaUrl)
                    .put("thumbnailUrl", row.thumbnailUrl),
            )
        }
        arr.toString()
    }

    @PluginMethod
    fun markUpdatesSeen(call: PluginCall) = run(call) {
        store.markUpdatesSeen()
        Notifier.clearUpdateNotifications(context)
        YomuWidgets.refresh(context)
        store.updatesJson()
    }

    @PluginMethod
    fun checkUpdates(call: PluginCall) = run(call) {
        UpdateChecker.run(context, notify = true).toJson()
    }

    @PluginMethod
    fun getSettings(call: PluginCall) = run(call) { store.getSettings().toString() }

    @PluginMethod
    fun saveSettings(call: PluginCall) = run(call) {
        val backgroundChecks = call.getBoolean("backgroundChecks") ?: false
        val intervalHours = (call.getInt("intervalHours") ?: 12).coerceIn(1, 168)
        val wifiOnly = call.getBoolean("wifiOnly") ?: true
        store.saveSettings(backgroundChecks, intervalHours, wifiOnly)
        UpdateScheduler.apply(context, backgroundChecks, intervalHours, wifiOnly)
        store.getSettings().toString()
    }

    @PluginMethod
    fun notificationPermission(call: PluginCall) {
        val ret = JSObject()
        ret.put("data", permissionText())
        call.resolve(ret)
    }

    private fun permissionText(): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return if (Notifier.hasPermission(context)) "granted" else "denied"
        }
        return when (getPermissionState("notifications")) {
            PermissionState.GRANTED -> if (Notifier.hasPermission(context)) "granted" else "denied"
            PermissionState.DENIED -> "denied"
            else -> "prompt"
        }
    }

    @PluginMethod
    fun requestNotifications(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            val ret = JSObject()
            ret.put("data", permissionText())
            call.resolve(ret)
            return
        }
        requestPermissionForAlias("notifications", call, "notificationsCallback")
    }

    @PermissionCallback
    private fun notificationsCallback(call: PluginCall) {
        val ret = JSObject()
        ret.put("data", if (getPermissionState("notifications") == PermissionState.GRANTED) "granted" else "denied")
        call.resolve(ret)
    }

    @PluginMethod
    fun takeDeepLink(call: PluginCall) = run(call) { DeepLinks.takePending() }

    @PluginMethod
    fun manga(call: PluginCall) = run(call) {
        val id = call.getString("id")?.toLongOrNull() ?: throw IllegalArgumentException("id is required")
        val m = store.mangaById(id) ?: return@run ""
        JSONObject()
            .put("id", m.id)
            .put("sourceId", m.sourceId)
            .put("url", m.url)
            .put("title", m.title)
            .put("thumbnailUrl", m.thumbnailUrl)
            .toString()
    }

    @PluginMethod
    fun chapter(call: PluginCall) = run(call) {
        val id = call.getString("id")?.toLongOrNull() ?: throw IllegalArgumentException("id is required")
        val c = store.chapterById(id) ?: return@run ""
        JSONObject()
            .put("id", c.id)
            .put("mangaId", c.mangaId)
            .put("url", c.url)
            .put("name", c.name)
            .toString()
    }

    @PluginMethod
    fun refreshWidgets(call: PluginCall) = run(call) {
        YomuWidgets.refreshAll(context)
        "ok"
    }
}

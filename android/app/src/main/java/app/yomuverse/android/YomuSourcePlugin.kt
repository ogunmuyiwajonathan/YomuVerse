package app.yomuverse.android

import app.yomuverse.source.DownloadStore
import app.yomuverse.source.ExtensionHost
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.NetworkHelper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.io.File

/** Bridge between the web UI and the native source runtime. */
@CapacitorPlugin(name = "YomuSource")
class YomuSourcePlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val host: ExtensionHost get() = YomuApp.host
    private val downloads: DownloadStore by lazy { DownloadStore(context) }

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
        downloads.save(
            key = call.getString("key") ?: throw IllegalArgumentException("key is required"),
            mangaTitle = call.getString("mangaTitle") ?: "",
            chapterTitle = call.getString("chapterTitle") ?: "",
            sourceId = sourceId(call),
            mangaUrl = call.getString("mangaUrl") ?: "",
            chapterUrl = call.getString("chapterUrl") ?: "",
            pageUrls = urls,
        )
    }

    @PluginMethod
    fun listDownloads(call: PluginCall) = run(call) { downloads.listJson() }

    @PluginMethod
    fun deleteDownload(call: PluginCall) = run(call) {
        val key = call.getString("key") ?: throw IllegalArgumentException("key is required")
        downloads.delete(key)
    }
}

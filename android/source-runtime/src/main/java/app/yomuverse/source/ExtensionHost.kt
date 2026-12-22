package app.yomuverse.source

import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import dalvik.system.PathClassLoader
import eu.kanade.tachiyomi.network.GET
import eu.kanade.tachiyomi.network.NetworkHelper
import eu.kanade.tachiyomi.source.CatalogueSource
import eu.kanade.tachiyomi.source.Source
import eu.kanade.tachiyomi.source.SourceFactory
import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.MangasPage
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.online.HttpSource
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Loads Mihon/Tachiyomi-style extension APKs and exposes their sources as JSON.
 * Everything here is real extension work: nothing is mocked.
 */
class ExtensionHost(private val context: Context) {

    data class Installed(
        val packageName: String,
        val name: String,
        val versionName: String,
        val apk: File,
        val classNames: List<String>,
        val factoryName: String?,
    )

    private val sources = LinkedHashMap<Long, Source>()
    private val sourcePackages = HashMap<Long, String>()

    fun extensionsDir(): File = File(context.filesDir, "extensions").apply { mkdirs() }

    fun installed(): List<Installed> =
        extensionsDir().listFiles { f -> f.isFile && f.name.endsWith(".apk") }
            ?.mapNotNull { readInfo(it) }
            ?.sortedBy { it.name.lowercase() }
            ?: emptyList()

    fun loadAll() {
        installed().forEach { ext ->
            try {
                load(ext)
            } catch (t: Throwable) {
                Log.e(TAG, "Failed to load extension ${ext.packageName}", t)
            }
        }
    }

    fun load(ext: Installed) {
        val loader = PathClassLoader(ext.apk.absolutePath, ExtensionHost::class.java.classLoader)
        val names = buildList {
            ext.factoryName?.let { add(it) }
            addAll(ext.classNames)
        }
        for (rawName in names) {
            val cls = loader.loadClass(qualify(rawName, ext.packageName))
            val instance = cls.getDeclaredConstructor().newInstance()
            val created = when (instance) {
                is SourceFactory -> instance.createSources()
                is Source -> listOf(instance)
                else -> emptyList()
            }
            for (source in created) {
                sources[source.id] = source
                sourcePackages[source.id] = ext.packageName
            }
        }
    }

    private fun qualify(name: String, pkg: String): String =
        if (name.startsWith(".")) pkg + name else name

    private fun readInfo(apk: File): Installed? {
        val pm = context.packageManager
        val info = pm.getPackageArchiveInfo(apk.absolutePath, PackageManager.GET_META_DATA) ?: return null
        val app = info.applicationInfo ?: return null
        app.sourceDir = apk.absolutePath
        app.publicSourceDir = apk.absolutePath
        val meta = app.metaData ?: return null
        val name = meta.getString("tachiyomix.name") ?: info.packageName
        val classes = meta.getString("tachiyomi.extension.class")
            ?.split(';')
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?: emptyList()
        val factory = meta.getString("tachiyomi.extension.factory")?.trim()?.ifEmpty { null }
        return Installed(info.packageName, name, info.versionName ?: "", apk, classes, factory)
    }

    suspend fun installFromUrl(url: String): String {
        val client = NetworkHelper.instance.client
        val response = client.newCall(GET(url)).execute()
        response.use { resp ->
            if (!resp.isSuccessful) error("Download failed (HTTP ${resp.code})")
            val body = resp.body ?: error("Empty response")
            val tmp = File(extensionsDir(), "download.tmp")
            tmp.outputStream().use { out -> body.byteStream().copyTo(out) }
            val info = readInfo(tmp)
            if (info == null) {
                tmp.delete()
                error("That file is not a source extension")
            }
            val target = File(extensionsDir(), "${info.packageName}.apk")
            tmp.copyTo(target, overwrite = true)
            tmp.delete()
            sources.entries.removeAll { (id, _) -> sourcePackages[id] == info.packageName }
            load(info)
            return info.packageName
        }
    }

    fun removeInstalled(packageName: String) {
        installed().filter { it.packageName == packageName }.forEach { it.apk.delete() }
        val removed = sourcePackages.filterValues { it == packageName }.keys.toList()
        removed.forEach { sourcePackages.remove(it) }
        sources.keys.removeAll(removed.toSet())
    }

    fun installedJson(): String {
        val arr = JSONArray()
        for (ext in installed()) {
            arr.put(
                JSONObject()
                    .put("packageName", ext.packageName)
                    .put("name", ext.name)
                    .put("versionName", ext.versionName),
            )
        }
        return arr.toString()
    }

    // --- Extension repositories (index.json, same format as Mihon/Tachiyomi repos) ---

    private fun reposFile(): File = File(context.filesDir, "repos.json")

    fun repos(): List<String> {
        val stored = runCatching {
            val file = reposFile()
            if (file.exists()) JSONArray(file.readText()) else null
        }.getOrNull()
        if (stored != null && stored.length() > 0) {
            return (0 until stored.length()).map { stored.optString(it) }.filter { it.isNotBlank() }
        }
        return listOf(DEFAULT_REPO)
    }

    fun reposJson(): String = JSONArray(repos()).toString()

    fun addRepo(raw: String): String {
        val url = normalizeRepoUrl(raw) ?: error("Enter a link to a repository index.json")
        val next = LinkedHashSet(repos())
        next.add(url)
        saveRepos(next.toList())
        return reposJson()
    }

    fun removeRepo(url: String): String {
        saveRepos(repos().filter { it != url })
        return reposJson()
    }

    private fun saveRepos(list: List<String>) {
        reposFile().writeText(JSONArray(list).toString())
    }

    private fun normalizeRepoUrl(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val url = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "https://$trimmed"
        }
        return url.takeIf { android.util.Patterns.WEB_URL.matcher(url).matches() || url.startsWith("https://") }
    }

    suspend fun repoExtensionsJson(): String {
        val client = NetworkHelper.instance.client
        val out = JSONArray()
        val errors = ArrayList<String>()
        val seenPackages = HashSet<String>()
        for (repoUrl in repos()) {
            val root = try {
                val response = client.newCall(GET(repoUrl)).execute()
                response.use { resp ->
                    if (!resp.isSuccessful) error("HTTP ${resp.code}")
                    JSONObject(resp.body.string())
                }
            } catch (t: Throwable) {
                Log.e(TAG, "Repository failed: $repoUrl", t)
                errors.add(t.message ?: "unreachable")
                continue
            }
            val repoName = root.optString("name", repoUrl)
            val list = root.optJSONObject("extensionList")?.optJSONArray("extensions") ?: JSONArray()
            for (i in 0 until list.length()) {
                val ext = list.optJSONObject(i) ?: continue
                val packageName = ext.optString("packageName")
                if (packageName.isEmpty() || !seenPackages.add(packageName)) continue
                val resources = ext.optJSONObject("resources")
                val srcArray = ext.optJSONArray("sources") ?: JSONArray()
                val languages = LinkedHashSet<String>()
                val sourceNames = ArrayList<String>()
                for (j in 0 until srcArray.length()) {
                    val src = srcArray.optJSONObject(j) ?: continue
                    languages.add(src.optString("language").ifEmpty { "all" })
                    val sourceName = src.optString("name")
                    if (sourceName.isNotEmpty() && sourceNames.size < 4 && sourceName !in sourceNames) {
                        sourceNames.add(sourceName)
                    }
                }
                val warning = ext.optString("contentWarning")
                out.put(
                    JSONObject()
                        .put("repo", repoUrl)
                        .put("repoName", repoName)
                        .put("name", ext.optString("name"))
                        .put("packageName", packageName)
                        .put("versionName", ext.optString("versionName"))
                        .put("apkUrl", resources?.optString("apkUrl").orEmpty())
                        .put("iconUrl", resources?.optString("iconUrl").orEmpty())
                        .put("lang", if (languages.size <= 1) languages.firstOrNull() ?: "all" else languages.joinToString(", "))
                        .put("nsfw", warning.contains("NSFW", ignoreCase = true))
                        .put("sourceCount", srcArray.length())
                        .put("sourceNames", JSONArray(sourceNames)),
                )
            }
        }
        if (out.length() == 0 && errors.isNotEmpty()) error(errors.distinct().joinToString("; "))
        return out.toString()
    }

    fun sourcesJson(): String {
        val arr = JSONArray()
        for ((id, source) in sources) {
            arr.put(
                JSONObject()
                    .put("id", id.toString())
                    .put("name", source.name)
                    .put("lang", source.lang)
                    .put("packageName", sourcePackages[id] ?: "")
                    .put("supportsLatest", source.supportsLatest),
            )
        }
        return arr.toString()
    }

    suspend fun popular(sourceId: Long, page: Int): String = catalogueJson(sourceId) { it.getPopularManga(page) }

    suspend fun latest(sourceId: Long, page: Int): String = catalogueJson(sourceId) { it.getLatestUpdates(page) }

    suspend fun search(sourceId: Long, query: String, page: Int): String =
        catalogueJson(sourceId) { it.getSearchManga(page, query, FilterList()) }

    private suspend fun catalogueJson(sourceId: Long, block: suspend (CatalogueSource) -> MangasPage): String {
        val source = sources[sourceId] as? CatalogueSource ?: error("Unknown source")
        val result = block(source)
        val arr = JSONArray()
        result.mangas.forEach { arr.put(mangaJson(it, sourceId)) }
        return JSONObject()
            .put("mangas", arr)
            .put("hasNextPage", result.hasNextPage)
            .toString()
    }

    suspend fun details(sourceId: Long, mangaUrl: String): String {
        val source = source(sourceId)
        val manga = SManga.create().apply { url = mangaUrl }
        val update = source.getMangaUpdate(manga, emptyList(), fetchDetails = true, fetchChapters = false)
        val result = update.manga()
        if (result.url.isBlank()) result.url = mangaUrl
        // Details were just fetched from the source, so the record is initialised.
        result.initialized = true
        return mangaJson(result, sourceId).toString()
    }

    suspend fun chapters(sourceId: Long, mangaUrl: String): String {
        val source = source(sourceId)
        val manga = SManga.create().apply { url = mangaUrl }
        val update = source.getMangaUpdate(manga, emptyList(), fetchDetails = false, fetchChapters = true)
        val arr = JSONArray()
        update.chapters().forEach { arr.put(chapterJson(it)) }
        return arr.toString()
    }

    suspend fun pages(sourceId: Long, chapterUrl: String): String {
        val source = source(sourceId)
        val chapter = SChapter.create().apply { url = chapterUrl }
        val list = source.getPageList(chapter)
        val httpSource = source as? HttpSource
        val arr = JSONArray()
        list.forEachIndexed { index, page ->
            val imageUrl = page.imageUrl
                ?: runCatching { httpSource?.getImageUrl(page) }.getOrNull()
                ?: ""
            arr.put(
                JSONObject()
                    .put("index", index)
                    .put("url", page.url)
                    .put("imageUrl", imageUrl),
            )
        }
        return arr.toString()
    }

    private fun source(sourceId: Long): Source = sources[sourceId] ?: error("Unknown source")

    @Suppress("DEPRECATION")
    private fun mangaJson(manga: SManga, sourceId: Long): JSONObject = JSONObject()
        .put("sourceId", sourceId.toString())
        .put("url", manga.url)
        .put("title", manga.title)
        .put("author", manga.author ?: "")
        .put("artist", manga.artist ?: "")
        .put("description", manga.description ?: "")
        .put("genres", JSONArray(manga.genres))
        .put("status", manga.status)
        .put("thumbnailUrl", manga.thumbnail_url ?: "")
        .put("initialized", manga.initialized)

    @Suppress("DEPRECATION")
    private fun chapterJson(chapter: SChapter): JSONObject = JSONObject()
        .put("url", chapter.url)
        .put("name", chapter.name)
        .put("number", chapter.chapter_number.toDouble())
        .put("dateUpload", chapter.date_upload)
        .put("scanlator", chapter.scanlator ?: "")

    companion object {
        private const val TAG = "YomuSource"
        private const val DEFAULT_REPO = "https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.json"
    }
}

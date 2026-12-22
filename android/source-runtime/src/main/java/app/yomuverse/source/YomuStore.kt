package app.yomuverse.source

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

data class MangaRow(
    val id: Long,
    val sourceId: String,
    val url: String,
    val title: String,
    val author: String,
    val thumbnailUrl: String,
    val coverPath: String,
    val status: Int,
    val addedAt: Long,
)

data class ChapterRow(
    val id: Long,
    val mangaId: Long,
    val url: String,
    val name: String,
    val number: Double,
    val dateUpload: Long,
    val scanlator: String,
    val read: Boolean,
    val bookmark: Boolean,
)

data class ChapterInput(
    val url: String,
    val name: String,
    val number: Double,
    val dateUpload: Long,
    val scanlator: String,
)

data class RecentRow(
    val mangaId: Long,
    val chapterId: Long,
    val chapterName: String,
    val chapterUrl: String,
    val pageIndex: Int,
    val updatedAt: Long,
    val sourceId: String,
    val mangaUrl: String,
    val mangaTitle: String,
    val thumbnailUrl: String,
    val coverPath: String,
)

data class DownloadRow(
    val key: String,
    val mangaId: Long,
    val mangaTitle: String,
    val chapterTitle: String,
    val sourceId: String,
    val mangaUrl: String,
    val chapterUrl: String,
    val files: List<String>,
    val state: String,
    val progress: Int,
    val total: Int,
    val error: String,
    val savedAt: Long,
)

data class NewChapterRow(
    val id: Long,
    val mangaId: Long,
    val chapterId: Long,
    val chapterName: String,
    val foundAt: Long,
    val seen: Boolean,
    val mangaTitle: String,
    val sourceId: String,
    val mangaUrl: String,
    val thumbnailUrl: String,
    val coverPath: String,
)

data class UpdateGroupRow(
    val mangaId: Long,
    val sourceId: String,
    val url: String,
    val title: String,
    val thumbnailUrl: String,
    val coverPath: String,
    val chapters: List<NewChapterRow>,
)

/**
 * One native SQLite database (`yomuverse.db`) in app-private storage, shared by the web
 * bridge, the WorkManager update worker and the home-screen widgets. The schema is the one
 * agreed in info/ANDROID-PLAN.md: manga, library, chapters, recent, downloads, new_chapters,
 * settings. Every write notifies [onChange] so the UI and the widgets refresh from one place.
 */
class YomuStore private constructor(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION) {

    /** Set once by the app; called after any write that changes what the UI shows. */
    @Volatile
    var onChange: (() -> Unit)? = null

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE manga (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              source_id TEXT NOT NULL,
              url TEXT NOT NULL,
              title TEXT NOT NULL,
              author TEXT NOT NULL DEFAULT '',
              thumbnail_url TEXT NOT NULL DEFAULT '',
              cover_path TEXT NOT NULL DEFAULT '',
              status INTEGER NOT NULL DEFAULT 0,
              added_at INTEGER NOT NULL DEFAULT 0,
              UNIQUE(source_id, url)
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE library (
              manga_id INTEGER PRIMARY KEY REFERENCES manga(id) ON DELETE CASCADE,
              added_at INTEGER NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE chapters (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              manga_id INTEGER NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
              url TEXT NOT NULL,
              name TEXT NOT NULL,
              number REAL NOT NULL DEFAULT 0,
              date_upload INTEGER NOT NULL DEFAULT 0,
              scanlator TEXT NOT NULL DEFAULT '',
              read INTEGER NOT NULL DEFAULT 0,
              bookmark INTEGER NOT NULL DEFAULT 0,
              UNIQUE(manga_id, url)
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE recent (
              manga_id INTEGER NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
              chapter_id INTEGER NOT NULL,
              chapter_name TEXT NOT NULL,
              page_index INTEGER NOT NULL DEFAULT 0,
              updated_at INTEGER NOT NULL,
              PRIMARY KEY(manga_id, chapter_id)
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE downloads (
              key TEXT PRIMARY KEY,
              manga_id INTEGER NOT NULL DEFAULT 0,
              manga_title TEXT NOT NULL DEFAULT '',
              chapter_title TEXT NOT NULL DEFAULT '',
              source_id TEXT NOT NULL DEFAULT '',
              manga_url TEXT NOT NULL DEFAULT '',
              chapter_url TEXT NOT NULL DEFAULT '',
              files_json TEXT NOT NULL DEFAULT '[]',
              state TEXT NOT NULL DEFAULT 'done',
              progress INTEGER NOT NULL DEFAULT 0,
              total INTEGER NOT NULL DEFAULT 0,
              error TEXT NOT NULL DEFAULT '',
              saved_at INTEGER NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE new_chapters (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              manga_id INTEGER NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
              chapter_id INTEGER NOT NULL,
              found_at INTEGER NOT NULL,
              seen INTEGER NOT NULL DEFAULT 0,
              UNIQUE(manga_id, chapter_id)
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            )
            """.trimIndent(),
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Version 1 is the first schema; later versions add migrations here.
    }

    private fun notifyChanged() {
        onChange?.invoke()
    }

    private fun Cursor.text(col: String): String {
        val i = getColumnIndexOrThrow(col)
        return if (isNull(i)) "" else getString(i)
    }

    private fun Cursor.num(col: String): Long {
        val i = getColumnIndexOrThrow(col)
        return if (isNull(i)) 0L else getLong(i)
    }

    private fun Cursor.int(col: String): Int {
        val i = getColumnIndexOrThrow(col)
        return if (isNull(i)) 0 else getInt(i)
    }

    private fun Cursor.dbl(col: String): Double {
        val i = getColumnIndexOrThrow(col)
        return if (isNull(i)) 0.0 else getDouble(i)
    }

    private fun Cursor.flag(col: String): Boolean = num(col) != 0L

    private fun readManga(c: Cursor): MangaRow = MangaRow(
        id = c.num("id"),
        sourceId = c.text("source_id"),
        url = c.text("url"),
        title = c.text("title"),
        author = c.text("author"),
        thumbnailUrl = c.text("thumbnail_url"),
        coverPath = c.text("cover_path"),
        status = c.int("status"),
        addedAt = c.num("added_at"),
    )

    private fun readNewChapter(c: Cursor): NewChapterRow = NewChapterRow(
        id = c.num("nc_id"),
        mangaId = c.num("manga_id"),
        chapterId = c.num("chapter_id"),
        chapterName = c.text("chapter_name"),
        foundAt = c.num("found_at"),
        seen = c.flag("seen"),
        mangaTitle = c.text("manga_title"),
        sourceId = c.text("source_id"),
        mangaUrl = c.text("manga_url"),
        thumbnailUrl = c.text("thumbnail_url"),
        coverPath = c.text("cover_path"),
    )

    private fun readDownload(c: Cursor): DownloadRow {
        val files = ArrayList<String>()
        val raw = c.text("files_json")
        runCatching {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val f = arr.optString(i)
                if (f.isNotEmpty()) files.add(f)
            }
        }
        return DownloadRow(
            key = c.text("key"),
            mangaId = c.num("manga_id"),
            mangaTitle = c.text("manga_title"),
            chapterTitle = c.text("chapter_title"),
            sourceId = c.text("source_id"),
            mangaUrl = c.text("manga_url"),
            chapterUrl = c.text("chapter_url"),
            files = files,
            state = c.text("state"),
            progress = c.int("progress"),
            total = c.int("total"),
            error = c.text("error"),
            savedAt = c.num("saved_at"),
        )
    }

    // --- manga + library ---------------------------------------------------------------

    private fun mangaId(db: SQLiteDatabase, sourceId: String, url: String): Long? =
        db.rawQuery(
            "SELECT id FROM manga WHERE source_id = ? AND url = ?",
            arrayOf(sourceId, url),
        ).use { c -> if (c.moveToFirst()) c.getLong(0) else null }

    @Synchronized
    fun upsertManga(
        sourceId: String,
        url: String,
        title: String,
        author: String,
        thumbnailUrl: String,
        status: Int = 0,
    ): Long {
        val db = writableDatabase
        val existing = mangaId(db, sourceId, url)
        if (existing != null) {
            val cv = ContentValues()
            if (title.isNotEmpty()) cv.put("title", title)
            if (author.isNotEmpty()) cv.put("author", author)
            if (thumbnailUrl.isNotEmpty()) cv.put("thumbnail_url", thumbnailUrl)
            if (status != 0) cv.put("status", status)
            if (cv.size() > 0) db.update("manga", cv, "id = ?", arrayOf(existing.toString()))
            return existing
        }
        val cv = ContentValues().apply {
            put("source_id", sourceId)
            put("url", url)
            put("title", title.ifEmpty { url })
            put("author", author)
            put("thumbnail_url", thumbnailUrl)
            put("cover_path", "")
            put("status", status)
            put("added_at", System.currentTimeMillis())
        }
        return db.insertOrThrow("manga", null, cv)
    }

    @Synchronized
    fun listLibrary(): List<MangaRow> {
        val out = ArrayList<MangaRow>()
        readableDatabase.rawQuery(
            "SELECT m.id, m.source_id, m.url, m.title, m.author, m.thumbnail_url, m.cover_path, m.status, l.added_at AS added_at " +
                "FROM library l JOIN manga m ON m.id = l.manga_id ORDER BY l.added_at DESC",
            null,
        ).use { c ->
            while (c.moveToNext()) out.add(readManga(c))
        }
        return out
    }

    @Synchronized
    fun addToLibrary(
        sourceId: String,
        url: String,
        title: String,
        author: String,
        thumbnailUrl: String,
        addedAt: Long = System.currentTimeMillis(),
    ): List<MangaRow> {
        val db = writableDatabase
        val id = upsertManga(sourceId, url, title, author, thumbnailUrl)
        val cv = ContentValues().apply {
            put("manga_id", id)
            put("added_at", addedAt)
        }
        db.insertWithOnConflict("library", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
        notifyChanged()
        return listLibrary()
    }

    @Synchronized
    fun removeFromLibrary(sourceId: String, url: String): List<MangaRow> {
        val db = writableDatabase
        val id = mangaId(db, sourceId, url)
        if (id != null) db.delete("library", "manga_id = ?", arrayOf(id.toString()))
        notifyChanged()
        return listLibrary()
    }

    @Synchronized
    fun isInLibrary(sourceId: String, url: String): Boolean {
        val id = mangaId(readableDatabase, sourceId, url) ?: return false
        return readableDatabase.rawQuery(
            "SELECT 1 FROM library WHERE manga_id = ?",
            arrayOf(id.toString()),
        ).use { it.moveToFirst() }
    }

    @Synchronized
    fun mangaById(id: Long): MangaRow? = readableDatabase.rawQuery(
        "SELECT id, source_id, url, title, author, thumbnail_url, cover_path, status, added_at FROM manga WHERE id = ?",
        arrayOf(id.toString()),
    ).use { c -> if (c.moveToFirst()) readManga(c) else null }

    @Synchronized
    fun mangaBySourceUrl(sourceId: String, url: String): MangaRow? {
        val id = mangaId(readableDatabase, sourceId, url) ?: return null
        return mangaById(id)
    }

    @Synchronized
    fun touchCover(mangaId: Long, path: String) {
        writableDatabase.update(
            "manga",
            ContentValues().apply { put("cover_path", path) },
            "id = ?",
            arrayOf(mangaId.toString()),
        )
    }

    // --- history -----------------------------------------------------------------------

    @Synchronized
    fun listHistory(limit: Int = 60): List<RecentRow> {
        val out = ArrayList<RecentRow>()
        readableDatabase.rawQuery(
            "SELECT r.manga_id, r.chapter_id, r.chapter_name, r.page_index, r.updated_at, " +
                "c.url AS chapter_url, m.source_id, m.url AS manga_url, m.title AS manga_title, " +
                "m.thumbnail_url, m.cover_path " +
                "FROM recent r JOIN manga m ON m.id = r.manga_id " +
                "LEFT JOIN chapters c ON c.id = r.chapter_id " +
                "ORDER BY r.updated_at DESC LIMIT ?",
            arrayOf(limit.toString()),
        ).use { c ->
            while (c.moveToNext()) {
                out.add(
                    RecentRow(
                        mangaId = c.num("manga_id"),
                        chapterId = c.num("chapter_id"),
                        chapterName = c.text("chapter_name"),
                        chapterUrl = c.text("chapter_url"),
                        pageIndex = c.int("page_index"),
                        updatedAt = c.num("updated_at"),
                        sourceId = c.text("source_id"),
                        mangaUrl = c.text("manga_url"),
                        mangaTitle = c.text("manga_title"),
                        thumbnailUrl = c.text("thumbnail_url"),
                        coverPath = c.text("cover_path"),
                    ),
                )
            }
        }
        return out
    }

    @Synchronized
    fun addHistory(
        sourceId: String,
        mangaUrl: String,
        mangaTitle: String,
        chapterUrl: String,
        chapterName: String,
        thumbnailUrl: String,
        at: Long = System.currentTimeMillis(),
    ): List<RecentRow> {
        val db = writableDatabase
        val mangaId = upsertManga(sourceId, mangaUrl, mangaTitle, "", thumbnailUrl)
        val chapterId = db.rawQuery(
            "SELECT id FROM chapters WHERE manga_id = ? AND url = ?",
            arrayOf(mangaId.toString(), chapterUrl),
        ).use { c -> if (c.moveToFirst()) c.getLong(0) else null } ?: db.insertOrThrow(
            "chapters",
            null,
            ContentValues().apply {
                put("manga_id", mangaId)
                put("url", chapterUrl)
                put("name", chapterName)
                put("number", 0.0)
                put("date_upload", 0L)
                put("scanlator", "")
                put("read", 0)
                put("bookmark", 0)
            },
        )
        val cv = ContentValues().apply {
            put("manga_id", mangaId)
            put("chapter_id", chapterId)
            put("chapter_name", chapterName)
            put("page_index", 0)
            put("updated_at", at)
        }
        db.insertWithOnConflict("recent", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
        db.execSQL(
            "DELETE FROM recent WHERE rowid NOT IN (SELECT rowid FROM recent ORDER BY updated_at DESC LIMIT ?)",
            arrayOf(MAX_HISTORY),
        )
        notifyChanged()
        return listHistory()
    }

    /** Latest read chapter per title, newest first (the Continue reading widget). */
    @Synchronized
    fun continueReading(limit: Int = 5): List<RecentRow> {
        val seen = HashSet<Long>()
        val out = ArrayList<RecentRow>()
        for (row in listHistory(200)) {
            if (seen.add(row.mangaId)) {
                out.add(row)
                if (out.size >= limit) break
            }
        }
        return out
    }

    // --- chapters + new-chapter tracking ------------------------------------------------

    @Synchronized
    fun chapterUrls(mangaId: Long): Set<String> {
        val out = HashSet<String>()
        readableDatabase.rawQuery(
            "SELECT url FROM chapters WHERE manga_id = ?",
            arrayOf(mangaId.toString()),
        ).use { c ->
            while (c.moveToNext()) out.add(c.getString(0))
        }
        return out
    }

    @Synchronized
    fun chapterById(id: Long): ChapterRow? = readableDatabase.rawQuery(
        "SELECT id, manga_id, url, name, number, date_upload, scanlator, read, bookmark FROM chapters WHERE id = ?",
        arrayOf(id.toString()),
    ).use { c ->
        if (c.moveToFirst()) {
            ChapterRow(
                id = c.num("id"),
                mangaId = c.num("manga_id"),
                url = c.text("url"),
                name = c.text("name"),
                number = c.dbl("number"),
                dateUpload = c.num("date_upload"),
                scanlator = c.text("scanlator"),
                read = c.flag("read"),
                bookmark = c.flag("bookmark"),
            )
        } else {
            null
        }
    }

    /**
     * Stores the chapter list an update check just fetched. The first list for a title is a
     * baseline (nothing is marked new); later lists record chapters never seen before in
     * [new_chapters]. Returns how many new chapters were found.
     */
    @Synchronized
    fun recordFetchedChapters(mangaId: Long, chapters: List<ChapterInput>): Int {
        val db = writableDatabase
        val existing = chapterUrls(mangaId)
        val firstSnapshot = existing.isEmpty()
        var added = 0
        val now = System.currentTimeMillis()
        db.beginTransaction()
        try {
            for (ch in chapters) {
                if (ch.url !in existing) {
                    val cv = ContentValues().apply {
                        put("manga_id", mangaId)
                        put("url", ch.url)
                        put("name", ch.name)
                        put("number", ch.number)
                        put("date_upload", ch.dateUpload)
                        put("scanlator", ch.scanlator)
                        put("read", 0)
                        put("bookmark", 0)
                    }
                    val id = db.insertWithOnConflict("chapters", null, cv, SQLiteDatabase.CONFLICT_IGNORE)
                    if (id != -1L && !firstSnapshot) {
                        val nc = ContentValues().apply {
                            put("manga_id", mangaId)
                            put("chapter_id", id)
                            put("found_at", now)
                            put("seen", 0)
                        }
                        db.insertWithOnConflict("new_chapters", null, nc, SQLiteDatabase.CONFLICT_IGNORE)
                        added++
                    }
                } else {
                    val cv = ContentValues().apply {
                        put("name", ch.name)
                        put("number", ch.number)
                        put("date_upload", ch.dateUpload)
                        put("scanlator", ch.scanlator)
                    }
                    db.update(
                        "chapters",
                        cv,
                        "manga_id = ? AND url = ?",
                        arrayOf(mangaId.toString(), ch.url),
                    )
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        if (added > 0) notifyChanged()
        return added
    }

    @Synchronized
    fun listUpdates(): List<UpdateGroupRow> {
        val rows = ArrayList<NewChapterRow>()
        readableDatabase.rawQuery(
            "SELECT nc.id AS nc_id, nc.manga_id, nc.chapter_id, nc.found_at, nc.seen, c.name AS chapter_name, " +
                "m.source_id, m.url AS manga_url, m.title AS manga_title, m.thumbnail_url, m.cover_path " +
                "FROM new_chapters nc JOIN manga m ON m.id = nc.manga_id " +
                "JOIN chapters c ON c.id = nc.chapter_id " +
                "ORDER BY nc.found_at DESC, c.number DESC LIMIT 100",
            null,
        ).use { c ->
            while (c.moveToNext()) rows.add(readNewChapter(c))
        }
        val grouped = LinkedHashMap<Long, UpdateGroupRow>()
        for (r in rows) {
            val g = grouped[r.mangaId]
            grouped[r.mangaId] = if (g == null) {
                UpdateGroupRow(r.mangaId, r.sourceId, r.mangaUrl, r.mangaTitle, r.thumbnailUrl, r.coverPath, listOf(r))
            } else {
                g.copy(chapters = g.chapters + r)
            }
        }
        return grouped.values.toList()
    }

    /** One row per title: its most recently found new chapter (the Latest updates widget). */
    @Synchronized
    fun latestUpdates(limit: Int = 5): List<NewChapterRow> {
        val db = readableDatabase
        val out = ArrayList<NewChapterRow>()
        val mangaIds = ArrayList<Long>()
        db.rawQuery(
            "SELECT manga_id, MAX(found_at) AS latest FROM new_chapters GROUP BY manga_id ORDER BY latest DESC LIMIT ?",
            arrayOf(limit.toString()),
        ).use { c ->
            while (c.moveToNext()) mangaIds.add(c.getLong(0))
        }
        for (mangaId in mangaIds) {
            db.rawQuery(
                "SELECT nc.id AS nc_id, nc.manga_id, nc.chapter_id, nc.found_at, nc.seen, c.name AS chapter_name, " +
                    "m.source_id, m.url AS manga_url, m.title AS manga_title, m.thumbnail_url, m.cover_path " +
                    "FROM new_chapters nc JOIN manga m ON m.id = nc.manga_id " +
                    "JOIN chapters c ON c.id = nc.chapter_id " +
                    "WHERE nc.manga_id = ? ORDER BY nc.found_at DESC, c.number DESC LIMIT 1",
                arrayOf(mangaId.toString()),
            ).use { c ->
                if (c.moveToFirst()) out.add(readNewChapter(c))
            }
        }
        return out
    }

    @Synchronized
    fun markUpdatesSeen() {
        val changed = writableDatabase.update(
            "new_chapters",
            ContentValues().apply { put("seen", 1) },
            "seen = 0",
            null,
        )
        if (changed > 0) notifyChanged()
    }

    @Synchronized
    fun unseenCount(): Int = readableDatabase.rawQuery(
        "SELECT COUNT(*) FROM new_chapters WHERE seen = 0",
        null,
    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    // --- downloads ---------------------------------------------------------------------

    @Synchronized
    fun listDownloads(): List<DownloadRow> {
        val out = ArrayList<DownloadRow>()
        readableDatabase.rawQuery(
            "SELECT key, manga_id, manga_title, chapter_title, source_id, manga_url, chapter_url, files_json, " +
                "state, progress, total, error, saved_at FROM downloads ORDER BY saved_at DESC",
            null,
        ).use { c ->
            while (c.moveToNext()) out.add(readDownload(c))
        }
        return out
    }

    @Synchronized
    fun saveDownload(
        key: String,
        mangaId: Long,
        mangaTitle: String,
        chapterTitle: String,
        sourceId: String,
        mangaUrl: String,
        chapterUrl: String,
        files: List<String>,
        state: String,
        progress: Int,
        total: Int,
        error: String,
        savedAt: Long,
    ) {
        val cv = ContentValues().apply {
            put("key", key)
            put("manga_id", mangaId)
            put("manga_title", mangaTitle)
            put("chapter_title", chapterTitle)
            put("source_id", sourceId)
            put("manga_url", mangaUrl)
            put("chapter_url", chapterUrl)
            put("files_json", JSONArray(files).toString())
            put("state", state)
            put("progress", progress)
            put("total", total)
            put("error", error)
            put("saved_at", savedAt)
        }
        writableDatabase.insertWithOnConflict("downloads", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    @Synchronized
    fun deleteDownload(key: String): List<DownloadRow> {
        writableDatabase.delete("downloads", "key = ?", arrayOf(key))
        notifyChanged()
        return listDownloads()
    }

    // --- settings ----------------------------------------------------------------------

    @Synchronized
    fun getSetting(key: String, def: String = ""): String {
        readableDatabase.rawQuery(
            "SELECT value FROM settings WHERE key = ?",
            arrayOf(key),
        ).use { c -> return if (c.moveToFirst()) c.getString(0) else def }
    }

    @Synchronized
    fun setSetting(key: String, value: String) {
        writableDatabase.insertWithOnConflict(
            "settings",
            null,
            ContentValues().apply {
                put("key", key)
                put("value", value)
            },
            SQLiteDatabase.CONFLICT_REPLACE,
        )
    }

    @Synchronized
    fun getSourceId(): String = getSetting(KEY_SOURCE_ID, "")

    @Synchronized
    fun setSourceId(id: String) {
        setSetting(KEY_SOURCE_ID, id)
    }

    @Synchronized
    fun getSettings(): JSONObject = JSONObject()
        .put("backgroundChecks", getSetting(KEY_BG_CHECKS, "0") == "1")
        .put("intervalHours", getSetting(KEY_BG_INTERVAL, "12").toIntOrNull() ?: 12)
        .put("wifiOnly", getSetting(KEY_BG_WIFI, "1") == "1")
        .put("lastCheckAt", getSetting(KEY_LAST_CHECK, "0").toLongOrNull() ?: 0L)

    @Synchronized
    fun saveSettings(backgroundChecks: Boolean, intervalHours: Int, wifiOnly: Boolean) {
        setSetting(KEY_BG_CHECKS, if (backgroundChecks) "1" else "0")
        setSetting(KEY_BG_INTERVAL, intervalHours.toString())
        setSetting(KEY_BG_WIFI, if (wifiOnly) "1" else "0")
    }

    @Synchronized
    fun setLastCheck(at: Long) {
        setSetting(KEY_LAST_CHECK, at.toString())
    }

    // --- JSON views for the web bridge -------------------------------------------------

    @Synchronized
    fun libraryJson(): String {
        val arr = JSONArray()
        for (m in listLibrary()) {
            arr.put(
                JSONObject()
                    .put("sourceId", m.sourceId)
                    .put("url", m.url)
                    .put("title", m.title)
                    .put("author", m.author)
                    .put("thumbnailUrl", m.thumbnailUrl)
                    .put("addedAt", m.addedAt),
            )
        }
        return arr.toString()
    }

    @Synchronized
    fun historyJson(): String {
        val arr = JSONArray()
        for (r in listHistory()) {
            arr.put(
                JSONObject()
                    .put("sourceId", r.sourceId)
                    .put("mangaUrl", r.mangaUrl)
                    .put("mangaTitle", r.mangaTitle)
                    .put("chapterUrl", r.chapterUrl)
                    .put("chapterName", r.chapterName)
                    .put("thumbnailUrl", r.thumbnailUrl)
                    .put("at", r.updatedAt),
            )
        }
        return arr.toString()
    }

    @Synchronized
    fun updatesJson(): String {
        val arr = JSONArray()
        for (g in listUpdates()) {
            val chapters = JSONArray()
            for (ch in g.chapters) {
                chapters.put(
                    JSONObject()
                        .put("chapterId", ch.chapterId)
                        .put("name", ch.chapterName)
                        .put("foundAt", ch.foundAt)
                        .put("seen", ch.seen),
                )
            }
            arr.put(
                JSONObject()
                    .put("mangaId", g.mangaId)
                    .put("sourceId", g.sourceId)
                    .put("url", g.url)
                    .put("title", g.title)
                    .put("thumbnailUrl", g.thumbnailUrl)
                    .put("coverPath", g.coverPath)
                    .put("chapters", chapters),
            )
        }
        return arr.toString()
    }

    @Synchronized
    fun downloadsJson(): String {
        val arr = JSONArray()
        for (d in listDownloads()) {
            arr.put(
                JSONObject()
                    .put("key", d.key)
                    .put("mangaTitle", d.mangaTitle)
                    .put("chapterTitle", d.chapterTitle)
                    .put("sourceId", d.sourceId)
                    .put("mangaUrl", d.mangaUrl)
                    .put("chapterUrl", d.chapterUrl)
                    .put("files", JSONArray(d.files))
                    .put("savedAt", d.savedAt),
            )
        }
        return arr.toString()
    }

    companion object {
        private const val DB_NAME = "yomuverse.db"
        private const val DB_VERSION = 1
        const val MAX_HISTORY = 60

        private const val KEY_SOURCE_ID = "source_id"
        const val KEY_BG_CHECKS = "bg_checks"
        const val KEY_BG_INTERVAL = "bg_interval_hours"
        const val KEY_BG_WIFI = "bg_wifi_only"
        const val KEY_LAST_CHECK = "last_check_at"

        @Volatile
        private var instance: YomuStore? = null

        fun get(context: Context): YomuStore =
            instance ?: synchronized(this) {
                instance ?: YomuStore(context.applicationContext).also { instance = it }
            }
    }
}

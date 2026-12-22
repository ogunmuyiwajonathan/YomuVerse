package eu.kanade.tachiyomi

/** App identity the extensions read (for example in User-Agent headers). */
object AppInfo {
    fun getVersionCode(): Int = 1

    fun getVersionName(): String = "1.0.0"
}

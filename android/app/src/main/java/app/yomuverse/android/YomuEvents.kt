package app.yomuverse.android

/** Process-wide hooks set by the app and the Capacitor plugin. */
object YomuEvents {
    @Volatile
    var onStoreChanged: (() -> Unit)? = null

    @Volatile
    var onDeepLink: ((String) -> Unit)? = null
}

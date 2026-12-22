package app.yomuverse.android

/**
 * Incoming `yomuverse://` links. If the web layer is already listening (the app is running),
 * the link is handed over immediately; otherwise it waits here until the web layer asks for it
 * once it has loaded.
 */
object DeepLinks {
    @Volatile
    private var pending: String? = null

    fun dispatch(url: String) {
        val listener = YomuEvents.onDeepLink
        if (listener != null) {
            listener(url)
        } else {
            pending = url
        }
    }

    fun takePending(): String {
        val value = pending
        pending = null
        return value ?: ""
    }
}

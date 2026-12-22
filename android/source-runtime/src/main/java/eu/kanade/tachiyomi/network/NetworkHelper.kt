package eu.kanade.tachiyomi.network

import android.content.Context
import android.os.Build
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/**
 * Host implementation of the NetworkHelper the extensions expect.
 * A single instance is created by the app at startup (see [init]).
 */
class NetworkHelper(context: Context) {

    val userAgent: String = buildUserAgent()

    val cookieJar: CookieJar = MemoryCookieJar()

    val client: OkHttpClient = OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .callTimeout(2, TimeUnit.MINUTES)
        .addInterceptor { chain ->
            val request = chain.request().newBuilder()
                .header("User-Agent", userAgent)
                .build()
            chain.proceed(request)
        }
        .addInterceptor(okhttp3.CompressionInterceptor(okhttp3.brotli.Brotli, okhttp3.zstd.Zstd))
        .build()

    fun defaultUserAgentProvider(): String = userAgent

    private fun buildUserAgent(): String =
        "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}; ${Build.MODEL}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"

    companion object {
        @Volatile
        lateinit var instance: NetworkHelper
            private set

        fun init(context: Context): NetworkHelper {
            if (!::instance.isInitialized) {
                instance = NetworkHelper(context.applicationContext)
            }
            return instance
        }
    }
}

/** Minimal in-memory cookie jar so sources that log in keep their session per process. */
private class MemoryCookieJar : CookieJar {
    private val cookies = mutableListOf<Cookie>()

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        this.cookies.removeAll { old -> cookies.any { it.name == old.name && it.domain == old.domain } }
        this.cookies.addAll(cookies)
    }

    override fun loadForRequest(url: HttpUrl): List<Cookie> =
        cookies.filter { it.matches(url) }
}

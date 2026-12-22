package app.yomuverse.android

import android.app.Application
import android.content.Context
import app.yomuverse.source.ExtensionHost
import eu.kanade.tachiyomi.network.NetworkHelper
import uy.kohesive.injekt.Injekt

class YomuApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val network = NetworkHelper.init(this)
        Injekt.addSingleton<Application>(this)
        Injekt.addSingleton<Context>(this)
        Injekt.addSingleton(NetworkHelper::class.java, network)
        host = ExtensionHost(this).also { it.loadAll() }
    }

    companion object {
        lateinit var host: ExtensionHost
            private set
    }
}

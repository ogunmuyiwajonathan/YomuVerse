package app.yomuverse.android

import android.app.Application
import android.content.Context
import app.yomuverse.android.widgets.YomuWidgets
import app.yomuverse.source.ExtensionHost
import app.yomuverse.source.YomuStore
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

        Notifier.ensureChannels(this)
        YomuWidgets.appContext = this
        val store = YomuStore.get(this)
        store.onChange = {
            YomuEvents.onStoreChanged?.invoke()
            YomuWidgets.refresh(this)
        }
        YomuWidgets.refresh(this)
        val settings = store.getSettings()
        UpdateScheduler.apply(
            this,
            settings.optBoolean("backgroundChecks", false),
            settings.optInt("intervalHours", 12),
            settings.optBoolean("wifiOnly", true),
        )
    }

    companion object {
        lateinit var host: ExtensionHost
            private set
    }
}

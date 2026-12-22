package app.yomuverse.android

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.yomuverse.source.YomuStore
import java.util.concurrent.TimeUnit

/**
 * Background update check. WorkManager wakes it on the interval saved in settings (default
 * off), respects the "only on Wi-Fi" choice and retries a failed run a couple of times.
 */
class UpdateWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val store = YomuStore.get(applicationContext)
        val settings = store.getSettings()
        if (!settings.optBoolean("backgroundChecks", false)) return Result.success()
        if (settings.optBoolean("wifiOnly", true) && !isUnmetered(applicationContext)) return Result.success()
        return try {
            val outcome = UpdateChecker.run(applicationContext, notify = true)
            if (outcome.checked == 0 && outcome.failed > 0) {
                if (runAttemptCount < MAX_ATTEMPTS) Result.retry() else Result.success()
            } else {
                Result.success()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Background check failed", t)
            if (runAttemptCount < MAX_ATTEMPTS) Result.retry() else Result.success()
        }
    }

    private fun isUnmetered(context: Context): Boolean {
        val cm = context.getSystemService(ConnectivityManager::class.java) ?: return true
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
    }

    companion object {
        private const val TAG = "YomuUpdates"
        private const val MAX_ATTEMPTS = 3
    }
}

/** Schedules or cancels the unique periodic update check from the saved settings. */
object UpdateScheduler {
    const val WORK_NAME = "yomuverse-update-check"

    fun apply(context: Context, backgroundChecks: Boolean, intervalHours: Int, wifiOnly: Boolean) {
        val workManager = WorkManager.getInstance(context.applicationContext)
        if (!backgroundChecks) {
            workManager.cancelUniqueWork(WORK_NAME)
            return
        }
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED)
            .build()
        val hours = intervalHours.coerceIn(1, 168).toLong()
        val request = PeriodicWorkRequestBuilder<UpdateWorker>(hours, TimeUnit.HOURS)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
            .build()
        workManager.enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, request)
    }
}

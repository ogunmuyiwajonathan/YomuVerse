package tachiyomi.core.common.util.lang

import kotlinx.coroutines.suspendCancellableCoroutine
import rx.Observable
import rx.Subscriber
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Awaits the single value of an RxJava 1 Observable (the extensions' legacy API). */
suspend fun <T> Observable<T>.awaitSingle(): T = suspendCancellableCoroutine { continuation ->
    val subscriber = object : Subscriber<T>() {
        override fun onNext(value: T) {
            if (!continuation.isCompleted) {
                continuation.resume(value)
            }
            unsubscribe()
        }

        override fun onError(e: Throwable) {
            if (!continuation.isCompleted) {
                continuation.resumeWithException(e)
            }
        }

        override fun onCompleted() {
            if (!continuation.isCompleted) {
                continuation.resumeWithException(IllegalStateException("Observable completed without a value"))
            }
        }
    }
    continuation.invokeOnCancellation { subscriber.unsubscribe() }
    subscribe(subscriber)
}

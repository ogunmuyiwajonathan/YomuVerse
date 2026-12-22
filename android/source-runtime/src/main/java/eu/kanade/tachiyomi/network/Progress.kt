package eu.kanade.tachiyomi.network

import okhttp3.ResponseBody
import okio.Buffer
import okio.BufferedSource
import okio.ForwardingSource
import okio.buffer

interface ProgressListener {
    fun update(bytesRead: Long, contentLength: Long, done: Boolean)
}

internal class ProgressResponseBody(
    private val responseBody: ResponseBody,
    private val progressListener: ProgressListener,
    private val existingSize: Long = 0L,
) : ResponseBody() {
    private val bufferedSource: BufferedSource by lazy {
        val source = object : ForwardingSource(responseBody.source()) {
            private var totalBytesRead = 0L

            override fun read(sink: Buffer, byteCount: Long): Long {
                val bytesRead = super.read(sink, byteCount)
                totalBytesRead += if (bytesRead == -1L) 0 else bytesRead
                val contentLength = contentLength() + existingSize
                val done = contentLength != -1L && totalBytesRead == contentLength
                progressListener.update(totalBytesRead, contentLength, done)
                return bytesRead
            }
        }
        source.buffer()
    }

    override fun contentType() = responseBody.contentType()

    override fun contentLength(): Long = responseBody.contentLength()

    override fun source(): BufferedSource = bufferedSource
}

package com.alking.cameraai.recorder

import java.io.Closeable
import java.nio.ByteBuffer
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * Writes samples to storage on its own thread, so slow storage (a game loading a level) does not
 * hold up the encoders. When the queue is full the caller waits; samples are never dropped.
 *
 * Plain JVM code, tested on the desktop.
 */
internal class QueuedMp4Writer(
    private val target: CrashSafeMp4Writer,
    private val maxBytes: Long,
    private val onError: () -> Unit
) : Closeable {

    private class Sample(val track: Int, val data: ByteArray, val timeUs: Long, val keyFrame: Boolean)

    private val lock = ReentrantLock()
    private val changed = lock.newCondition()
    private val queue = ArrayDeque<Sample>()
    private var queuedBytes = 0L
    private var closing = false
    private var failed = false

    private val thread = Thread({ drain() }, "AlkingFileWriter").apply { start() }

    val isBehind: Boolean
        get() = lock.withLock { queuedBytes > maxBytes / 2 }

    /** Copies `size` bytes from the buffer's position. */
    fun write(track: Int, buffer: ByteBuffer, size: Int, timeUs: Long, keyFrame: Boolean) {
        val sample = Sample(track, ByteArray(size).also { buffer.get(it) }, timeUs, keyFrame)
        lock.withLock {
            while (queue.isNotEmpty() && queuedBytes + size > maxBytes && !failed && !closing) changed.await()
            if (failed || closing) return
            queue.addLast(sample)
            queuedBytes += size
            changed.signalAll()
        }
    }

    fun sync() = target.sync()

    /** Writes what is queued, then finishes the file. When it throws, the journal is still there. */
    override fun close() {
        lock.withLock {
            closing = true
            changed.signalAll()
        }
        thread.join(CLOSE_TIMEOUT_MS)
        check(!thread.isAlive) { "storage is not responding" }
        target.close()
    }

    private fun drain() {
        while (true) {
            val sample = lock.withLock {
                while (queue.isEmpty() && !closing) changed.await()
                queue.firstOrNull()
            } ?: return
            try {
                if (sample.track == CrashSafeMp4Writer.VIDEO) {
                    target.writeVideo(sample.data, sample.data.size, sample.timeUs, sample.keyFrame)
                } else {
                    target.writeAudio(sample.data, sample.data.size, sample.timeUs)
                }
            } catch (_: Exception) {
                lock.withLock {
                    failed = true
                    queue.clear()
                    queuedBytes = 0L
                    changed.signalAll()
                }
                onError()
                return
            }
            lock.withLock {
                queue.removeFirst()
                queuedBytes -= sample.data.size
                changed.signalAll()
            }
        }
    }

    private companion object {
        const val CLOSE_TIMEOUT_MS = 4_000L
    }
}

package com.alking.cameraai.recorder

import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class CrashSafeMp4Test {
    @get:Rule
    val folder = TemporaryFolder()

    private val video = Mp4Video(720, 1280, byteArrayOf(0x67, 0x42, 0, 0x1F), byteArrayOf(0x68, 1), intArrayOf(1, 1, 1, 0))
    private val audio = Mp4Audio(44_100, 2, byteArrayOf(0x12, 0x10))

    private fun frame(number: Int) = byteArrayOf(0, 0, 0, 1, 0x65, number.toByte(), 7)

    private fun write(writer: CrashSafeMp4Writer, frames: IntRange) = frames.forEach { i ->
        writer.writeVideo(frame(i), 7, i * 33_333L, keyFrame = i % 30 == 0)
        writer.writeAudio(byteArrayOf(1, 2, i.toByte()), 3, i * 23_220L + 5_000L)
    }

    /** Leaves what an app that was killed leaves. The copy exists because Windows locks open files. */
    private fun crash(file: File, journal: File, frames: IntRange) {
        val openFile = File(folder.root, "open.mp4")
        val openJournal = File(folder.root, "open.idx")
        write(CrashSafeMp4Writer(openFile, openJournal, video, audio), frames)
        openFile.copyTo(file)
        openJournal.copyTo(journal)
    }

    @Test
    fun recoveredFileEqualsOneThatWasClosedNormally() {
        val closed = File(folder.root, "closed.mp4")
        val journal = File(folder.root, "closed.idx")
        CrashSafeMp4Writer(closed, journal, video, audio).use { write(it, 0..99) }
        assertFalse(journal.exists())

        val crashed = File(folder.root, "crashed.mp4")
        val leftJournal = File(folder.root, "crashed.idx")
        crash(crashed, leftJournal, 0..99)
        assertTrue(CrashSafeMp4Writer.recover(crashed, leftJournal))
        assertArrayEquals(closed.readBytes(), crashed.readBytes())
        assertFalse(leftJournal.exists())
    }

    @Test
    fun queuedWriterGivesTheSameFileEvenWhenItsQueueIsTiny() {
        val direct = File(folder.root, "direct.mp4")
        CrashSafeMp4Writer(direct, File(folder.root, "direct.idx"), video, audio).use { write(it, 0..499) }

        val queued = File(folder.root, "queued.mp4")
        val target = CrashSafeMp4Writer(queued, File(folder.root, "queued.idx"), video, audio)
        QueuedMp4Writer(target, maxBytes = 20L) { throw AssertionError("write failed") }.use { writer ->
            for (i in 0..499) {
                writer.write(CrashSafeMp4Writer.VIDEO, ByteBuffer.wrap(frame(i)), 7, i * 33_333L, i % 30 == 0)
                val sound = ByteBuffer.wrap(byteArrayOf(1, 2, i.toByte()))
                writer.write(CrashSafeMp4Writer.AUDIO, sound, 3, i * 23_220L + 5_000L, true)
            }
        }
        assertArrayEquals(direct.readBytes(), queued.readBytes())
    }

    @Test
    fun failingStorageIsReportedOnceAndNeverBlocksTheEncoder() {
        val target = CrashSafeMp4Writer(File(folder.root, "full.mp4"), File(folder.root, "full.idx"), video, audio)
        write(target, 0..1)
        target.close() // Every write from here on fails, as on a full disk.
        val errors = AtomicInteger()
        val writer = QueuedMp4Writer(target, maxBytes = 20L) { errors.incrementAndGet() }
        for (i in 0..199) writer.write(CrashSafeMp4Writer.VIDEO, ByteBuffer.wrap(frame(i)), 7, i * 33_333L, false)
        try {
            writer.close()
        } catch (_: Exception) {
        }
        assertEquals(1, errors.get())
    }

    @Test
    fun samplesMissingFromTheFileAreLeftOut() {
        val expected = File(folder.root, "expected.mp4")
        CrashSafeMp4Writer(expected, File(folder.root, "expected.idx"), video, audio).use { write(it, 0..49) }

        val file = File(folder.root, "cut.mp4")
        val journal = File(folder.root, "cut.idx")
        crash(file, journal, 0..99)
        // As after a power loss: half of the samples reached the storage, and the last one only partly.
        RandomAccessFile(file, "rw").use { it.setLength(40L + 50 * (7 + 3) + 2) }
        assertTrue(CrashSafeMp4Writer.recover(file, journal))
        assertArrayEquals(expected.readBytes(), file.readBytes())
    }

    @Test
    fun nothingPlayableIsNotRecovered() {
        val file = File(folder.root, "empty.mp4")
        val journal = File(folder.root, "empty.idx")
        CrashSafeMp4Writer(file, journal, video, audio).writeAudio(byteArrayOf(1), 1, 0L)
        assertFalse(CrashSafeMp4Writer.recover(file, journal))
        journal.writeBytes(byteArrayOf(1, 2, 3))
        assertFalse(CrashSafeMp4Writer.recover(file, journal))
        assertFalse(CrashSafeMp4Writer.recover(file, File(folder.root, "missing.idx")))
    }

    @Test
    fun startCodesBecomeLengths() {
        val input = byteArrayOf(0, 0, 0, 1, 9, 16, 0, 0, 1, 0x65, 0, 0, 3, 1)
        val output = ByteArray(32)
        val size = CrashSafeMp4Writer.annexBToLengths(input, input.size, output)
        assertArrayEquals(byteArrayOf(0, 0, 0, 2, 9, 16, 0, 0, 0, 5, 0x65, 0, 0, 3, 1), output.copyOf(size))
        assertArrayEquals(byteArrayOf(0x67, 1), CrashSafeMp4Writer.withoutStartCode(byteArrayOf(0, 0, 0, 1, 0x67, 1)))
        assertEquals(0, CrashSafeMp4Writer.annexBToLengths(byteArrayOf(5, 5, 5), 3, output))
    }
}

package com.alking.cameraai.recorder

import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.EOFException
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile

/** H.264 track settings. `color` holds the nclx primaries, transfer, matrix and full-range flag. */
internal class Mp4Video(val width: Int, val height: Int, val sps: ByteArray, val pps: ByteArray, val color: IntArray?)

/** AAC track settings; `config` is the AudioSpecificConfig. */
internal class Mp4Audio(val sampleRate: Int, val channels: Int, val config: ByteArray)

/**
 * Writes an MP4 whose recording survives a crash. An MP4 is unreadable without the index at its
 * end, so every sample is also noted in a small journal next to the file. After a sudden stop,
 * [recover] builds the missing index from that journal.
 *
 * Plain JVM code with no Android classes, so it is tested on the desktop. Not thread-safe,
 * except [sync].
 */
internal class CrashSafeMp4Writer(
    file: File,
    private val journalFile: File,
    video: Mp4Video,
    audio: Mp4Audio?
) : Closeable {

    private val output = RandomAccessFile(file, "rw")
    private val journalStream = FileOutputStream(journalFile)
    private val journal = DataOutputStream(journalStream)
    private val index = Mp4Index(video, audio)
    private val record = ByteArray(RECORD_BYTES)
    private var scratch = ByteArray(256 * 1024)
    private var failed = false

    init {
        output.setLength(0L)
        output.write(Mp4Index.header())
        index.writeSettings(journal)
    }

    /** `data` is one access unit with Annex B start codes, as MediaCodec delivers it. */
    fun writeVideo(data: ByteArray, size: Int, timeUs: Long, keyFrame: Boolean) {
        // A three-byte start code grows by one byte when it becomes a length.
        val worstCase = size + size / 3 + 4
        if (scratch.size < worstCase) scratch = ByteArray(worstCase)
        val length = annexBToLengths(data, size, scratch)
        if (length > 0) append(VIDEO, scratch, length, timeUs, keyFrame)
    }

    fun writeAudio(data: ByteArray, size: Int, timeUs: Long) {
        if (size > 0) append(AUDIO, data, size, timeUs, true)
    }

    private fun append(track: Int, data: ByteArray, size: Int, timeUs: Long, keyFrame: Boolean) {
        if (failed) return
        try {
            output.write(data, 0, size)
            record[0] = track.toByte()
            record[1] = if (keyFrame) 1 else 0
            for (i in 0 until 4) record[2 + i] = (size ushr (24 - 8 * i)).toByte()
            for (i in 0 until 8) record[6 + i] = (timeUs ushr (56 - 8 * i)).toByte()
            journal.write(record)
        } catch (ex: Exception) {
            // The journal no longer matches the file past this point, so nothing more may follow.
            failed = true
            throw ex
        }
        index.add(track, size, timeUs, keyFrame)
    }

    /** Pushes everything to storage, so a power loss costs seconds at most. Any thread. */
    fun sync() {
        try {
            output.channel.force(false)
            journalStream.channel.force(false)
        } catch (_: Exception) {
            // Closed meanwhile, or the storage is failing; the next write reports a real failure.
        }
    }

    /** Leaves the journal behind when it throws, so the recording can still be recovered. */
    override fun close() {
        try {
            index.finish(output)
        } finally {
            output.close()
            journal.close()
        }
        journalFile.delete()
    }

    companion object {
        const val VIDEO = 0
        const val AUDIO = 1
        private const val RECORD_BYTES = 14

        /** Finishes an interrupted recording in place. False when nothing playable was captured. */
        fun recover(file: File, journalFile: File): Boolean {
            if (!file.isFile || !journalFile.isFile) return false
            RandomAccessFile(file, "rw").use { output ->
                DataInputStream(journalFile.inputStream().buffered()).use { input ->
                    val index = try {
                        Mp4Index.readSettings(input)
                    } catch (_: Exception) {
                        return false
                    }
                    try {
                        while (true) {
                            val track = input.readByte().toInt()
                            val keyFrame = input.readByte().toInt() == 1
                            val size = input.readInt()
                            val timeUs = input.readLong()
                            val valid = track in VIDEO..AUDIO && size > 0 && timeUs >= 0L &&
                                index.dataEnd + size <= output.length()
                            if (!valid || !index.accepts(track)) break
                            index.add(track, size, timeUs, keyFrame)
                        }
                    } catch (_: EOFException) {
                        // The last note was cut off, which is expected here.
                    }
                    if (!index.hasVideo) return false
                    index.finish(output)
                }
            }
            journalFile.delete()
            return true
        }

        /** Replaces start codes with four-byte lengths, as MP4 requires. Returns the bytes written. */
        internal fun annexBToLengths(data: ByteArray, size: Int, target: ByteArray): Int {
            var written = 0
            var unitStart = -1
            fun finishUnit(end: Int) {
                if (unitStart < 0) return
                var last = end
                while (last > unitStart && data[last - 1].toInt() == 0) last -= 1
                val length = last - unitStart
                if (length <= 0) return
                for (i in 0 until 4) target[written + i] = (length ushr (24 - 8 * i)).toByte()
                System.arraycopy(data, unitStart, target, written + 4, length)
                written += 4 + length
            }
            var i = 0
            while (i + 2 < size) {
                val third = data[i + 2].toInt()
                if (third and 0xFE != 0) {
                    i += 3
                } else if (third == 1 && data[i + 1].toInt() == 0 && data[i].toInt() == 0) {
                    finishUnit(i)
                    unitStart = i + 3
                    i += 3
                } else {
                    i += 1
                }
            }
            finishUnit(size)
            return written
        }

        fun withoutStartCode(unit: ByteArray): ByteArray {
            val one = unit.indexOfFirst { it.toInt() != 0 }
            return if (one >= 2 && unit[one].toInt() == 1) unit.copyOfRange(one + 1, unit.size) else unit
        }
    }
}

/** The sample tables of one recording, and the MP4 boxes built from them. */
private class Mp4Index(private val video: Mp4Video, private val audio: Mp4Audio?) {

    private class Samples {
        var count = 0
        var sizes = IntArray(4096)
        var timesUs = LongArray(4096)
        val keyFrames = ArrayList<Int>()
        var chunkOffsets = LongArray(1024)
        var chunkSamples = IntArray(1024)
        var chunks = 0

        fun add(size: Int, timeUs: Long, keyFrame: Boolean, offset: Long, newChunk: Boolean) {
            if (count == sizes.size) {
                sizes = sizes.copyOf(count * 2)
                timesUs = timesUs.copyOf(count * 2)
            }
            sizes[count] = size
            timesUs[count] = timeUs
            count += 1
            if (keyFrame) keyFrames.add(count)
            if (newChunk) {
                if (chunks == chunkOffsets.size) {
                    chunkOffsets = chunkOffsets.copyOf(chunks * 2)
                    chunkSamples = chunkSamples.copyOf(chunks * 2)
                }
                chunkOffsets[chunks] = offset
                chunks += 1
            }
            chunkSamples[chunks - 1] += 1
        }
    }

    private val tracks = arrayOf(Samples(), Samples())
    private var lastTrack = -1
    var dataEnd = HEADER_BYTES
        private set
    val hasVideo: Boolean get() = tracks[CrashSafeMp4Writer.VIDEO].count > 0

    fun accepts(track: Int) = track == CrashSafeMp4Writer.VIDEO || audio != null

    fun add(track: Int, size: Int, timeUs: Long, keyFrame: Boolean) {
        tracks[track].add(size, timeUs, keyFrame, dataEnd, newChunk = track != lastTrack)
        lastTrack = track
        dataEnd += size
    }

    fun writeSettings(out: DataOutputStream) {
        out.writeInt(JOURNAL_MAGIC)
        out.writeInt(video.width)
        out.writeInt(video.height)
        writeBlock(out, video.sps)
        writeBlock(out, video.pps)
        out.writeInt(video.color?.size ?: 0)
        video.color?.forEach(out::writeInt)
        out.writeInt(audio?.sampleRate ?: 0)
        if (audio != null) {
            out.writeInt(audio.channels)
            writeBlock(out, audio.config)
        }
    }

    private fun writeBlock(out: DataOutputStream, bytes: ByteArray) {
        out.writeInt(bytes.size)
        out.write(bytes)
    }

    /** Appends the index and corrects the media size. Safe to repeat after an interruption. */
    fun finish(output: RandomAccessFile) {
        check(hasVideo) { "no frames were captured" }
        output.setLength(dataEnd)
        output.seek(dataEnd)
        output.write(moov())
        output.seek(MDAT_SIZE_OFFSET)
        output.writeLong(dataEnd - MDAT_START)
    }

    private fun box(type: String, build: DataOutputStream.() -> Unit): ByteArray {
        val body = ByteArrayOutputStream()
        DataOutputStream(body).build()
        val result = ByteArrayOutputStream(body.size() + 8)
        DataOutputStream(result).apply {
            writeInt(body.size() + 8)
            writeBytes(type)
            body.writeTo(this)
        }
        return result.toByteArray()
    }

    private fun fullBox(type: String, flags: Int = 0, build: DataOutputStream.() -> Unit) = box(type) {
        writeInt(flags)
        build()
    }

    private fun DataOutputStream.zeros(count: Int) = write(ByteArray(count))

    private fun DataOutputStream.identityMatrix() =
        intArrayOf(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000).forEach { writeInt(it) }

    private fun ticks(timeUs: Long, timescale: Int) = (timeUs * timescale + 500_000L) / 1_000_000L

    /** Sample lengths in ticks. The last one repeats the one before it, or uses `fallback`. */
    private fun durations(samples: Samples, timescale: Int, fallback: Int) = IntArray(samples.count).also { result ->
        for (i in 0 until samples.count - 1) {
            result[i] = (ticks(samples.timesUs[i + 1], timescale) - ticks(samples.timesUs[i], timescale))
                .coerceIn(1L, Int.MAX_VALUE.toLong()).toInt()
        }
        result[samples.count - 1] = if (samples.count > 1) result[samples.count - 2] else fallback
    }

    private fun moov(): ByteArray {
        val movieTracks = ArrayList<ByteArray>()
        var durationMs = 0L
        fun track(id: Int, timescale: Int, fallback: Int, entry: ByteArray) {
            val samples = tracks[id - 1]
            val durations = durations(samples, timescale, fallback)
            val mediaTicks = durations.fold(0L) { sum, value -> sum + value }
            val mediaMs = mediaTicks * 1000L / timescale
            val startMs = samples.timesUs[0] / 1000L
            durationMs = maxOf(durationMs, startMs + mediaMs)
            movieTracks.add(trak(id, timescale, durations, mediaTicks, mediaMs, startMs, entry))
        }
        track(1, VIDEO_TIMESCALE, VIDEO_TIMESCALE / 30, avc1())
        if (audio != null && tracks[1].count > 0) track(2, audio.sampleRate, AAC_FRAME, mp4a(audio))
        return box("moov") {
            write(fullBox("mvhd") {
                zeros(8)
                writeInt(1000)
                writeInt(durationMs.toInt())
                writeInt(0x10000)
                writeShort(0x0100)
                zeros(10)
                identityMatrix()
                zeros(24)
                writeInt(3)
            })
            movieTracks.forEach { write(it) }
        }
    }

    private fun trak(
        id: Int, timescale: Int, durations: IntArray, mediaTicks: Long, mediaMs: Long, startMs: Long, entry: ByteArray
    ): ByteArray {
        val isVideo = id == 1
        return box("trak") {
            write(fullBox("tkhd", flags = 3) {
                zeros(8)
                writeInt(id)
                zeros(4)
                writeInt((startMs + mediaMs).toInt())
                zeros(12)
                writeShort(if (isVideo) 0 else 0x0100)
                zeros(2)
                identityMatrix()
                writeInt(if (isVideo) video.width shl 16 else 0)
                writeInt(if (isVideo) video.height shl 16 else 0)
            })
            if (startMs > 0L) {
                // This track begins later than the recording: wait first, then play all of it.
                write(box("edts") {
                    write(fullBox("elst") {
                        writeInt(2)
                        writeInt(startMs.toInt())
                        writeInt(-1)
                        writeInt(0x10000)
                        writeInt(mediaMs.toInt())
                        writeInt(0)
                        writeInt(0x10000)
                    })
                })
            }
            write(box("mdia") {
                write(fullBox("mdhd") {
                    zeros(8)
                    writeInt(timescale)
                    writeInt(mediaTicks.toInt())
                    writeShort(0x55C4) // "und"
                    zeros(2)
                })
                write(fullBox("hdlr") {
                    zeros(4)
                    writeBytes(if (isVideo) "vide" else "soun")
                    zeros(12)
                    writeBytes("Alking Screen\u0000")
                })
                write(box("minf") {
                    write(if (isVideo) fullBox("vmhd", flags = 1) { zeros(8) } else fullBox("smhd") { zeros(4) })
                    write(box("dinf") {
                        write(fullBox("dref") {
                            writeInt(1)
                            write(fullBox("url ", flags = 1) {})
                        })
                    })
                    write(sampleTable(tracks[id - 1], durations, isVideo, entry))
                })
            })
        }
    }

    private fun sampleTable(samples: Samples, durations: IntArray, isVideo: Boolean, entry: ByteArray) = box("stbl") {
        write(fullBox("stsd") {
            writeInt(1)
            write(entry)
        })
        write(fullBox("stts") {
            writeRuns(durations, durations.size) { _, length, value ->
                writeInt(length)
                writeInt(value)
            }
        })
        if (isVideo) {
            write(fullBox("stss") {
                writeInt(samples.keyFrames.size)
                samples.keyFrames.forEach { writeInt(it) }
            })
        }
        write(fullBox("stsc") {
            writeRuns(samples.chunkSamples, samples.chunks) { start, _, value ->
                writeInt(start + 1)
                writeInt(value)
                writeInt(1)
            }
        })
        write(fullBox("stsz") {
            writeInt(0)
            writeInt(samples.count)
            for (i in 0 until samples.count) writeInt(samples.sizes[i])
        })
        write(fullBox("co64") {
            writeInt(samples.chunks)
            for (i in 0 until samples.chunks) writeLong(samples.chunkOffsets[i])
        })
    }

    /** Writes how many runs of equal values there are, then each run's start, length and value. */
    private fun DataOutputStream.writeRuns(values: IntArray, count: Int, writeRun: (Int, Int, Int) -> Unit) {
        var runs = 0
        for (i in 0 until count) if (i == 0 || values[i] != values[i - 1]) runs += 1
        writeInt(runs)
        var start = 0
        for (i in 1..count) {
            if (i == count || values[i] != values[start]) {
                writeRun(start, i - start, values[start])
                start = i
            }
        }
    }

    private fun avc1() = box("avc1") {
        zeros(6)
        writeShort(1)
        zeros(16)
        writeShort(video.width)
        writeShort(video.height)
        writeInt(0x480000)
        writeInt(0x480000)
        zeros(4)
        writeShort(1)
        zeros(32)
        writeShort(24)
        writeShort(-1)
        write(box("avcC") {
            writeByte(1)
            write(video.sps, 1, 3)
            writeByte(0xFF)
            writeByte(0xE1)
            writeShort(video.sps.size)
            write(video.sps)
            writeByte(1)
            writeShort(video.pps.size)
            write(video.pps)
            // High profiles also state 4:2:0 chroma and 8 bits per sample.
            if ((video.sps[1].toInt() and 0xFF) in HIGH_PROFILES) {
                write(byteArrayOf(0xFD.toByte(), 0xF8.toByte(), 0xF8.toByte(), 0))
            }
        })
        video.color?.let { color ->
            write(box("colr") {
                writeBytes("nclx")
                writeShort(color[0])
                writeShort(color[1])
                writeShort(color[2])
                writeByte(if (color[3] == 1) 0x80 else 0)
            })
        }
    }

    private fun mp4a(settings: Mp4Audio) = box("mp4a") {
        zeros(6)
        writeShort(1)
        zeros(8)
        writeShort(settings.channels)
        writeShort(16)
        zeros(4)
        writeInt(settings.sampleRate shl 16)
        write(fullBox("esds") {
            val config = settings.config
            writeByte(3)
            writeByte(23 + config.size)
            writeShort(2)
            writeByte(0)
            writeByte(4)
            writeByte(15 + config.size)
            writeByte(0x40) // AAC
            writeByte(0x15) // Audio stream
            zeros(11)
            writeByte(5)
            writeByte(config.size)
            write(config)
            writeByte(6)
            writeByte(1)
            writeByte(2)
        })
    }

    companion object {
        private const val JOURNAL_MAGIC = 0x414C4B31
        private const val VIDEO_TIMESCALE = 90_000
        private const val AAC_FRAME = 1024
        private const val MAX_SETTINGS_BYTES = 4096
        private val HIGH_PROFILES = setOf(100, 110, 122, 144)
        private const val MDAT_START = 24L
        private const val MDAT_SIZE_OFFSET = MDAT_START + 8L
        private const val HEADER_BYTES = MDAT_START + 16L

        /** `ftyp`, then `mdat` with a 64-bit size, so a recording may exceed 4 GB. */
        fun header(): ByteArray {
            val bytes = ByteArrayOutputStream()
            DataOutputStream(bytes).apply {
                writeInt(MDAT_START.toInt())
                writeBytes("ftypisom")
                writeInt(0x200)
                writeBytes("isommp42")
                writeInt(1)
                writeBytes("mdat")
                writeLong(16L)
            }
            return bytes.toByteArray()
        }

        fun readSettings(input: DataInputStream): Mp4Index {
            fun block(): ByteArray {
                val size = input.readInt()
                check(size in 1..MAX_SETTINGS_BYTES)
                return ByteArray(size).also { input.readFully(it) }
            }
            check(input.readInt() == JOURNAL_MAGIC)
            val width = input.readInt()
            val height = input.readInt()
            val sps = block()
            val pps = block()
            val colorCount = input.readInt()
            check(colorCount == 0 || colorCount == 4)
            val color = if (colorCount == 4) IntArray(4) { input.readInt() } else null
            val sampleRate = input.readInt()
            val audio = if (sampleRate > 0) Mp4Audio(sampleRate, input.readInt(), block()) else null
            return Mp4Index(Mp4Video(width, height, sps, pps, color), audio)
        }
    }
}

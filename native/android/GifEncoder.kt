package com.alking.cameraai.recorder

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.os.Build
import java.io.File
import java.io.OutputStream

/** Turns a short part of a recording into an animated GIF. */
internal object GifExporter {
    private const val MAX_DURATION_MS = 10_000L
    private const val FRAME_INTERVAL_MS = 120L
    private const val MAX_EDGE = 480

    fun export(source: File, target: File, startMs: Long, endMs: Long) {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(source.absolutePath)
            target.outputStream().buffered().use { output ->
                var encoder: GifEncoder? = null
                var pixels = IntArray(0)
                val lastMs = minOf(endMs, startMs + MAX_DURATION_MS)
                for (timeMs in startMs until lastMs step FRAME_INTERVAL_MS) {
                    val frame = frameAt(retriever, timeMs) ?: continue
                    val gif = encoder ?: GifEncoder(output, frame.width, frame.height).also {
                        encoder = it
                        pixels = IntArray(frame.width * frame.height)
                    }
                    frame.getPixels(pixels, 0, frame.width, 0, 0, frame.width, frame.height)
                    frame.recycle()
                    gif.addFrame(pixels, (FRAME_INTERVAL_MS / 10).toInt())
                }
                checkNotNull(encoder) { "No frames" }.finish()
            }
        } finally {
            retriever.release()
        }
    }

    private fun frameAt(retriever: MediaMetadataRetriever, timeMs: Long): Bitmap? {
        val option = MediaMetadataRetriever.OPTION_CLOSEST
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            return retriever.getScaledFrameAtTime(timeMs * 1000L, option, MAX_EDGE, MAX_EDGE)
        }
        val frame = retriever.getFrameAtTime(timeMs * 1000L, option) ?: return null
        val scale = MAX_EDGE.toFloat() / maxOf(frame.width, frame.height)
        if (scale >= 1f) return frame
        val scaled = Bitmap.createScaledBitmap(
            frame, (frame.width * scale).toInt().coerceAtLeast(1), (frame.height * scale).toInt().coerceAtLeast(1), true
        )
        frame.recycle()
        return scaled
    }
}

/**
 * Minimal looping GIF89a writer.
 * shortcut: one fixed 252-colour palette with ordered dithering; use per-clip palettes if quality matters more.
 */
internal class GifEncoder(private val output: OutputStream, private val width: Int, private val height: Int) {
    private val indices = ByteArray(width * height)
    private val dictionary = ShortArray(MAX_CODES * 256)
    private val block = ByteArray(255)
    private var blockSize = 0
    private var bitBuffer = 0
    private var bitCount = 0

    init {
        output.write("GIF89a".toByteArray(Charsets.US_ASCII))
        writeShort(width)
        writeShort(height)
        output.write(byteArrayOf(0xF7.toByte(), 0, 0)) // 256-colour global palette
        for (index in 0 until 256) {
            val inPalette = index < RED * GREEN * BLUE
            output.write(if (inPalette) index / (GREEN * BLUE) * 255 / (RED - 1) else 0)
            output.write(if (inPalette) index / BLUE % GREEN * 255 / (GREEN - 1) else 0)
            output.write(if (inPalette) index % BLUE * 255 / (BLUE - 1) else 0)
        }
        output.write(byteArrayOf(0x21, 0xFF.toByte(), 11))
        output.write("NETSCAPE2.0".toByteArray(Charsets.US_ASCII))
        output.write(byteArrayOf(3, 1, 0, 0, 0)) // loop forever
    }

    fun addFrame(argb: IntArray, delayCentiseconds: Int) {
        for (i in indices.indices) {
            val threshold = BAYER[(i / width and 3) * 4 + (i % width and 3)]
            val color = argb[i]
            val r = level(color shr 16 and 255, RED, threshold)
            val g = level(color shr 8 and 255, GREEN, threshold)
            val b = level(color and 255, BLUE, threshold)
            indices[i] = ((r * GREEN + g) * BLUE + b).toByte()
        }
        output.write(byteArrayOf(0x21, 0xF9.toByte(), 4, 4))
        writeShort(delayCentiseconds)
        output.write(byteArrayOf(0, 0, 0x2C, 0, 0, 0, 0))
        writeShort(width)
        writeShort(height)
        output.write(0)
        writeImageData()
    }

    fun finish() = output.write(0x3B)

    private fun level(value: Int, levels: Int, threshold: Int) =
        (value * (levels - 1) * 16 + threshold * 255) / (255 * 16)

    private fun writeImageData() {
        output.write(8)
        var codeSize = 9
        var nextCode = FIRST_CODE
        dictionary.fill(-1)
        writeCode(CLEAR_CODE, codeSize)
        var prefix = indices[0].toInt() and 255
        for (i in 1 until indices.size) {
            val value = indices[i].toInt() and 255
            val key = prefix * 256 + value
            val known = dictionary[key].toInt()
            if (known >= 0) {
                prefix = known
                continue
            }
            writeCode(prefix, codeSize)
            if (nextCode < MAX_CODES) {
                if (nextCode == 1 shl codeSize) codeSize += 1
                dictionary[key] = nextCode.toShort()
                nextCode += 1
            } else {
                writeCode(CLEAR_CODE, codeSize)
                dictionary.fill(-1)
                codeSize = 9
                nextCode = FIRST_CODE
            }
            prefix = value
        }
        writeCode(prefix, codeSize)
        // The decoder may already have widened its codes after the last one.
        if (nextCode == 1 shl codeSize && codeSize < 12) codeSize += 1
        writeCode(END_CODE, codeSize)
        while (bitCount > 0) flushByte()
        flushBlock()
        output.write(0)
    }

    private fun writeCode(code: Int, size: Int) {
        bitBuffer = bitBuffer or (code shl bitCount)
        bitCount += size
        while (bitCount >= 8) flushByte()
    }

    private fun flushByte() {
        block[blockSize++] = bitBuffer.toByte()
        bitBuffer = bitBuffer ushr 8
        bitCount = maxOf(0, bitCount - 8)
        if (blockSize == block.size) flushBlock()
    }

    private fun flushBlock() {
        if (blockSize == 0) return
        output.write(blockSize)
        output.write(block, 0, blockSize)
        blockSize = 0
    }

    private fun writeShort(value: Int) {
        output.write(value and 255)
        output.write(value shr 8 and 255)
    }

    private companion object {
        const val RED = 6
        const val GREEN = 7
        const val BLUE = 6
        const val MAX_CODES = 4096
        const val CLEAR_CODE = 256
        const val END_CODE = 257
        const val FIRST_CODE = 258
        val BAYER = intArrayOf(0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)
    }
}

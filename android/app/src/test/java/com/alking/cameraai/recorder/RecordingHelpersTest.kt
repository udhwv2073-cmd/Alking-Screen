package com.alking.cameraai.recorder

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

class RecordingHelpersTest {
    @Test
    fun mixesMicrophoneIntoBothChannelsAndClamps() {
        val stereo = shortArrayOf(100, -100, 32000, -32000)
        mixMonoIntoStereo(stereo, shortArrayOf(50, 1000))
        assertArrayEquals(shortArrayOf(150, -50, 32767, -31000), stereo)
    }

    @Test
    fun shakeNeedsThreeStrongPeaksWithinOneSecond() {
        var shakes = 0
        val detector = ShakeDetector { shakes += 1 }
        detector.onSample(3f, 0)
        detector.onSample(3f, 50) // Same movement, too close to count.
        detector.onSample(3f, 300)
        assertEquals(0, shakes)
        detector.onSample(1f, 400)
        detector.onSample(3f, 600)
        assertEquals(1, shakes)
        listOf(5_000L, 6_500L, 8_000L).forEach { detector.onSample(3f, it) }
        assertEquals(1, shakes)
    }

    @Test
    fun editedSizeNeverUpscalesAndStaysEven() {
        assertEquals(Pair(720, 1600), RecordingEditor.outputSize(1080, 2400, 720))
        assertEquals(Pair(480, 854), RecordingEditor.outputSize(480, 853, 720))
        assertEquals(Pair(864, 1920), RecordingEditor.outputSize(864, 1920, null))
    }

    /** Reads the file back with the JVM's own decoder, across several dictionary resets. */
    @Test
    fun gifCanBeDecodedByAnIndependentReader() {
        val width = 200
        val height = 150
        val random = java.util.Random(7)
        val noise = IntArray(width * height) { random.nextInt() or (0xFF shl 24) }
        val white = IntArray(width * height) { -1 }
        val bytes = java.io.ByteArrayOutputStream()
        GifEncoder(bytes, width, height).apply {
            addFrame(noise, 12)
            addFrame(white, 12)
            finish()
        }

        // Reflection, because the Android compile classpath has no javax.imageio.
        val imageIo = Class.forName("javax.imageio.ImageIO")
        val stream = imageIo.getMethod("createImageInputStream", Any::class.java)
            .invoke(null, java.io.ByteArrayInputStream(bytes.toByteArray()))
        val readers = imageIo.getMethod("getImageReadersByFormatName", String::class.java)
            .invoke(null, "gif") as Iterator<*>
        val reader = readers.next()!!
        val readerType = Class.forName("javax.imageio.ImageReader")
        readerType.getMethod("setInput", Any::class.java).invoke(reader, stream)
        val read = readerType.getMethod("read", Int::class.javaPrimitiveType)
        val count = readerType.getMethod("getNumImages", Boolean::class.javaPrimitiveType).invoke(reader, true)
        assertEquals(2, count)
        fun pixels(frame: Int): IntArray {
            val image = read.invoke(reader, frame)!!
            val getRgb = Class.forName("java.awt.image.BufferedImage")
                .getMethod("getRGB", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
            return IntArray(width * height) { getRgb.invoke(image, it % width, it / width) as Int }
        }
        assertArrayEquals(white, pixels(1))
        val decoded = pixels(0)
        for (i in noise.indices) {
            // One palette step is at most 51; dithering may move a channel by one step.
            val redError = kotlin.math.abs((noise[i] shr 16 and 255) - (decoded[i] shr 16 and 255))
            org.junit.Assert.assertTrue("pixel $i differs by $redError", redError <= 51)
        }
    }

    @Test
    fun updatesComeOnlyFromThisRepositoryWithAChecksum() {
        val sha = "a".repeat(64)
        val base = "https://github.com/udhwv2073-cmd/Alking-Screen/releases/download/"
        assertEquals(true, UpdateInstaller.isTrustedRequest("${base}v1.2.0/app.apk", sha))
        assertEquals(false, UpdateInstaller.isTrustedRequest("${base}../../../../other/repo/app.apk", sha))
        assertEquals(false, UpdateInstaller.isTrustedRequest("https://example.com/app.apk", sha))
        assertEquals(false, UpdateInstaller.isTrustedRequest("${base}v1.2.0/app.apk", ""))
    }

    @Test
    fun speechResamplerKeepsLengthAndLevel() {
        val output = ArrayList<Float>()
        val resampler = SpeechResampler(44_100, 16_000) { output.add(it) }
        resampler.addSilence(500_000L)
        repeat(44_100) { resampler.add(0.5f) }
        assertEquals(8_000 + 16_000, output.size)
        assertEquals(0f, output[7_999], 0f)
        assertEquals(0.5f, output[8_000], 0.0001f)
        assertEquals(0.5f, output.last(), 0.0001f)

        val upsampled = ArrayList<Float>()
        SpeechResampler(8_000, 16_000) { upsampled.add(it) }.apply { repeat(100) { add(0.25f) } }
        assertEquals(200, upsampled.size)
        org.junit.Assert.assertTrue(upsampled.all { it == 0.25f })
    }

    @Test
    fun galleryFileNamesNeverContainPathCharacters() {
        assertEquals("_a_b", RecordingGallery.safeFileName("../a:b", "id"))
        assertEquals("درس 1", RecordingGallery.safeFileName(" درس 1 ", "id"))
        assertEquals("id", RecordingGallery.safeFileName("...", "id"))
    }

    @Test
    fun gainIsClampedAndLeavesTheOriginalLevelAlone() {
        val samples = shortArrayOf(100, -100, 30000, -30000)
        applyGain(samples, 1f)
        assertArrayEquals(shortArrayOf(100, -100, 30000, -30000), samples)
        applyGain(samples, 2f)
        assertArrayEquals(shortArrayOf(200, -200, 32767, -32768), samples)
        applyGain(samples, 0f)
        assertArrayEquals(shortArrayOf(0, 0, 0, 0), samples)
    }

    @Test
    fun frameShapeFollowsTheChosenOrientation() {
        assertEquals(Pair(1080, 2400), orientedSize(1080, 2400, "auto"))
        assertEquals(Pair(2400, 1080), orientedSize(1080, 2400, "landscape"))
        assertEquals(Pair(2400, 1080), orientedSize(2400, 1080, "landscape"))
        assertEquals(Pair(1080, 2400), orientedSize(2400, 1080, "portrait"))
    }

    @Test
    fun removingAPartKeepsBothSidesAndDropsSlivers() {
        assertEquals(listOf(0L..2_000L, 5_000L..9_000L), RecordingEditor.keptParts(9_000L, 2_000L..5_000L))
        assertEquals(listOf(5_000L..9_000L), RecordingEditor.keptParts(9_000L, 0L..5_000L))
        assertEquals(listOf(0L..2_000L), RecordingEditor.keptParts(9_000L, 2_000L..8_950L))
        assertEquals(emptyList<LongRange>(), RecordingEditor.keptParts(9_000L, 0L..9_000L))
    }
}

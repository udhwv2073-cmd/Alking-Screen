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
    fun galleryFileNamesNeverContainPathCharacters() {
        assertEquals("_a_b", RecordingGallery.safeFileName("../a:b", "id"))
        assertEquals("درس 1", RecordingGallery.safeFileName(" درس 1 ", "id"))
        assertEquals("id", RecordingGallery.safeFileName("...", "id"))
    }
}

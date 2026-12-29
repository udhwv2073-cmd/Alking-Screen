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
    fun galleryFileNamesNeverContainPathCharacters() {
        assertEquals("_a_b", RecordingGallery.safeFileName("../a:b", "id"))
        assertEquals("درس 1", RecordingGallery.safeFileName(" درس 1 ", "id"))
        assertEquals("id", RecordingGallery.safeFileName("...", "id"))
    }
}

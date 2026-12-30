package com.alking.cameraai.recorder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FloatingPanelTest {
    @Test
    fun everyRecorderStateOffersOnlyItsOwnControls() {
        fun controls(state: String) = PanelState.of(state).let {
            listOf(it.canStart, it.canPause, it.canResume, it.canStop)
        }
        assertEquals(listOf(true, false, false, false), controls("idle"))
        assertEquals(listOf(false, true, false, true), controls("recording"))
        assertEquals(listOf(false, false, true, true), controls("paused"))
        assertEquals(listOf(false, false, false, false), controls("stopping"))
    }

    @Test
    fun nothingIsDrawnWhileFramesAreCaptured() {
        assertTrue(PanelState.RECORDING.hidesPanel(sdk = 30))
        assertFalse(PanelState.PAUSED.hidesPanel(sdk = 30))
        assertFalse(PanelState.IDLE.hidesPanel(sdk = 30))
        assertFalse(PanelState.RECORDING.hidesPanel(sdk = 23))
    }

    @Test
    fun clockRunsBetweenRecorderUpdatesAndFreezesWhilePaused() {
        val clock = PanelClock()
        clock.update(PanelState.RECORDING, 5_000L, 100L)
        assertEquals(5_900L, clock.elapsedAt(1_000L))
        clock.update(PanelState.PAUSED, 6_000L, 1_100L)
        assertEquals(6_000L, clock.elapsedAt(60_000L))
        clock.update(PanelState.IDLE, 0L, 61_000L)
        assertEquals(0L, clock.elapsedAt(99_000L))
    }

    @Test
    fun timerUsesWesternDigitsAndShowsHoursOnlyWhenNeeded() {
        val previous = java.util.Locale.getDefault()
        java.util.Locale.setDefault(java.util.Locale.forLanguageTag("ar-EG"))
        try {
            assertEquals("00:00", PanelClock.format(-5L))
            assertEquals("59:59", PanelClock.format(3_599_999L))
            assertEquals("1:00:00", PanelClock.format(3_600_000L))
        } finally {
            java.util.Locale.setDefault(previous)
        }
    }

    @Test
    fun consentIsAskedForAudioOnlyWhenTheRecordingNeedsIt() {
        assertTrue(QuickRecordActivity.needsAudioPermission(microphone = true, internalAudio = false, sdk = 26))
        assertTrue(QuickRecordActivity.needsAudioPermission(microphone = false, internalAudio = true, sdk = 29))
        assertFalse(QuickRecordActivity.needsAudioPermission(microphone = false, internalAudio = true, sdk = 28))
        assertFalse(QuickRecordActivity.needsAudioPermission(microphone = false, internalAudio = false, sdk = 35))
    }
}

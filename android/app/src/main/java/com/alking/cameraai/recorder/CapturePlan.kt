package com.alking.cameraai.recorder

import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat

internal data class CaptureSize(val width: Int, val height: Int, val fps: Int)

/** What the phone's H.264 encoder says it can do. */
internal class EncoderLimits(private val video: MediaCodecInfo.VideoCapabilities?) {

    /** Some encoders only take sizes that are multiples of 16. */
    val alignment: Int = maxOf(2, video?.widthAlignment ?: 2, video?.heightAlignment ?: 2)

    /**
     * Phones often advertise far more than they manage, so the rates measured by the manufacturer
     * count too. True when unknown, so an encoder that reports nothing is still tried.
     */
    fun supports(size: CaptureSize): Boolean = try {
        video == null || (video.areSizeAndRateSupported(size.width, size.height, size.fps.toDouble()) &&
            isFastEnough(size.fps, video.getAchievableFrameRatesFor(size.width, size.height)?.upper))
    } catch (_: Exception) {
        true
    }

    companion object {
        fun read(): EncoderLimits = EncoderLimits(
            try {
                MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos
                    .firstOrNull { info ->
                        info.isEncoder && info.supportedTypes.any { it.equals(MediaFormat.MIMETYPE_VIDEO_AVC, true) }
                    }
                    ?.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC)
                    ?.videoCapabilities
            } catch (_: Exception) {
                null
            }
        )
    }
}

/** The measured rate is an estimate, so a little above it is still accepted. */
internal fun isFastEnough(fps: Int, measuredFps: Double?): Boolean =
    measuredFps == null || fps <= measuredFps * 1.1

private val LOWER_EDGES = listOf(1920, 1280, 960)

/**
 * The chosen size first, then ever lighter ones to fall back to. Sizes the encoder rejects are
 * left out, unless it rejects all of them: its answer is then not worth trusting.
 */
internal fun captureLadder(
    screenWidth: Int,
    screenHeight: Int,
    maxLongEdge: Int,
    fps: Int,
    alignment: Int,
    supports: (CaptureSize) -> Boolean
): List<CaptureSize> {
    val screenEdge = maxOf(screenWidth, screenHeight)
    val firstEdge = minOf(maxLongEdge, screenEdge)
    fun size(longEdge: Int, rate: Int): CaptureSize {
        fun scaled(side: Int) =
            ((side.toLong() * longEdge / screenEdge).toInt() / alignment * alignment).coerceAtLeast(alignment)
        return CaptureSize(scaled(screenWidth), scaled(screenHeight), rate)
    }
    val calmFps = minOf(fps, 30)
    val all = (listOf(size(firstEdge, fps), size(firstEdge, calmFps)) +
        LOWER_EDGES.filter { it < firstEdge }.map { size(it, calmFps) }).distinct()
    return all.filter(supports).ifEmpty { all }
}

/**
 * Decides when a running recording should get lighter. Frames normally leave the encoder within
 * a few frame times; when they stay much longer for several seconds, the phone cannot keep up.
 * Single thread only.
 */
internal class LoadGuard {
    private var windowStartUs = -1L
    private var totalDelayUs = 0L
    private var frames = 0
    private var slowWindows = 0

    /** True when the recording should be made lighter now. */
    fun onFrame(delayUs: Long, nowUs: Long, writerIsBehind: Boolean): Boolean {
        if (windowStartUs < 0L) windowStartUs = nowUs
        totalDelayUs += maxOf(0L, delayUs)
        frames += 1
        if (nowUs - windowStartUs < WINDOW_US) return false
        val slow = writerIsBehind || totalDelayUs / frames > SLOW_DELAY_US
        slowWindows = if (slow) slowWindows + 1 else 0
        windowStartUs = nowUs
        totalDelayUs = 0L
        frames = 0
        if (slowWindows < SLOW_WINDOWS) return false
        slowWindows = 0
        return true
    }

    private companion object {
        const val WINDOW_US = 2_000_000L
        const val SLOW_DELAY_US = 250_000L
        const val SLOW_WINDOWS = 3
    }
}

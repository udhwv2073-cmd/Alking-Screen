package com.alking.cameraai.recorder

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import android.view.Surface
import androidx.annotation.RequiresApi
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

/**
 * Screen encoder used when device audio is requested. MediaRecorder cannot read
 * AudioPlaybackCapture, so this runs H.264 + AAC codecs into one MediaMuxer and
 * optionally mixes the microphone into the captured playback.
 *
 * Every timestamp uses System.nanoTime(), the clock VirtualDisplay stamps its frames with.
 */
@RequiresApi(Build.VERSION_CODES.Q)
internal class InternalAudioRecorder(private val onError: () -> Unit) {

    private companion object {
        const val SAMPLE_RATE = 44_100
        const val CHUNK_FRAMES = 1024
        const val CHUNK_US = CHUNK_FRAMES * 1_000_000L / SAMPLE_RATE
        const val AUDIO_BIT_RATE = 160_000
        const val RESYNC_THRESHOLD_US = 150_000L
        const val POLL_US = 10_000L
        const val JOIN_MS = 1_500L
    }

    lateinit var surface: Surface
        private set
    val hasMicrophone: Boolean
        get() = mic != null

    private var video: MediaCodec? = null
    private var audio: MediaCodec? = null
    private var muxer: MediaMuxer? = null
    private var playback: AudioRecord? = null
    private var mic: AudioRecord? = null
    private var videoThread: Thread? = null
    private var audioThread: Thread? = null

    @Volatile
    private var running = false
    @Volatile
    private var paused = false
    @Volatile
    private var drainDeadlineMs = Long.MAX_VALUE

    private val clockLock = Any()
    private var pausedAtUs = 0L
    private var lastResumeUs = 0L
    private var offsetBeforeResumeUs = 0L
    private var offsetUs = 0L

    private val muxerLock = Any()
    private var muxerStarted = false
    private var videoTrack = -1
    private var audioTrack = -1
    private var baseUs = -1L
    private var lastVideoUs = -1L
    private var lastAudioUs = -1L

    private fun nowUs() = System.nanoTime() / 1000L

    /** Throws if this device cannot provide the encoders or playback capture. */
    @SuppressLint("MissingPermission") // The service checks RECORD_AUDIO before choosing this recorder.
    fun prepare(
        file: File,
        width: Int,
        height: Int,
        fps: Int,
        bitrate: Int,
        projection: MediaProjection,
        withMicrophone: Boolean
    ) {
        val videoFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
            setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, fps.toFloat())
            // A static screen produces no frames; repeat the last one so the video keeps its length.
            setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000L)
        }
        video = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC).also {
            it.configure(videoFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            surface = it.createInputSurface()
        }
        audio = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC).also {
            it.configure(audioFormat(), null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        }

        val captureConfig = AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
            .build()
        playback = AudioRecord.Builder()
            .setAudioPlaybackCaptureConfig(captureConfig)
            .setAudioFormat(pcmFormat(AudioFormat.CHANNEL_IN_STEREO))
            .setBufferSizeInBytes(bufferBytes(AudioFormat.CHANNEL_IN_STEREO))
            .build()
        check(playback?.state == AudioRecord.STATE_INITIALIZED)

        if (withMicrophone) {
            mic = try {
                AudioRecord.Builder()
                    .setAudioSource(MediaRecorder.AudioSource.MIC)
                    .setAudioFormat(pcmFormat(AudioFormat.CHANNEL_IN_MONO))
                    .setBufferSizeInBytes(bufferBytes(AudioFormat.CHANNEL_IN_MONO))
                    .build()
            } catch (_: Exception) {
                null
            }
        }
        muxer = MediaMuxer(file.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    }

    fun start() {
        video!!.start()
        audio!!.start()
        playback!!.startRecording()
        check(playback!!.recordingState == AudioRecord.RECORDSTATE_RECORDING)
        mic?.let { source ->
            try {
                source.startRecording()
            } catch (_: Exception) {
            }
            if (source.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
                source.release()
                mic = null
            }
        }
        running = true
        videoThread = startWorker("AlkingVideoEncoder") { drainVideo() }
        audioThread = startWorker("AlkingAudioEncoder") { encodeAudio() }
    }

    fun pause() {
        synchronized(clockLock) {
            if (paused) return
            pausedAtUs = nowUs()
            paused = true
        }
        video?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_SUSPEND, 1) })
    }

    fun resume() {
        synchronized(clockLock) {
            if (!paused) return
            lastResumeUs = nowUs()
            offsetBeforeResumeUs = offsetUs
            offsetUs += lastResumeUs - pausedAtUs
            paused = false
        }
        video?.setParameters(Bundle().apply {
            putInt(MediaCodec.PARAMETER_KEY_SUSPEND, 0)
            putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0)
        })
    }

    /** Finalizes the MP4. Throws when nothing playable was written. */
    fun stop() {
        running = false
        try {
            playback?.stop()
        } catch (_: Exception) {
        }
        try {
            mic?.stop()
        } catch (_: Exception) {
        }
        audioThread?.join(JOIN_MS)
        drainDeadlineMs = SystemClock.elapsedRealtime() + JOIN_MS
        try {
            video?.signalEndOfInputStream()
        } catch (_: Exception) {
        }
        videoThread?.join(JOIN_MS + 500L)
        try {
            synchronized(muxerLock) {
                check(muxerStarted && baseUs >= 0L) { "no frames were captured" }
                muxerStarted = false
                muxer?.stop()
            }
        } finally {
            release()
        }
    }

    fun release() {
        running = false
        drainDeadlineMs = 0L
        val closers = listOf<() -> Unit>(
            { playback?.release() },
            { mic?.release() },
            { audio?.release() },
            { video?.release() },
            { if (::surface.isInitialized) surface.release() },
            { muxer?.release() }
        )
        for (close in closers) {
            try {
                close()
            } catch (_: Exception) {
            }
        }
        playback = null
        audio = null
        video = null
        muxer = null
    }

    private fun startWorker(name: String, body: () -> Unit) = Thread({
        try {
            body()
        } catch (_: Exception) {
            if (running) onError()
        }
    }, name).apply { start() }

    private fun audioFormat() =
        MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, SAMPLE_RATE, 2).apply {
            setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
            setInteger(MediaFormat.KEY_BIT_RATE, AUDIO_BIT_RATE)
            setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, CHUNK_FRAMES * 4)
        }

    private fun pcmFormat(channelMask: Int) = AudioFormat.Builder()
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(SAMPLE_RATE)
        .setChannelMask(channelMask)
        .build()

    private fun bufferBytes(channelMask: Int) = maxOf(
        AudioRecord.getMinBufferSize(SAMPLE_RATE, channelMask, AudioFormat.ENCODING_PCM_16BIT) * 2,
        CHUNK_FRAMES * 16
    )

    /** Removes paused time, so output timestamps are continuous. */
    private fun toOutputUs(captureUs: Long): Long = synchronized(clockLock) {
        captureUs - if (captureUs < lastResumeUs) offsetBeforeResumeUs else offsetUs
    }

    private fun drainVideo() {
        val codec = video ?: return
        val info = MediaCodec.BufferInfo()
        while (SystemClock.elapsedRealtime() < drainDeadlineMs) {
            val index = codec.dequeueOutputBuffer(info, POLL_US)
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                startMuxer(codec.outputFormat)
            } else if (index >= 0) {
                val buffer = codec.getOutputBuffer(index)
                if (buffer != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                    writeVideo(buffer, info)
                }
                codec.releaseOutputBuffer(index, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
            }
        }
    }

    private fun startMuxer(videoFormat: MediaFormat) = synchronized(muxerLock) {
        val target = muxer ?: return@synchronized
        videoTrack = target.addTrack(videoFormat)
        // The AAC-LC 44.1 kHz stereo header is constant, so video never waits for the audio encoder.
        audioTrack = target.addTrack(audioFormat().apply {
            setByteBuffer("csd-0", ByteBuffer.wrap(byteArrayOf(0x12, 0x10)))
        })
        target.start()
        muxerStarted = true
    }

    private fun writeVideo(buffer: ByteBuffer, info: MediaCodec.BufferInfo) = synchronized(muxerLock) {
        if (!muxerStarted) return@synchronized
        val timeUs = toOutputUs(info.presentationTimeUs)
        if (baseUs < 0L) baseUs = timeUs
        lastVideoUs = maxOf(timeUs - baseUs, lastVideoUs + 1L)
        info.presentationTimeUs = lastVideoUs
        muxer?.writeSampleData(videoTrack, buffer, info)
    }

    private fun writeAudio(buffer: ByteBuffer, info: MediaCodec.BufferInfo) = synchronized(muxerLock) {
        if (!muxerStarted || baseUs < 0L || info.presentationTimeUs < baseUs) return@synchronized
        lastAudioUs = maxOf(info.presentationTimeUs - baseUs, lastAudioUs + 1L)
        info.presentationTimeUs = lastAudioUs
        muxer?.writeSampleData(audioTrack, buffer, info)
    }

    private fun encodeAudio() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val codec = audio ?: return
        val source = playback ?: return
        val microphone = mic
        val pcm = ShortArray(CHUNK_FRAMES * 2)
        val micPcm = ShortArray(CHUNK_FRAMES)
        val info = MediaCodec.BufferInfo()
        var nextUs = -1L
        while (running) {
            if (!readFully(source, pcm)) return
            if (microphone != null) {
                if (!readFully(microphone, micPcm)) return
                mixMonoIntoStereo(pcm, micPcm)
            }
            if (!paused) {
                // Count samples for smooth audio, and re-align to the clock if the device dropped some.
                val clockUs = toOutputUs(nowUs() - CHUNK_US)
                if (nextUs < 0L || abs(clockUs - nextUs) > RESYNC_THRESHOLD_US) nextUs = maxOf(clockUs, nextUs)
                val index = codec.dequeueInputBuffer(POLL_US)
                if (index >= 0) {
                    val input = codec.getInputBuffer(index) ?: return
                    input.clear()
                    input.order(ByteOrder.nativeOrder()).asShortBuffer().put(pcm)
                    codec.queueInputBuffer(index, 0, pcm.size * 2, nextUs, 0)
                }
                nextUs += CHUNK_US
            }
            while (true) {
                val index = codec.dequeueOutputBuffer(info, 0L)
                if (index == MediaCodec.INFO_TRY_AGAIN_LATER) break
                if (index < 0) continue
                val output = codec.getOutputBuffer(index)
                if (output != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                    writeAudio(output, info)
                }
                codec.releaseOutputBuffer(index, false)
            }
        }
    }

    /** False when stopping; throws if the audio source died mid-recording. */
    private fun readFully(source: AudioRecord, target: ShortArray): Boolean {
        var offset = 0
        while (offset < target.size) {
            val read = source.read(target, offset, target.size - offset)
            if (!running) return false
            check(read > 0) { "AudioRecord read failed: $read" }
            offset += read
        }
        return true
    }
}

/** Adds one mono microphone frame to both channels of each stereo frame, clamped to 16 bits. */
internal fun mixMonoIntoStereo(stereo: ShortArray, mono: ShortArray) {
    for (i in stereo.indices) {
        val mixed = stereo[i] + mono[i / 2]
        stereo[i] = mixed.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
    }
}

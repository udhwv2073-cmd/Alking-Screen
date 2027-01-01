package com.alking.cameraai.recorder

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.AudioRecordingConfiguration
import android.media.AudioManager
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaRecorder
import android.media.audiofx.NoiseSuppressor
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

/** What to record besides the screen. Gains are factors: 1 keeps the original level. */
internal class CaptureAudio(
    val device: Boolean,
    val microphone: Boolean,
    val deviceGain: Float,
    val microphoneGain: Float,
    val reduceNoise: Boolean
)

/**
 * Screen encoder: H.264 plus optional AAC with device audio, the microphone, or both mixed.
 * Unlike MediaRecorder it can read AudioPlaybackCapture, and it writes through
 * CrashSafeMp4Writer, so a recording survives the app being killed. [switchTo] continues in a
 * second file with another frame shape, because one H.264 track has one size.
 *
 * Every timestamp uses System.nanoTime(), the clock VirtualDisplay stamps its frames with.
 */
@RequiresApi(Build.VERSION_CODES.Q)
internal class ScreenCaptureEncoder(
    private var file: File,
    private var journal: File,
    private val sources: CaptureAudio,
    private val events: Events
) {

    /** Called on worker threads. */
    interface Events {
        fun onError()

        /** The phone could not keep up, so the bitrate was reduced. */
        fun onQualityLowered()

        /** Another app took the microphone, or gave it back. */
        fun onMicrophoneSilenced(silenced: Boolean)
    }

    private companion object {
        const val SAMPLE_RATE = 44_100
        const val CHUNK_FRAMES = 1024
        const val CHUNK_US = CHUNK_FRAMES * 1_000_000L / SAMPLE_RATE
        const val AUDIO_BIT_RATE = 160_000
        const val RESYNC_THRESHOLD_US = 150_000L
        const val POLL_US = 10_000L
        const val JOIN_MS = 1_500L
        const val MAX_QUEUE_BYTES = 16L * 1024L * 1024L
        const val LOWER_BIT_RATE_FACTOR = 0.7
        const val MAX_LOWER_STEPS = 3
    }

    /** One video codec with the thread that empties it. */
    private class VideoRun(val codec: MediaCodec, val surface: Surface) {
        var thread: Thread? = null
        @Volatile
        var drainDeadlineMs = Long.MAX_VALUE
        @Volatile
        var finishing = false
    }

    val surface: Surface
        get() = run!!.surface

    /** Whether the last failed start was caused by the sound and not by the video size. */
    var soundFailed = false
        private set
    val hasMicrophone: Boolean
        get() = mic != null

    @Volatile
    private var run: VideoRun? = null
    private var audio: MediaCodec? = null
    private var playback: AudioRecord? = null
    private var mic: AudioRecord? = null
    private var noiseSuppressor: NoiseSuppressor? = null
    private var audioThread: Thread? = null

    @Volatile
    private var running = false
    @Volatile
    private var paused = false
    private var fps = 30
    private var bitrate = 0
    private var lowerSteps = 0
    private val bitrateLock = Any()
    private var recordingCallback: AudioManager.AudioRecordingCallback? = null

    private val clockLock = Any()
    private var pausedAtUs = 0L
    private var lastResumeUs = 0L
    private var offsetBeforeResumeUs = 0L
    private var offsetUs = 0L

    private val writerLock = Any()
    @Volatile
    private var writer: QueuedMp4Writer? = null
    private var baseUs = -1L
    private var lastVideoUs = -1L
    private var lastAudioUs = -1L

    private fun nowUs() = System.nanoTime() / 1000L

    /** Throws if this device cannot provide the encoders or the requested sound. */
    @SuppressLint("MissingPermission") // The service checks RECORD_AUDIO before asking for sound.
    fun prepare(width: Int, height: Int, fps: Int, bitrate: Int, projection: MediaProjection) {
        this.fps = fps
        this.bitrate = bitrate
        run = createVideo(width, height)
        if (!sources.device && !sources.microphone) return
        soundFailed = true
        audio = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC).also {
            it.configure(audioFormat(), null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        }
        if (sources.device) {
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
        }
        if (sources.microphone) {
            mic = try {
                AudioRecord.Builder()
                    .setAudioSource(MediaRecorder.AudioSource.MIC)
                    .setAudioFormat(pcmFormat(AudioFormat.CHANNEL_IN_MONO))
                    .setBufferSizeInBytes(bufferBytes(AudioFormat.CHANNEL_IN_MONO))
                    .build()
            } catch (_: Exception) {
                null
            }
            if (sources.reduceNoise && NoiseSuppressor.isAvailable()) {
                noiseSuppressor = mic?.let { NoiseSuppressor.create(it.audioSessionId) }?.apply { enabled = true }
            }
        }
        soundFailed = false
    }

    private fun createVideo(width: Int, height: Int): VideoRun {
        val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
            setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, fps.toFloat())
            // A static screen produces no frames; repeat the last one so the video keeps its length.
            setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000L)
        }
        val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        try {
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            return VideoRun(codec, codec.createInputSurface())
        } catch (ex: Exception) {
            codec.release()
            throw ex
        }
    }

    fun start() {
        run!!.codec.start()
        soundFailed = audio != null
        playback?.let {
            it.startRecording()
            check(it.recordingState == AudioRecord.RECORDSTATE_RECORDING)
        }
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
        // Device audio alone is still useful; a silent file when only the microphone was wanted is not.
        check(audio == null || playback != null || mic != null) { "No sound source could be opened" }
        audio?.start()
        soundFailed = false
        running = true
        startDraining(run!!)
        if (audio != null) audioThread = startWorker("AlkingAudioEncoder") { encodeAudio() }
        mic?.let(::watchMicrophone)
    }

    /** Android silences this app, without an error, while a game's voice chat owns the microphone. */
    private fun watchMicrophone(source: AudioRecord) {
        var silenced = false
        fun report(now: Boolean) {
            if (now == silenced) return
            silenced = now
            events.onMicrophoneSilenced(now)
        }
        val callback = object : AudioManager.AudioRecordingCallback() {
            override fun onRecordingConfigChanged(configs: List<AudioRecordingConfiguration>) {
                configs.firstOrNull { it.clientAudioSessionId == source.audioSessionId }
                    ?.let { report(it.isClientSilenced) }
            }
        }
        try {
            source.registerAudioRecordingCallback({ it.run() }, callback)
            recordingCallback = callback
            source.activeRecordingConfiguration?.let { report(it.isClientSilenced) }
        } catch (_: Exception) {
            // Only the hint is missing then; the recording itself is fine.
        }
    }

    /**
     * Ends the current file and continues in the next one with another frame size; the sound runs
     * on. `attach` points the screen at the new surface. False when nothing was changed.
     * Blocks for a moment, so call it off the main thread, and never together with [stop].
     */
    fun switchTo(nextFile: File, nextJournal: File, width: Int, height: Int, attach: (Surface) -> Unit): Boolean {
        val old = run ?: return false
        val next = try {
            createVideo(width, height)
        } catch (_: Exception) {
            return false
        }
        try {
            next.codec.start()
            attach(next.surface)
        } catch (_: Exception) {
            next.codec.release()
            next.surface.release()
            return false
        }
        finishVideo(old)
        val done = synchronized(writerLock) {
            file = nextFile
            journal = nextJournal
            baseUs = -1L
            lastVideoUs = -1L
            lastAudioUs = -1L
            writer.also { writer = null }
        }
        run = next
        startDraining(next)
        try {
            done?.close()
        } catch (_: Exception) {
            // Its journal is left behind, so the library repairs that part later.
        }
        old.codec.release()
        old.surface.release()
        return true
    }

    /** Makes the recording lighter while it runs. Any thread. */
    fun lowerQuality() {
        val lowered = synchronized(bitrateLock) {
            if (lowerSteps >= MAX_LOWER_STEPS) return
            lowerSteps += 1
            bitrate = (bitrate * LOWER_BIT_RATE_FACTOR).toInt()
            bitrate
        }
        try {
            run?.codec?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, lowered) })
        } catch (_: Exception) {
            return
        }
        events.onQualityLowered()
    }

    private fun startDraining(target: VideoRun) {
        target.thread = startWorker("AlkingVideoEncoder", { target.finishing }) { drainVideo(target) }
    }

    private fun finishVideo(target: VideoRun) {
        target.finishing = true
        target.drainDeadlineMs = SystemClock.elapsedRealtime() + JOIN_MS
        try {
            target.codec.signalEndOfInputStream()
        } catch (_: Exception) {
        }
        target.thread?.join(JOIN_MS + 500L)
    }

    /** Protects what was captured so far against a power loss. Call off the encoder threads. */
    fun sync() {
        val target = synchronized(writerLock) { writer }
        target?.sync()
    }

    fun pause() {
        synchronized(clockLock) {
            if (paused) return
            pausedAtUs = nowUs()
            paused = true
        }
        run?.codec?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_SUSPEND, 1) })
    }

    fun resume() {
        synchronized(clockLock) {
            if (!paused) return
            lastResumeUs = nowUs()
            offsetBeforeResumeUs = offsetUs
            offsetUs += lastResumeUs - pausedAtUs
            paused = false
        }
        run?.codec?.setParameters(Bundle().apply {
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
        run?.let(::finishVideo)
        try {
            val target = synchronized(writerLock) { writer.also { writer = null } }
            check(target != null) { "no frames were captured" }
            target.close()
        } finally {
            release()
        }
    }

    fun release() {
        running = false
        run?.drainDeadlineMs = 0L
        val closers = listOf<() -> Unit>(
            { recordingCallback?.let { mic?.unregisterAudioRecordingCallback(it) } },
            { playback?.release() },
            { mic?.release() },
            { audio?.release() },
            { run?.codec?.release() },
            { noiseSuppressor?.release() },
            { run?.surface?.release() }
        )
        for (close in closers) {
            try {
                close()
            } catch (_: Exception) {
            }
        }
        playback = null
        audio = null
        recordingCallback = null
        run = null
    }

    private fun startWorker(name: String, finishing: () -> Boolean = { false }, body: () -> Unit) = Thread({
        try {
            body()
        } catch (_: Exception) {
            if (running && !finishing()) events.onError()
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

    private fun drainVideo(target: VideoRun) {
        // A game keeps every core busy; without this the encoder's output waits behind it.
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_DISPLAY)
        val codec = target.codec
        val info = MediaCodec.BufferInfo()
        val load = LoadGuard()
        while (SystemClock.elapsedRealtime() < target.drainDeadlineMs) {
            val index = codec.dequeueOutputBuffer(info, POLL_US)
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                openWriter(codec.outputFormat)
            } else if (index >= 0) {
                val buffer = codec.getOutputBuffer(index)
                if (buffer != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                    val nowUs = nowUs()
                    if (load.onFrame(nowUs - info.presentationTimeUs, nowUs, writer?.isBehind == true)) lowerQuality()
                    writeVideo(buffer, info)
                }
                codec.releaseOutputBuffer(index, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
            }
        }
    }

    private fun openWriter(format: MediaFormat) = synchronized(writerLock) {
        // The encoder may announce its format again; the file keeps the first one.
        if (writer != null) return@synchronized
        val target = CrashSafeMp4Writer(
            file,
            journal,
            Mp4Video(
                format.getInteger(MediaFormat.KEY_WIDTH),
                format.getInteger(MediaFormat.KEY_HEIGHT),
                CrashSafeMp4Writer.withoutStartCode(format.requireBytes("csd-0")),
                CrashSafeMp4Writer.withoutStartCode(format.requireBytes("csd-1")),
                colorOf(format)
            ),
            // The AAC-LC 44.1 kHz stereo header is constant, so video never waits for the audio encoder.
            if (audio == null) null else Mp4Audio(SAMPLE_RATE, 2, byteArrayOf(0x12, 0x10))
        )
        val maxBytes = minOf(MAX_QUEUE_BYTES, Runtime.getRuntime().maxMemory() / 8)
        writer = QueuedMp4Writer(target, maxBytes) { if (running) events.onError() }
    }

    private fun MediaFormat.requireBytes(key: String): ByteArray {
        val buffer = checkNotNull(getByteBuffer(key)) { "Encoder sent no $key" }.duplicate()
        return ByteArray(buffer.remaining()).also { buffer.get(it) }
    }

    /** Translates Android's colour description to the numbers MP4 uses; null when it is unknown. */
    private fun colorOf(format: MediaFormat): IntArray? {
        if (!format.containsKey(MediaFormat.KEY_COLOR_STANDARD)) return null
        val (primaries, matrix) = when (format.getInteger(MediaFormat.KEY_COLOR_STANDARD)) {
            MediaFormat.COLOR_STANDARD_BT709 -> Pair(1, 1)
            MediaFormat.COLOR_STANDARD_BT601_PAL -> Pair(5, 6)
            MediaFormat.COLOR_STANDARD_BT601_NTSC -> Pair(6, 6)
            else -> return null
        }
        val fullRange = format.containsKey(MediaFormat.KEY_COLOR_RANGE) &&
            format.getInteger(MediaFormat.KEY_COLOR_RANGE) == MediaFormat.COLOR_RANGE_FULL
        return intArrayOf(primaries, 1, matrix, if (fullRange) 1 else 0)
    }

    private fun writeVideo(buffer: ByteBuffer, info: MediaCodec.BufferInfo) = synchronized(writerLock) {
        val target = writer ?: return@synchronized
        val timeUs = toOutputUs(info.presentationTimeUs)
        if (baseUs < 0L) baseUs = timeUs
        lastVideoUs = maxOf(timeUs - baseUs, lastVideoUs + 1L)
        val keyFrame = info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME != 0
        buffer.position(info.offset)
        target.write(CrashSafeMp4Writer.VIDEO, buffer, info.size, lastVideoUs, keyFrame)
    }

    private fun writeAudio(buffer: ByteBuffer, info: MediaCodec.BufferInfo) = synchronized(writerLock) {
        val target = writer ?: return@synchronized
        if (baseUs < 0L || info.presentationTimeUs < baseUs) return@synchronized
        lastAudioUs = maxOf(info.presentationTimeUs - baseUs, lastAudioUs + 1L)
        buffer.position(info.offset)
        target.write(CrashSafeMp4Writer.AUDIO, buffer, info.size, lastAudioUs, true)
    }

    private fun encodeAudio() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val codec = audio ?: return
        val device = playback
        val microphone = mic
        val pcm = ShortArray(CHUNK_FRAMES * 2)
        val micPcm = ShortArray(CHUNK_FRAMES)
        val info = MediaCodec.BufferInfo()
        var nextUs = -1L
        while (running) {
            if (device != null) {
                if (!readFully(device, pcm)) return
                applyGain(pcm, sources.deviceGain)
            } else {
                pcm.fill(0)
            }
            if (microphone != null) {
                if (!readFully(microphone, micPcm)) return
                applyGain(micPcm, sources.microphoneGain)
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

/** Louder or quieter, clamped to 16 bits so a boost never wraps around into noise. */
internal fun applyGain(samples: ShortArray, gain: Float) {
    if (gain == 1f) return
    for (i in samples.indices) {
        samples[i] = (samples[i] * gain).toInt()
            .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
    }
}

/** Adds one mono microphone frame to both channels of each stereo frame, clamped to 16 bits. */
internal fun mixMonoIntoStereo(stereo: ShortArray, mono: ShortArray) {
    for (i in stereo.indices) {
        val mixed = stereo[i] + mono[i / 2]
        stereo[i] = mixed.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
    }
}

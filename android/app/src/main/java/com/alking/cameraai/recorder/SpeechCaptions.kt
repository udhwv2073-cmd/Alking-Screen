package com.alking.cameraai.recorder

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.File
import java.nio.ByteOrder
import org.json.JSONArray
import org.json.JSONObject

internal data class Caption(val startMs: Long, val endMs: Long, val text: String) {
    companion object {
        fun listToJson(captions: List<Caption>): JSONArray = JSONArray().apply {
            captions.forEach {
                put(JSONObject().put("startMs", it.startMs).put("endMs", it.endMs).put("text", it.text))
            }
        }

        /** Skips malformed or empty entries, because the text is edited in the WebView. */
        fun listFromJson(json: JSONArray): List<Caption> = (0 until json.length()).mapNotNull { index ->
            val item = json.optJSONObject(index) ?: return@mapNotNull null
            val caption = Caption(item.optLong("startMs", -1L), item.optLong("endMs", -1L), item.optString("text").trim())
            caption.takeIf { it.startMs >= 0L && it.endMs > it.startMs && it.text.isNotEmpty() }
        }
    }
}

/**
 * Speech to text that runs entirely on the phone: Silero VAD finds the spoken parts and
 * their times, and Whisper transcribes each part. Only the model download uses the network.
 */
internal object SpeechCaptions {
    private const val SAMPLE_RATE = 16_000
    private const val VAD_WINDOW = 512
    private const val MAX_CAPTION_SECONDS = 7f
    private const val WHISPER_URL =
        "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-base/resolve/bb53ee204431c90d314c1cc08d28d23e5b7927cc/"
    private const val VAD_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx"

    private class ModelFile(val name: String, val url: String, val sha256: String, val bytes: Long)

    private val MODEL_FILES = listOf(
        ModelFile("encoder.onnx", WHISPER_URL + "base-encoder.int8.onnx",
            "0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11", 29_120_534L),
        ModelFile("decoder.onnx", WHISPER_URL + "base-decoder.int8.onnx",
            "9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d", 130_672_026L),
        ModelFile("tokens.txt", WHISPER_URL + "base-tokens.txt", "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126", 816_730L),
        ModelFile("vad.onnx", VAD_URL, "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6", 643_854L)
    )

    val modelBytes: Long = MODEL_FILES.sumOf { it.bytes }

    // Not backed up, and not in the cache, so the system never removes 160 MB the user chose to download.
    private fun modelDirectory(context: Context) = File(context.noBackupFilesDir, "speech")

    fun isModelReady(context: Context): Boolean =
        MODEL_FILES.all { File(modelDirectory(context), it.name).length() == it.bytes }

    /** Blocking. Finished files are kept, so a failed download resumes with the next file. */
    fun downloadModel(context: Context, onProgress: (Int) -> Unit) {
        var finished = 0L
        for (file in MODEL_FILES) {
            val target = File(modelDirectory(context), file.name)
            if (target.length() != file.bytes) {
                VerifiedDownload.fetch(file.url, target, file.sha256, file.bytes) { received, _ ->
                    onProgress(((finished + received) * 100 / modelBytes).toInt())
                }
            }
            finished += file.bytes
        }
    }

    /** Blocking. [language] is a Whisper code such as `ar`, or empty to detect it. */
    fun transcribe(
        context: Context,
        video: File,
        language: String,
        isCancelled: () -> Boolean,
        onProgress: (Int) -> Unit
    ): List<Caption> {
        val directory = modelDirectory(context)
        fun path(name: String) = File(directory, name).absolutePath
        val captions = ArrayList<Caption>()
        val threads = Runtime.getRuntime().availableProcessors().coerceIn(1, 4)
        val vad = Vad(
            config = VadModelConfig(
                sileroVadModelConfig = SileroVadModelConfig(
                    model = path("vad.onnx"),
                    minSilenceDuration = 0.35f,
                    windowSize = VAD_WINDOW,
                    maxSpeechDuration = MAX_CAPTION_SECONDS
                ),
                sampleRate = SAMPLE_RATE
            )
        )
        try {
            val recognizer = OfflineRecognizer(
                config = OfflineRecognizerConfig(
                    modelConfig = OfflineModelConfig(
                        whisper = OfflineWhisperModelConfig(
                            encoder = path("encoder.onnx"),
                            decoder = path("decoder.onnx"),
                            language = language,
                            task = "transcribe"
                        ),
                        tokens = path("tokens.txt"),
                        modelType = "whisper",
                        numThreads = threads
                    )
                )
            )
            try {
                fun drain() {
                    while (!vad.empty() && !isCancelled()) {
                        val segment = vad.front()
                        vad.pop()
                        val stream = recognizer.createStream()
                        try {
                            stream.acceptWaveform(segment.samples, SAMPLE_RATE)
                            recognizer.decode(stream)
                            val text = recognizer.getResult(stream).text.trim()
                            val startMs = segment.start * 1000L / SAMPLE_RATE
                            val endMs = startMs + segment.samples.size * 1000L / SAMPLE_RATE
                            if (text.isNotEmpty()) captions.add(Caption(startMs, endMs, text))
                        } finally {
                            stream.release()
                        }
                    }
                }

                val window = FloatArray(VAD_WINDOW)
                var filled = 0
                decodeSpeechAudio(video, isCancelled, onProgress) { sample ->
                    window[filled++] = sample
                    if (filled == VAD_WINDOW) {
                        vad.acceptWaveform(window)
                        filled = 0
                        drain()
                    }
                }
                if (filled > 0) vad.acceptWaveform(window.copyOf(VAD_WINDOW).also { it.fill(0f, filled) })
                vad.flush()
                drain()
            } finally {
                recognizer.release()
            }
        } finally {
            vad.release()
        }
        check(!isCancelled()) { "Cancelled" }
        return captions
    }

    /** Streams the sound track as 16 kHz mono, so long recordings never sit in memory. */
    private fun decodeSpeechAudio(
        video: File,
        isCancelled: () -> Boolean,
        onProgress: (Int) -> Unit,
        onSample: (Float) -> Unit
    ) {
        val extractor = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            extractor.setDataSource(video.absolutePath)
            val track = (0 until extractor.trackCount).first {
                extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
            }
            val format = extractor.getTrackFormat(track)
            extractor.selectTrack(track)
            val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
            val decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
            codec = decoder
            decoder.configure(format, null, null, 0)
            decoder.start()

            var resampler: SpeechResampler? = null
            var channels = 1
            var inputDone = false
            val info = MediaCodec.BufferInfo()
            while (!isCancelled()) {
                if (!inputDone) {
                    val index = decoder.dequeueInputBuffer(10_000L)
                    if (index >= 0) {
                        val size = extractor.readSampleData(decoder.getInputBuffer(index)!!, 0)
                        if (size < 0) {
                            decoder.queueInputBuffer(index, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            decoder.queueInputBuffer(index, 0, size, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                    }
                }
                val index = decoder.dequeueOutputBuffer(info, 10_000L)
                if (index < 0) continue
                val output = decoder.getOutputFormat(index)
                val encoding = if (output.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                    output.getInteger(MediaFormat.KEY_PCM_ENCODING)
                } else {
                    AudioFormat.ENCODING_PCM_16BIT
                }
                check(encoding == AudioFormat.ENCODING_PCM_16BIT) { "Unsupported audio" }
                val active = resampler ?: SpeechResampler(output.getInteger(MediaFormat.KEY_SAMPLE_RATE), SAMPLE_RATE, onSample)
                    .also {
                        resampler = it
                        channels = output.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                        // The first sample may start after the video does; keep captions in sync with the picture.
                        it.addSilence(info.presentationTimeUs)
                    }
                if (info.size > 0) {
                    val pcm = decoder.getOutputBuffer(index)!!.apply {
                        position(info.offset)
                        limit(info.offset + info.size)
                    }.order(ByteOrder.nativeOrder()).asShortBuffer()
                    while (pcm.remaining() >= channels) {
                        var sum = 0
                        repeat(channels) { sum += pcm.get() }
                        active.add(sum / channels / 32768f)
                    }
                    if (durationUs > 0L) onProgress((info.presentationTimeUs * 100 / durationUs).toInt().coerceIn(0, 100))
                }
                decoder.releaseOutputBuffer(index, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
            }
        } finally {
            try {
                codec?.release()
            } finally {
                extractor.release()
            }
        }
    }
}

/** Down-samples by averaging the inputs that fall into each output sample, which also softens aliasing. */
internal class SpeechResampler(private val inputRate: Int, private val outputRate: Int, private val onSample: (Float) -> Unit) {
    private var sum = 0f
    private var count = 0
    private var phase = 0

    fun add(sample: Float) {
        sum += sample
        count += 1
        phase += outputRate
        while (phase >= inputRate) {
            phase -= inputRate
            onSample(if (count > 0) sum / count else sample)
            sum = 0f
            count = 0
        }
    }

    fun addSilence(durationUs: Long) {
        repeat((durationUs.coerceAtLeast(0L) * outputRate / 1_000_000L).toInt()) { onSample(0f) }
    }
}

package com.alking.cameraai.recorder

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

/** Lossless trim: copies encoded samples, so the cut starts at the key frame at or before `startUs`. */
internal object RecordingTrimmer {
    private const val MIN_BUFFER_BYTES = 4 * 1024 * 1024

    fun trim(source: File, target: File, startUs: Long, endUs: Long) {
        val extractor = MediaExtractor()
        var muxer: MediaMuxer? = null
        try {
            extractor.setDataSource(source.absolutePath)
            val output = MediaMuxer(target.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = output

            val trackMap = HashMap<Int, Int>()
            var videoTrack = -1
            var bufferBytes = MIN_BUFFER_BYTES
            for (index in 0 until extractor.trackCount) {
                val format = extractor.getTrackFormat(index)
                val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
                if (!mime.startsWith("video/") && !mime.startsWith("audio/")) continue
                if (mime.startsWith("video/")) {
                    videoTrack = index
                    if (format.containsKey(MediaFormat.KEY_ROTATION)) {
                        output.setOrientationHint(format.getInteger(MediaFormat.KEY_ROTATION))
                    }
                }
                if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
                    bufferBytes = maxOf(bufferBytes, format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE))
                }
                extractor.selectTrack(index)
                trackMap[index] = output.addTrack(format)
            }
            check(videoTrack >= 0) { "No video track" }

            extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            output.start()

            val buffer = ByteBuffer.allocateDirect(bufferBytes)
            val info = MediaCodec.BufferInfo()
            val finished = HashSet<Int>()
            var baseUs = -1L
            while (finished.size < trackMap.size) {
                val size = extractor.readSampleData(buffer, 0)
                if (size < 0) break
                val track = extractor.sampleTrackIndex
                val timeUs = extractor.sampleTime
                if (baseUs < 0L && track == videoTrack) baseUs = timeUs
                if (timeUs > endUs) {
                    finished.add(track)
                } else if (baseUs >= 0L && timeUs >= baseUs) {
                    val isSync = extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0
                    info.set(0, size, timeUs - baseUs, if (isSync) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
                    output.writeSampleData(trackMap.getValue(track), buffer, info)
                }
                extractor.advance()
            }
            output.stop()
        } finally {
            extractor.release()
            try {
                muxer?.release()
            } catch (_: Exception) {
            }
        }
    }
}

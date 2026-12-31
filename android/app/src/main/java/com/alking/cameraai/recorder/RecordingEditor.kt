package com.alking.cameraai.recorder

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.Crop
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File
import kotlin.math.min
import kotlin.math.roundToInt

/** A rectangle as fractions of the displayed frame, measured from its top left. */
internal data class FrameRegion(val left: Float, val top: Float, val width: Float, val height: Float)

/** Everything one edit may change. Parts that are not set stay as they are. */
internal class EditSpec(
    val shortSide: Int? = null,
    val bitrate: Int? = null,
    val hidden: FrameRegion? = null,
    val crop: FrameRegion? = null,
    val captions: List<Caption> = emptyList(),
    val marks: List<Mark> = emptyList(),
    /** The part to remove, in milliseconds. */
    val cut: LongRange? = null,
    val speed: Float = 1f,
    val voice: File? = null,
    /** How loud the original sound stays below the voice; 0 removes it. */
    val originalVolume: Float = 1f
)

/** A running export. Main thread only. */
@OptIn(UnstableApi::class)
internal class VideoExport(private val transformer: Transformer) {
    private val holder = ProgressHolder()

    fun percent(): Int? =
        if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) holder.progress else null

    fun cancel() = transformer.cancel()
}

/** Re-encodes recordings for every edit except the lossless trim. Sources are never modified. */
@OptIn(UnstableApi::class)
internal object RecordingEditor {
    private const val DEFAULT_BITRATE = 8_000_000

    private const val MIN_PART_MS = 100L
    private const val MAX_OUTPUT_FPS = 60f

    private class Probe(val width: Int, val height: Int, val bitrate: Int, val durationMs: Long)

    private fun probe(file: File): Probe {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(file.absolutePath)
            fun read(key: Int) = retriever.extractMetadata(key)?.toIntOrNull() ?: 0
            val width = read(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
            val height = read(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
            check(width > 0 && height > 0) { "Unreadable video" }
            val sideways = read(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION) % 180 != 0
            val bitrate = read(MediaMetadataRetriever.METADATA_KEY_BITRATE)
            val durationMs = read(MediaMetadataRetriever.METADATA_KEY_DURATION).toLong()
            return if (sideways) {
                Probe(height, width, bitrate, durationMs)
            } else {
                Probe(width, height, bitrate, durationMs)
            }
        } finally {
            retriever.release()
        }
    }

    /** Never upscales, and keeps both sides even because H.264 requires it. */
    internal fun outputSize(width: Int, height: Int, shortSide: Int?): Pair<Int, Int> {
        val scale = if (shortSide == null) 1f else min(1f, shortSide.toFloat() / min(width, height))
        fun even(value: Int) = ((value * scale / 2f).roundToInt() * 2).coerceAtLeast(2)
        return Pair(even(width), even(height))
    }

    /** The parts that stay when [cut] is removed. Slivers too short to encode are dropped. */
    internal fun keptParts(durationMs: Long, cut: LongRange): List<LongRange> =
        listOf(0L..cut.first, cut.last..durationMs).filter { it.last - it.first >= MIN_PART_MS }

    /** The same gain for mono and stereo sound. */
    private fun volume(gain: Float): AudioProcessor = ChannelMixingAudioProcessor().apply {
        putChannelMixingMatrix(ChannelMixingMatrix.create(1, 1).scaleBy(gain))
        putChannelMixingMatrix(ChannelMixingMatrix.create(2, 2).scaleBy(gain))
    }

    private fun clip(file: File, part: LongRange?): MediaItem {
        val builder = MediaItem.Builder().setUri(Uri.fromFile(file))
        if (part != null) {
            builder.setClippingConfiguration(
                MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(part.first).setEndPositionMs(part.last).build()
            )
        }
        return builder.build()
    }

    /** Call on the main thread; [onDone] also runs there. */
    fun start(
        context: Context,
        sources: List<File>,
        target: File,
        edit: EditSpec,
        onDone: (Exception?) -> Unit
    ): VideoExport {
        val probes = sources.map(::probe)
        val crop = edit.crop
        val (width, height) = outputSize(
            (probes[0].width * (crop?.width ?: 1f)).roundToInt(),
            (probes[0].height * (crop?.height ?: 1f)).roundToInt(),
            edit.shortSide
        )
        val videoEffects = ArrayList<Effect>()
        val audioEffects = ArrayList<AudioProcessor>()
        if (edit.speed != 1f) {
            val (sound, picture) = Effects.createExperimentalSpeedChangingEffect(object : SpeedProvider {
                override fun getSpeed(timeUs: Long) = edit.speed
                override fun getNextSpeedChangeTimeUs(timeUs: Long) = C.TIME_UNSET
            }).let { Pair(it.first, it.second) }
            audioEffects.add(sound)
            videoEffects.add(picture)
            // Four times faster also means four times the frames per second; few phones can encode that.
            if (edit.speed > 1f) videoEffects.add(FrameDropEffect.createDefaultFrameDropEffect(MAX_OUTPUT_FPS))
        }
        if (edit.voice != null && edit.originalVolume != 1f) audioEffects.add(volume(edit.originalVolume))
        edit.hidden?.let { videoEffects.add(MosaicEffect(it)) }
        // Crop counts from -1 to 1 and from the bottom, the UI from 0 to 1 and from the top.
        crop?.let {
            videoEffects.add(
                Crop(2 * it.left - 1, 2 * (it.left + it.width) - 1, 1 - 2 * (it.top + it.height), 1 - 2 * it.top)
            )
        }
        videoEffects.add(Presentation.createForWidthAndHeight(width, height, Presentation.LAYOUT_SCALE_TO_FIT))
        if (edit.captions.isNotEmpty()) videoEffects.add(OverlayEffect(listOf(CaptionOverlay(edit.captions, width, height))))
        if (edit.marks.isNotEmpty()) videoEffects.add(OverlayEffect(listOf(MarksOverlay(edit.marks, width, height))))

        val cut = edit.cut
        val clips = if (cut == null) {
            sources.map { clip(it, null) }
        } else {
            keptParts(probes[0].durationMs, cut).map { clip(sources[0], it) }
        }
        check(clips.isNotEmpty()) { "Nothing would be left" }
        val items = clips.map { item ->
            EditedMediaItem.Builder(item)
                .setRemoveAudio(edit.voice != null && edit.originalVolume == 0f)
                .setEffects(Effects(audioEffects, videoEffects))
                .build()
        }
        val sequences = arrayListOf(EditedMediaItemSequence(items))
        edit.voice?.let { voice ->
            // A commentary that is longer than the video must not make the video longer.
            val length = min(voiceDuration(voice), probes[0].durationMs)
            val item = EditedMediaItem.Builder(clip(voice, 0L..length)).setRemoveVideo(true).build()
            sequences.add(EditedMediaItemSequence(listOf(item)))
        }
        val composition = Composition.Builder(sequences)
            // Clips without sound are padded with silence, so mixed clips can be joined.
            .experimentalSetForceAudioTrack(sources.size > 1)
            .build()
        val encoder = VideoEncoderSettings.Builder()
            .setBitrate(edit.bitrate ?: probes.maxOf { it.bitrate }.takeIf { it > 0 } ?: DEFAULT_BITRATE)
            .build()
        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .setEncoderFactory(
                DefaultEncoderFactory.Builder(context).setRequestedVideoEncoderSettings(encoder).build()
            )
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) = onDone(null)

                override fun onError(
                    composition: Composition,
                    exportResult: ExportResult,
                    exportException: ExportException
                ) = onDone(exportException)
            })
            .build()
        transformer.start(composition, target.absolutePath)
        return VideoExport(transformer)
    }

    private fun voiceDuration(file: File): Long {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(file.absolutePath)
            val duration = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            check(duration > 0L) { "Empty commentary" }
            return duration
        } finally {
            retriever.release()
        }
    }
}

/** Replaces one area with large flat blocks. Each block is a single sample, so text cannot be recovered. */
@OptIn(UnstableApi::class)
private class MosaicEffect(private val region: FrameRegion) : GlEffect {
    override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram =
        MosaicShaderProgram(region, useHdr)
}

@OptIn(UnstableApi::class)
private class MosaicShaderProgram(region: FrameRegion, useHdr: Boolean) :
    BaseGlShaderProgram(useHdr, 1) {

    private val program = try {
        GlProgram(VERTEX_SHADER, FRAGMENT_SHADER).apply {
            setBufferAttribute(
                "aFramePosition",
                GlUtil.getNormalizedCoordinateBounds(),
                GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE
            )
            // OpenGL measures from the bottom, the UI from the top.
            setFloatsUniform("uMin", floatArrayOf(region.left, 1f - region.top - region.height))
            setFloatsUniform("uMax", floatArrayOf(region.left + region.width, 1f - region.top))
        }
    } catch (ex: GlUtil.GlException) {
        throw VideoFrameProcessingException(ex)
    }

    override fun configure(inputWidth: Int, inputHeight: Int): Size {
        val block = maxOf(inputWidth, inputHeight) / BLOCKS_PER_LONG_SIDE
        program.setFloatsUniform("uBlock", floatArrayOf(block / inputWidth, block / inputHeight))
        return Size(inputWidth, inputHeight)
    }

    override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
        try {
            program.use()
            program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
            program.bindAttributesAndUniforms()
            android.opengl.GLES20.glDrawArrays(android.opengl.GLES20.GL_TRIANGLE_STRIP, 0, 4)
            GlUtil.checkGlError()
        } catch (ex: GlUtil.GlException) {
            throw VideoFrameProcessingException(ex, presentationTimeUs)
        }
    }

    override fun release() {
        super.release()
        try {
            program.delete()
        } catch (ex: GlUtil.GlException) {
            throw VideoFrameProcessingException(ex)
        }
    }

    private companion object {
        const val BLOCKS_PER_LONG_SIDE = 40f
        const val VERTEX_SHADER = """
            attribute vec4 aFramePosition;
            varying vec2 vPosition;
            void main() {
              gl_Position = aFramePosition;
              vPosition = aFramePosition.xy * 0.5 + 0.5;
            }
        """
        const val FRAGMENT_SHADER = """
            precision highp float;
            uniform sampler2D uTexSampler;
            uniform vec2 uMin;
            uniform vec2 uMax;
            uniform vec2 uBlock;
            varying vec2 vPosition;
            void main() {
              vec2 position = vPosition;
              if (all(greaterThanEqual(position, uMin)) && all(lessThanEqual(position, uMax))) {
                position = clamp((floor(position / uBlock) + 0.5) * uBlock, 0.0, 1.0);
              }
              gl_FragColor = texture2D(uTexSampler, position);
            }
        """
    }
}

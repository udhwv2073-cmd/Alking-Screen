package com.alking.cameraai.recorder

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.effect.BaseGlShaderProgram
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
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File
import kotlin.math.min
import kotlin.math.roundToInt

/** A rectangle to hide, as fractions of the displayed frame measured from its top left. */
internal data class HiddenRegion(val left: Float, val top: Float, val width: Float, val height: Float)

/** Re-encodes recordings for compressing, merging, hiding an area and adding captions. Sources are never modified. */
@OptIn(UnstableApi::class)
internal object RecordingEditor {
    private const val DEFAULT_BITRATE = 8_000_000

    private class Probe(val width: Int, val height: Int, val bitrate: Int)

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
            return if (sideways) Probe(height, width, bitrate) else Probe(width, height, bitrate)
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

    /** Call on the main thread; [onDone] also runs there. */
    fun start(
        context: Context,
        sources: List<File>,
        target: File,
        shortSide: Int?,
        bitrate: Int?,
        hidden: HiddenRegion?,
        captions: List<Caption>,
        onDone: (Exception?) -> Unit
    ) {
        val probes = sources.map(::probe)
        val (width, height) = outputSize(probes[0].width, probes[0].height, shortSide)
        val videoEffects = listOfNotNull<Effect>(
            hidden?.let(::MosaicEffect),
            Presentation.createForWidthAndHeight(width, height, Presentation.LAYOUT_SCALE_TO_FIT),
            if (captions.isEmpty()) null else OverlayEffect(listOf(CaptionOverlay(captions, width, height)))
        )
        val items = sources.map { file ->
            EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(file)))
                .setEffects(Effects(emptyList(), videoEffects))
                .build()
        }
        val composition = Composition.Builder(EditedMediaItemSequence(items))
            // Clips without sound are padded with silence, so mixed clips can be joined.
            .experimentalSetForceAudioTrack(sources.size > 1)
            .build()
        val encoder = VideoEncoderSettings.Builder()
            .setBitrate(bitrate ?: probes.maxOf { it.bitrate }.takeIf { it > 0 } ?: DEFAULT_BITRATE)
            .build()
        Transformer.Builder(context)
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
            .start(composition, target.absolutePath)
    }
}

/** Replaces one area with large flat blocks. Each block is a single sample, so text cannot be recovered. */
@OptIn(UnstableApi::class)
private class MosaicEffect(private val region: HiddenRegion) : GlEffect {
    override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram =
        MosaicShaderProgram(region, useHdr)
}

@OptIn(UnstableApi::class)
private class MosaicShaderProgram(region: HiddenRegion, useHdr: Boolean) :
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

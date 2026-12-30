package com.alking.cameraai.recorder

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay

/** Draws the caption for each moment near the bottom of the frame. Android shapes Arabic text correctly. */
@OptIn(UnstableApi::class)
internal class CaptionOverlay(private val captions: List<Caption>, private val width: Int, private val height: Int) :
    BitmapOverlay() {

    // Frame-sized, so the default centred placement lines up exactly.
    private val empty: Bitmap by lazy { Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888) }
    private var shown: Caption? = null
    private var bitmap: Bitmap? = null

    override fun getBitmap(presentationTimeUs: Long): Bitmap {
        val timeMs = presentationTimeUs / 1000L
        val caption = captions.firstOrNull { timeMs >= it.startMs && timeMs < it.endMs } ?: return empty
        bitmap?.let { if (caption == shown) return it }
        shown = caption
        return render(caption.text).also { bitmap = it }
    }

    private fun render(text: String): Bitmap {
        val result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = minOf(width, height) * 0.05f
            typeface = Typeface.DEFAULT_BOLD
        }
        val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, (width * 0.86f).toInt())
            .setAlignment(Layout.Alignment.ALIGN_CENTER)
            .setTextDirection(TextDirectionHeuristics.FIRSTSTRONG_LTR)
            .build()
        val padding = paint.textSize * 0.4f
        val left = (width - layout.width) / 2f
        val top = (height * 0.92f - layout.height).coerceAtLeast(0f)
        val widest = (0 until layout.lineCount).maxOf { layout.getLineWidth(it) }
        val center = width / 2f
        val canvas = Canvas(result)
        canvas.drawRoundRect(
            RectF(center - widest / 2 - padding, top - padding / 2, center + widest / 2 + padding, top + layout.height + padding / 2),
            padding, padding, Paint().apply { color = Color.argb(170, 0, 0, 0) }
        )
        canvas.translate(left, top)
        layout.draw(canvas)
        return result
    }
}

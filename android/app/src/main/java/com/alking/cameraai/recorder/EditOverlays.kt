package com.alking.cameraai.recorder

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.sin
import org.json.JSONArray

/** Text or an arrow shown for part of a video. Positions are fractions of the frame from its top left. */
internal data class Mark(
    val isArrow: Boolean,
    val startMs: Long,
    val endMs: Long,
    val x: Float,
    val y: Float,
    val toX: Float,
    val toY: Float,
    val text: String,
    val color: Int
) {
    companion object {
        /** Skips malformed or empty entries, because they come from the WebView. */
        fun listFromJson(json: JSONArray): List<Mark> = (0 until json.length()).mapNotNull { index ->
            val item = json.optJSONObject(index) ?: return@mapNotNull null
            fun fraction(key: String) = item.optDouble(key, 0.0).toFloat().coerceIn(0f, 1f)
            val mark = Mark(
                isArrow = item.optString("kind") == "arrow",
                startMs = item.optLong("startMs", -1L),
                endMs = item.optLong("endMs", -1L),
                x = fraction("x"), y = fraction("y"), toX = fraction("x2"), toY = fraction("y2"),
                text = item.optString("text").trim().take(200),
                color = item.optString("color").removePrefix("#").toLongOrNull(16)?.toInt()?.or(0xFF shl 24) ?: -1
            )
            mark.takeIf { it.startMs >= 0L && it.endMs > it.startMs && (it.isArrow || it.text.isNotEmpty()) }
        }
    }
}

/** Draws the marks for each moment. The preview in EditPanels.tsx uses the same proportions. */
@OptIn(UnstableApi::class)
internal class MarksOverlay(private val marks: List<Mark>, private val width: Int, private val height: Int) :
    BitmapOverlay() {

    private val empty: Bitmap by lazy { Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888) }
    private var shown: List<Mark> = emptyList()
    private var bitmap: Bitmap? = null
    private val unit = min(width, height).toFloat()

    override fun getBitmap(presentationTimeUs: Long): Bitmap {
        val timeMs = presentationTimeUs / 1000L
        val visible = marks.filter { timeMs >= it.startMs && timeMs < it.endMs }
        if (visible.isEmpty()) return empty
        bitmap?.let { if (visible == shown) return it }
        shown = visible
        val result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(result)
        visible.forEach { if (it.isArrow) drawArrow(canvas, it) else drawText(canvas, it) }
        return result.also { bitmap = it }
    }

    private fun drawArrow(canvas: Canvas, mark: Mark) {
        val fromX = mark.x * width
        val fromY = mark.y * height
        val tipX = mark.toX * width
        val tipY = mark.toY * height
        val head = min(unit * 0.07f, hypot(tipX - fromX, tipY - fromY))
        val angle = atan2(tipY - fromY, tipX - fromX)
        val shape = Path().apply {
            moveTo(tipX, tipY)
            lineTo(tipX - head * cos(angle - 0.5f), tipY - head * sin(angle - 0.5f))
            lineTo(tipX - head * cos(angle + 0.5f), tipY - head * sin(angle + 0.5f))
            close()
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = mark.color
            strokeWidth = unit * 0.015f
            strokeCap = Paint.Cap.ROUND
            setShadowLayer(unit * 0.01f, 0f, 0f, Color.BLACK)
        }
        canvas.drawLine(fromX, fromY, tipX - head * 0.7f * cos(angle), tipY - head * 0.7f * sin(angle), paint)
        canvas.drawPath(shape, paint)
    }

    /** Centred on the chosen point, but always kept inside the frame. */
    private fun drawText(canvas: Canvas, mark: Mark) {
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = mark.color
            textSize = unit * 0.06f
            typeface = Typeface.DEFAULT_BOLD
            setShadowLayer(textSize * 0.15f, 0f, 0f, Color.BLACK)
        }
        val layout = StaticLayout.Builder.obtain(mark.text, 0, mark.text.length, paint, (width * 0.9f).toInt())
            .setAlignment(Layout.Alignment.ALIGN_CENTER)
            .setTextDirection(TextDirectionHeuristics.FIRSTSTRONG_LTR)
            .build()
        val half = (0 until layout.lineCount).maxOf { layout.getLineWidth(it) } / 2f
        val center = (mark.x * width).coerceIn(min(half, width / 2f), maxOf(width - half, width / 2f))
        val top = (mark.y * height - layout.height / 2f).coerceIn(0f, maxOf(0f, height - layout.height.toFloat()))
        canvas.save()
        canvas.translate(center - layout.width / 2f, top)
        layout.draw(canvas)
        canvas.restore()
    }
}

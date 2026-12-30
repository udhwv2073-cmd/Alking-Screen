package com.alking.cameraai.recorder

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.alking.cameraai.R
import kotlin.math.sqrt

/** Fires after three strong movements within one second, so a single bump is ignored. */
internal class ShakeDetector(private val onShake: () -> Unit) {
    private var firstPeakMs = 0L
    private var lastPeakMs = 0L
    private var peaks = 0

    fun onSample(gForce: Float, timeMs: Long) {
        if (gForce < PEAK_G || (peaks > 0 && timeMs - lastPeakMs < PEAK_GAP_MS)) return
        if (peaks == 0 || timeMs - firstPeakMs > WINDOW_MS) {
            peaks = 0
            firstPeakMs = timeMs
        }
        lastPeakMs = timeMs
        peaks += 1
        if (peaks >= PEAKS_NEEDED) {
            peaks = 0
            onShake()
        }
    }

    private companion object {
        const val PEAK_G = 2.5f
        const val PEAK_GAP_MS = 120L
        const val WINDOW_MS = 1_000L
        const val PEAKS_NEEDED = 3
    }
}

/**
 * Optional ways to control an active recording outside the app: floating buttons with a
 * drawing layer, shake to stop, and stop on screen lock. Main thread only.
 */
internal class SessionControls(
    private val context: Context,
    private val onTogglePause: () -> Unit,
    private val onStop: (String) -> Unit
) {
    private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private var sensorListener: SensorEventListener? = null
    private var screenOffReceiver: BroadcastReceiver? = null
    private var panel: LinearLayout? = null
    private var pauseButton: TextView? = null
    private var drawing: DrawingView? = null
    private val panelParams = overlayParams(WindowManager.LayoutParams.WRAP_CONTENT).apply {
        gravity = Gravity.TOP or Gravity.START
        x = dp(12)
        y = dp(120)
    }

    fun start(stopOnShake: Boolean, stopOnScreenOff: Boolean, floating: Boolean) {
        release()
        if (stopOnShake) listenForShake()
        if (stopOnScreenOff) listenForScreenOff()
        if (floating && Settings.canDrawOverlays(context)) showPanel()
    }

    fun setPaused(paused: Boolean) {
        pauseButton?.text = if (paused) "▶" else "❚❚"
        pauseButton?.contentDescription =
            context.getString(if (paused) R.string.control_resume else R.string.control_pause)
    }

    fun release() {
        sensorListener?.let { sensorManager.unregisterListener(it) }
        sensorListener = null
        screenOffReceiver?.let { context.unregisterReceiver(it) }
        screenOffReceiver = null
        removeView(drawing)
        drawing = null
        removeView(panel)
        panel = null
        pauseButton = null
    }

    private fun listenForShake() {
        val sensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
        val detector = ShakeDetector { onStop("Stopped by shaking the device.") }
        sensorListener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                val (x, y, z) = event.values
                val gForce = sqrt(x * x + y * y + z * z) / SensorManager.GRAVITY_EARTH
                detector.onSample(gForce, event.timestamp / 1_000_000L)
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }.also { sensorManager.registerListener(it, sensor, SensorManager.SENSOR_DELAY_GAME) }
    }

    private fun listenForScreenOff() {
        screenOffReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                onStop("Stopped because the screen was locked.")
            }
        }.also { context.registerReceiver(it, IntentFilter(Intent.ACTION_SCREEN_OFF)) }
    }

    @SuppressLint("ClickableViewAccessibility") // The handle only drags; every action is a real button.
    private fun showPanel() {
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            background = GradientDrawable().apply {
                cornerRadius = dp(24).toFloat()
                setColor(Color.argb(225, 14, 16, 22))
            }
        }
        val handle = button("⠿", R.string.control_move) {}
        handle.setOnTouchListener(dragListener(row))
        row.addView(handle)
        pauseButton = button("❚❚", R.string.control_pause, onTogglePause).also {
            // MediaRecorder cannot pause before Android 7.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) row.addView(it)
        }
        row.addView(button("✎", R.string.control_draw) { toggleDrawing() })
        row.addView(
            button("■", R.string.control_stop) { onStop("Stopped from the floating controls.") }
                .apply { setTextColor(Color.rgb(229, 72, 77)) }
        )
        if (addView(row, panelParams)) panel = row
    }

    private fun toggleDrawing() {
        val active = drawing
        if (active != null) {
            removeView(active)
            drawing = null
            return
        }
        val view = DrawingView(context, dp(4).toFloat())
        if (!addView(view, overlayParams(WindowManager.LayoutParams.MATCH_PARENT))) return
        drawing = view
        // Re-add the buttons so they stay above the full-screen drawing layer.
        panel?.let {
            removeView(it)
            addView(it, panelParams)
        }
    }

    private fun dragListener(target: View) = object : View.OnTouchListener {
        private var offsetX = 0f
        private var offsetY = 0f

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(view: View, event: MotionEvent): Boolean {
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                offsetX = panelParams.x - event.rawX
                offsetY = panelParams.y - event.rawY
            } else if (event.actionMasked == MotionEvent.ACTION_MOVE) {
                panelParams.x = (event.rawX + offsetX).toInt()
                panelParams.y = (event.rawY + offsetY).toInt()
                windowManager.updateViewLayout(target, panelParams)
            }
            return true
        }
    }

    private fun button(symbol: String, label: Int, action: () -> Unit) = TextView(context).apply {
        text = symbol
        textSize = 18f
        gravity = Gravity.CENTER
        setTextColor(Color.WHITE)
        contentDescription = context.getString(label)
        layoutParams = LinearLayout.LayoutParams(dp(48), dp(48))
        setOnClickListener { action() }
    }

    private fun overlayParams(size: Int) = WindowManager.LayoutParams(
        size,
        size,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        },
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
        PixelFormat.TRANSLUCENT
    )

    private fun addView(view: View, params: WindowManager.LayoutParams): Boolean = try {
        windowManager.addView(view, params)
        true
    } catch (_: Exception) {
        // The overlay permission can be revoked mid-session; recording must continue.
        false
    }

    private fun removeView(view: View?) {
        if (view == null) return
        try {
            windowManager.removeViewImmediate(view)
        } catch (_: Exception) {
        }
    }

    private fun dp(value: Int) = (value * context.resources.displayMetrics.density).toInt()
}

/** Full-screen freehand layer; turning drawing off clears it. */
private class DrawingView(context: Context, strokePx: Float) : View(context) {
    private val path = Path()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(229, 72, 77)
        style = Paint.Style.STROKE
        strokeWidth = strokePx
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    override fun onDraw(canvas: Canvas) = canvas.drawPath(path, paint)

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> path.moveTo(event.x, event.y)
            MotionEvent.ACTION_MOVE -> path.lineTo(event.x, event.y)
        }
        invalidate()
        return true
    }
}

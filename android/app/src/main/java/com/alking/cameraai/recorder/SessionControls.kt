package com.alking.cameraai.recorder

import android.Manifest
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import androidx.core.content.ContextCompat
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
 * Optional extras for an active recording: shake to stop, stop on screen lock, and the camera
 * preview. The floating icon and panel live in FloatingPanelService. Main thread only.
 */
internal class SessionControls(
    private val context: Context,
    private val onStop: (String) -> Unit
) {
    private val windows = OverlayWindows(context)
    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private var sensorListener: SensorEventListener? = null
    private var screenOffReceiver: BroadcastReceiver? = null
    private var bubble: CameraBubble? = null
    private val bubblePx = windows.dp(BUBBLE_DP)
    private val bubbleParams = windows.params(bubblePx).apply {
        gravity = Gravity.TOP or Gravity.START
        x = windows.dp(12)
        y = windows.dp(200)
    }

    fun start(stopOnShake: Boolean, stopOnScreenOff: Boolean, camera: Boolean) {
        release()
        if (camera && canUseCamera(context)) showBubble()
        if (stopOnShake) listenForShake()
        if (stopOnScreenOff) listenForScreenOff()
    }

    fun onRotationChanged() {
        bubble?.onRotationChanged()
    }

    fun release() {
        bubble?.let {
            it.release()
            windows.remove(it.view)
        }
        bubble = null
        sensorListener?.let { sensorManager.unregisterListener(it) }
        sensorListener = null
        screenOffReceiver?.let { context.unregisterReceiver(it) }
        screenOffReceiver = null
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

    @SuppressLint("ClickableViewAccessibility") // The bubble only drags.
    private fun showBubble() {
        val camera = CameraBubble(context, bubblePx)
        camera.view.contentDescription = context.getString(R.string.control_camera)
        camera.view.setOnTouchListener(dragListener(camera.view))
        if (windows.add(camera.view, bubbleParams)) bubble = camera
    }

    private fun dragListener(target: View) = object : View.OnTouchListener {
        private var offsetX = 0f
        private var offsetY = 0f

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(view: View, event: MotionEvent): Boolean {
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                offsetX = bubbleParams.x - event.rawX
                offsetY = bubbleParams.y - event.rawY
            } else if (event.actionMasked == MotionEvent.ACTION_MOVE) {
                bubbleParams.x = (event.rawX + offsetX).toInt()
                bubbleParams.y = (event.rawY + offsetY).toInt()
                windows.update(target, bubbleParams)
            }
            return true
        }
    }

    companion object {
        private const val BUBBLE_DP = 120

        fun canUseCamera(context: Context): Boolean =
            Settings.canDrawOverlays(context) &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
    }
}

package com.alking.cameraai.recorder

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Outline
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.Looper
import android.view.Display
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewOutlineProvider
import android.widget.FrameLayout

/** Round front-camera preview. It is drawn on screen, so screen capture records it. Main thread only. */
internal class CameraBubble(private val context: Context, diameterPx: Int) : TextureView.SurfaceTextureListener {
    private val handler = Handler(Looper.getMainLooper())
    private val preview = TextureView(context).also { it.surfaceTextureListener = this }
    private var camera: CameraDevice? = null
    private var surface: Surface? = null
    private var released = false

    val view = FrameLayout(context).apply {
        clipToOutline = true
        outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) = outline.setOval(0, 0, view.width, view.height)
        }
        // The upright camera image is 3:4, so it overflows the circle instead of being squashed.
        addView(preview, FrameLayout.LayoutParams(diameterPx, diameterPx * 4 / 3, Gravity.CENTER))
    }

    fun onRotationChanged() {
        val displays = context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
        preview.rotation = -90f * (displays.getDisplay(Display.DEFAULT_DISPLAY)?.rotation ?: Surface.ROTATION_0)
    }

    fun release() {
        released = true
        camera?.close()
        camera = null
        surface?.release()
        surface = null
    }

    @SuppressLint("MissingPermission") // SessionControls checks CAMERA before creating the bubble.
    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
        onRotationChanged()
        try {
            val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val id = manager.cameraIdList.firstOrNull {
                manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) ==
                    CameraCharacteristics.LENS_FACING_FRONT
            } ?: return
            val sizes = manager.getCameraCharacteristics(id)
                .get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
                ?.getOutputSizes(SurfaceTexture::class.java).orEmpty()
            val size = sizes.filter { it.width * 3 == it.height * 4 && it.height >= 480 }.minByOrNull { it.width }
                ?: sizes.firstOrNull() ?: return
            texture.setDefaultBufferSize(size.width, size.height)
            surface = Surface(texture)
            manager.openCamera(id, deviceCallback, handler)
        } catch (_: Exception) {
            // Another app may hold the camera; the recording continues without the bubble.
            view.visibility = View.GONE
        }
    }

    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) {}
    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) {}
    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
        release()
        return true
    }

    private val deviceCallback = object : CameraDevice.StateCallback() {
        override fun onOpened(device: CameraDevice) {
            val target = surface
            if (released || target == null) {
                device.close()
                return
            }
            camera = device
            try {
                startPreview(device, target)
            } catch (_: Exception) {
                view.visibility = View.GONE
            }
        }

        override fun onDisconnected(device: CameraDevice) = close(device)
        override fun onError(device: CameraDevice, error: Int) = close(device)

        private fun close(device: CameraDevice) {
            device.close()
            camera = null
            view.visibility = View.GONE
        }
    }

    private fun startPreview(device: CameraDevice, target: Surface) {
        val request = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply { addTarget(target) }.build()
        @Suppress("DEPRECATION")
        device.createCaptureSession(listOf(target), object : CameraCaptureSession.StateCallback() {
            override fun onConfigured(session: CameraCaptureSession) {
                try {
                    if (!released) session.setRepeatingRequest(request, null, handler)
                } catch (_: Exception) {
                    view.visibility = View.GONE
                }
            }

            override fun onConfigureFailed(session: CameraCaptureSession) {
                view.visibility = View.GONE
            }
        }, handler)
    }
}

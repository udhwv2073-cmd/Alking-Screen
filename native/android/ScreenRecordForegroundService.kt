package com.alking.cameraai.recorder

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaMetadataRetriever
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.StatFs
import android.util.DisplayMetrics
import android.view.Surface
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Required Android Foreground Service for system-wide MediaProjection capture.
 *
 * Key guarantees (Phase 2 hardened):
 *  - Atomic guards prevent duplicate ACTION_START or concurrent ACTION_STOP sessions.
 *  - Persistent user-visible recording notification with Pause/Resume & Stop controls.
 *  - Real MediaProjection.Callback.onStop() listener (explicitly unregistered on cleanup).
 *  - Optional microphone fallback: if mic init/start fails (e.g. mic in use or revoked),
 *    retries cleanly as video-only and emits onAudioWarning instead of aborting.
 *  - Temp file isolation: writes to `.mp4.part` during capture, validates with
 *    MediaMetadataRetriever, and atomically renames to `.mp4` only on verified finalization.
 *  - Cleans up abandoned `.part`/`.tmp` files safely without ever deleting valid `.mp4` files.
 *  - Safe API 24–35 window metrics, display rotation listener, and low-storage monitoring.
 *  - Tracks lastElapsedMs/lastRecordedBytes for Activity recreation state recovery.
 *
 * NOTE ON INTERNAL AUDIO:
 * Android 10+ (API 29+) permits AudioPlaybackCaptureConfiguration for apps that
 * allow capture (not blocked by allowAudioPlaybackCapture="false" or DRM).
 * Mixing both internal playback and microphone simultaneously requires an
 * AudioRecord + MediaCodec + MediaMuxer pipeline instead of single-source MediaRecorder.
 * Until that pipeline is implemented, `hasInternalAudio` is truthfully reported as `false`.
 */
class ScreenRecordForegroundService : Service() {

    interface EventListener {
        fun onStateChanged(state: String, elapsedMs: Long, recordedBytes: Long)
        fun onRecordingComplete(fileMeta: JSObject)
        fun onInterrupted(reason: String)
        fun onLowStorage(availableBytes: Long)
        fun onAudioWarning(message: String) {}
    }

    interface StopCompletionListener {
        fun onStopCompleted(fileMeta: JSObject?, errorMessage: String?)
    }

    companion object {
        const val ACTION_START = "com.alking.cameraai.recorder.START"
        const val ACTION_PAUSE = "com.alking.cameraai.recorder.PAUSE"
        const val ACTION_RESUME = "com.alking.cameraai.recorder.RESUME"
        const val ACTION_STOP = "com.alking.cameraai.recorder.STOP"

        const val EXTRA_RESULT_CODE = "result_code"
        const val EXTRA_RESULT_DATA = "result_data"
        const val EXTRA_RESOLUTION = "resolution"
        const val EXTRA_FPS = "fps"
        const val EXTRA_QUALITY = "quality"
        const val EXTRA_INCLUDE_MIC = "include_mic"
        const val EXTRA_INCLUDE_INTERNAL = "include_internal"

        private const val CHANNEL_ID = "alking_screen_recording"
        private const val NOTIFICATION_ID = 4102
        private const val MIN_FREE_BYTES = 100L * 1024L * 1024L
        private const val TICK_INTERVAL_MS = 1000L
        private const val TEMP_SUFFIX = ".part"
        private const val ABANDONED_TEMP_AGE_MS = 60_000L

        data class StateSnapshot(
            val state: String,
            val elapsedMs: Long,
            val recordedBytes: Long
        )

        private val companionLock = Any()

        @Volatile
        var currentState: String = "idle"
            private set

        @Volatile
        var lastElapsedMs: Long = 0L
            private set

        @Volatile
        var lastRecordedBytes: Long = 0L
            private set

        @Volatile
        private var lastSavedFileMeta: JSObject? = null

        @Volatile
        private var eventListener: EventListener? = null

        @Volatile
        private var stopCompletionListener: StopCompletionListener? = null

        fun setEventListener(listener: EventListener?) {
            synchronized(companionLock) {
                eventListener = listener
            }
        }

        fun setStopCompletionListener(listener: StopCompletionListener?) {
            synchronized(companionLock) {
                stopCompletionListener = listener
            }
        }

        fun getStateSnapshot(): StateSnapshot {
            synchronized(companionLock) {
                return StateSnapshot(currentState, lastElapsedMs, lastRecordedBytes)
            }
        }

        fun getLastSavedMetaIfMatches(id: String): JSObject? {
            synchronized(companionLock) {
                val meta = lastSavedFileMeta ?: return null
                return if (meta.getString("id") == id) JSObject(meta.toString()) else null
            }
        }

        private fun updateStateSnapshot(state: String, elapsedMs: Long, recordedBytes: Long) {
            synchronized(companionLock) {
                currentState = state
                lastElapsedMs = elapsedMs
                lastRecordedBytes = recordedBytes
            }
        }

        private fun currentEventListener(): EventListener? {
            synchronized(companionLock) {
                return eventListener
            }
        }

        private fun consumeStopCompletionListener(): StopCompletionListener? {
            synchronized(companionLock) {
                val listener = stopCompletionListener
                stopCompletionListener = null
                return listener
            }
        }

        /**
         * Safely removes abandoned `.part`/`.tmp` incomplete capture files without
         * ever deleting valid finalized `.mp4` recordings.
         */
        fun cleanupAbandonedTempFiles(recordingsDir: File, activeTempFile: File?) {
            val now = System.currentTimeMillis()
            val activeCanonical = try {
                activeTempFile?.canonicalPath
            } catch (_: Exception) {
                activeTempFile?.absolutePath
            }
            val files = recordingsDir.listFiles() ?: return
            for (file in files) {
                if (!file.isFile) continue
                val name = file.name.lowercase()
                val isTemp = name.endsWith(".part") || name.endsWith(".tmp") || name.endsWith(".partial")
                if (!isTemp) continue
                val candidateCanonical = try {
                    file.canonicalPath
                } catch (_: Exception) {
                    file.absolutePath
                }
                if (activeCanonical != null && candidateCanonical == activeCanonical) continue
                val isStale = currentState == "idle" || (now - file.lastModified()) > ABANDONED_TEMP_AGE_MS
                if (isStale) {
                    try {
                        file.delete()
                    } catch (_: Exception) {
                    }
                }
            }
        }
    }

    private val isStarting = AtomicBoolean(false)
    private val isStopping = AtomicBoolean(false)

    private var mediaProjection: MediaProjection? = null
    private var projectionCallback: MediaProjection.Callback? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var mediaRecorder: MediaRecorder? = null
    private var displayManager: DisplayManager? = null
    @Volatile
    private var tempOutputFile: File? = null
    private var finalOutputFile: File? = null
    @Volatile
    private var startedAtMs: Long = 0L
    @Volatile
    private var pausedAtMs: Long = 0L
    @Volatile
    private var accumulatedPausedMs: Long = 0L
    private var targetWidth: Int = 0
    private var targetHeight: Int = 0
    private var targetFps: Int = 30
    private var targetDensityDpi: Int = DisplayMetrics.DENSITY_DEFAULT
    private var includeMic: Boolean = false
    private var lastRotation: Int = Surface.ROTATION_0

    private val handler = Handler(Looper.getMainLooper())
    private var monitorThread: HandlerThread? = null
    private var monitorHandler: Handler? = null

    private val tickRunnable = object : Runnable {
        override fun run() {
            if (currentState == "recording" || currentState == "paused") {
                val bytes = safeFileLength(tempOutputFile)
                val elapsed = computeElapsedMs()
                updateStateSnapshot(currentState, elapsed, bytes)
                currentEventListener()?.onStateChanged(currentState, elapsed, bytes)
                val dir = tempOutputFile?.parentFile
                if (dir != null) {
                    val free = safeAvailableBytes(dir)
                    if (free != null && free < MIN_FREE_BYTES / 2) {
                        currentEventListener()?.onLowStorage(free)
                        handler.post {
                            stopRecordingAndSelf("Low storage — recording finalized safely.")
                        }
                        return
                    }
                }
                monitorHandler?.postDelayed(this, TICK_INTERVAL_MS)
            }
        }
    }

    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) {}
        override fun onDisplayRemoved(displayId: Int) {}
        override fun onDisplayChanged(displayId: Int) {
            val newRotation = readDisplayRotation()
            if (newRotation != lastRotation) {
                lastRotation = newRotation
                // VirtualDisplay AUTO_MIRROR adapts the captured frame to the rotated surface.
                updateNotification(
                    if (currentState == "paused") "Recording paused" else "Recording screen…",
                    isPaused = currentState == "paused"
                )
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> startForegroundAndRecord(intent)
            ACTION_PAUSE -> pauseCapture()
            ACTION_RESUME -> resumeCapture()
            ACTION_STOP -> {
                if (currentState == "idle" && !isStarting.get() && !isStopping.get()) {
                    consumeStopCompletionListener()?.onStopCompleted(null, null)
                    stopSelf()
                } else {
                    stopRecordingAndSelf(null)
                }
            }
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Preserve active user recording when app task is swiped away, but shut down cleanly if idle.
        if (currentState == "idle" && !isStarting.get() && !isStopping.get()) {
            stopSelf()
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        if (currentState == "recording" || currentState == "paused") {
            stopRecordingAndSelf("Recording service was stopped by the system.")
        }
        stopMonitorThread()
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun startMonitorThread() {
        stopMonitorThread()
        val thread = HandlerThread("AlkingRecorderMonitor").apply { start() }
        monitorThread = thread
        monitorHandler = Handler(thread.looper)
    }

    private fun stopMonitorThread() {
        monitorHandler?.removeCallbacksAndMessages(null)
        monitorHandler = null
        monitorThread?.quitSafely()
        monitorThread = null
    }

    private fun startForegroundWithCapabilities(
        notification: Notification,
        micRequestedAndPermitted: Boolean
    ): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (micRequestedAndPermitted && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                return try {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                    )
                    true
                } catch (_: SecurityException) {
                    // Android 14+ may deny microphone foreground type if app was backgrounded before start.
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
                    )
                    false
                }
            }
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )
            return micRequestedAndPermitted
        } else {
            startForeground(NOTIFICATION_ID, notification)
            return micRequestedAndPermitted
        }
    }

    private fun startForegroundAndRecord(intent: Intent) {
        if (currentState != "idle" || isStopping.get() || !isStarting.compareAndSet(false, true)) {
            currentEventListener()?.onAudioWarning("A recording session is already active.")
            return
        }

        try {
            synchronized(companionLock) {
                lastSavedFileMeta = null
            }
            updateStateSnapshot("idle", 0L, 0L)
            val requestedMic = intent.getBooleanExtra(EXTRA_INCLUDE_MIC, false)
            val hasRecordAudioPerm = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            includeMic = requestedMic && hasRecordAudioPerm
            if (requestedMic && !hasRecordAudioPerm) {
                currentEventListener()?.onAudioWarning("Microphone permission missing — continuing with video only.")
            }

            ensureNotificationChannel()
            val notification = buildNotification("Recording screen…", isPaused = false)
            val micFgsPermitted = startForegroundWithCapabilities(notification, includeMic)
            if (includeMic && !micFgsPermitted) {
                includeMic = false
                currentEventListener()?.onAudioWarning("Microphone foreground capture blocked by system — continuing with video only.")
            }

            val recordingsDir = File(getExternalFilesDir(null), "AlkingRecordings").apply { mkdirs() }
            cleanupAbandonedTempFiles(recordingsDir, null)

            val freeBytes = safeAvailableBytes(recordingsDir)
            if (freeBytes != null && freeBytes < MIN_FREE_BYTES) {
                currentEventListener()?.onLowStorage(freeBytes)
                currentEventListener()?.onInterrupted("Insufficient storage space to start screen recording.")
                abortStartup()
                return
            }

            val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
            val resultData = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra(EXTRA_RESULT_DATA)
            } ?: run {
                currentEventListener()?.onInterrupted("Missing MediaProjection consent data.")
                abortStartup()
                return
            }

            val projectionManager =
                getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val projection = projectionManager.getMediaProjection(resultCode, resultData) ?: run {
                currentEventListener()?.onInterrupted("System denied MediaProjection session.")
                abortStartup()
                return
            }
            mediaProjection = projection
            val callback = object : MediaProjection.Callback() {
                override fun onStop() {
                    stopRecordingAndSelf("Stopped by Android system controls.")
                }
            }
            projectionCallback = callback
            projection.registerCallback(callback, handler)

            val (screenW, screenH, densityDpi) = readDisplayMetrics()
            targetDensityDpi = densityDpi
            lastRotation = readDisplayRotation()

            displayManager = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
            displayManager?.registerDisplayListener(displayListener, handler)

            val resolution = intent.getStringExtra(EXTRA_RESOLUTION) ?: "1080p"
            val (scaledW, scaledH) = computeScaledDimensions(screenW, screenH, resolution)
            targetWidth = scaledW
            targetHeight = scaledH
            targetFps = intent.getIntExtra(EXTRA_FPS, 30).coerceIn(15, 60)
            val quality = intent.getStringExtra(EXTRA_QUALITY) ?: "high"
            val bitrate = computeBitrate(resolution, targetFps, quality)

            val baseName = "alking_screen_${System.currentTimeMillis()}"
            val tempFile = File(recordingsDir, "$baseName.mp4$TEMP_SUFFIX")
            val finalFile = File(recordingsDir, "$baseName.mp4")
            tempOutputFile = tempFile
            finalOutputFile = finalFile

            var started = tryPrepareAndStart(projection, tempFile, bitrate, useMicrophone = includeMic)
            if (!started && includeMic) {
                // Preserve video recording if optional microphone capture fails (in-use, revoked, SecurityException, or unsupported).
                currentEventListener()?.onAudioWarning("Microphone unavailable — continuing with video only.")
                includeMic = false
                try {
                    if (tempFile.exists()) tempFile.delete()
                } catch (_: Exception) {
                }
                started = tryPrepareAndStart(projection, tempFile, bitrate, useMicrophone = false)
            }

            if (!started) {
                stopRecordingAndSelf("Failed to initialize screen video encoder.")
                return
            }

            startedAtMs = System.currentTimeMillis()
            pausedAtMs = 0L
            accumulatedPausedMs = 0L
            updateStateSnapshot("recording", 0L, 0L)
            currentEventListener()?.onStateChanged("recording", 0L, 0L)
            startMonitorThread()
            monitorHandler?.postDelayed(tickRunnable, TICK_INTERVAL_MS)
        } catch (ex: Exception) {
            stopRecordingAndSelf("Failed to start recording: ${ex.message ?: "unexpected error"}")
        } finally {
            isStarting.set(false)
        }
    }

    private fun tryPrepareAndStart(
        projection: MediaProjection,
        file: File,
        bitrate: Int,
        useMicrophone: Boolean
    ): Boolean {
        var recorder: MediaRecorder? = null
        var display: VirtualDisplay? = null
        return try {
            recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(this)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }

            recorder.apply {
                if (useMicrophone) {
                    setAudioSource(MediaRecorder.AudioSource.MIC)
                }
                setVideoSource(MediaRecorder.VideoSource.SURFACE)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setVideoEncoder(MediaRecorder.VideoEncoder.H264)
                if (useMicrophone) {
                    setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                    setAudioEncodingBitRate(128_000)
                    setAudioSamplingRate(44_100)
                }
                setVideoEncodingBitRate(bitrate)
                setVideoFrameRate(targetFps)
                setVideoSize(targetWidth, targetHeight)
                setOutputFile(file.absolutePath)
                setOnInfoListener { _, what, _ ->
                    if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED) {
                        stopRecordingAndSelf("Maximum recording size reached.")
                    }
                }
                setOnErrorListener { _, _, _ ->
                    stopRecordingAndSelf("Encoder error during recording.")
                }
                prepare()
            }

            display = projection.createVirtualDisplay(
                "AlkingScreenCapture",
                targetWidth,
                targetHeight,
                targetDensityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                recorder.surface,
                null,
                handler
            )

            recorder.start()
            mediaRecorder = recorder
            virtualDisplay = display
            true
        } catch (_: Exception) {
            try {
                display?.release()
            } catch (_: Exception) {
            }
            if (recorder != null) {
                try {
                    recorder.reset()
                } catch (_: Exception) {
                }
                try {
                    recorder.release()
                } catch (_: Exception) {
                }
            }
            false
        }
    }

    private fun abortStartup() {
        isStarting.set(false)
        stopMonitorThread()
        updateStateSnapshot("idle", 0L, 0L)
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        } catch (_: Exception) {
        }
        stopSelf()
    }

    private fun pauseCapture() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || isStopping.get() || currentState != "recording") return
        try {
            mediaRecorder?.pause()
            pausedAtMs = System.currentTimeMillis()
            val elapsed = computeElapsedMs()
            val bytes = safeFileLength(tempOutputFile)
            updateStateSnapshot("paused", elapsed, bytes)
            updateNotification("Recording paused", isPaused = true)
            currentEventListener()?.onStateChanged("paused", elapsed, bytes)
        } catch (_: Exception) {
            currentEventListener()?.onAudioWarning("Unable to pause recording on this device.")
        }
    }

    private fun resumeCapture() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || isStopping.get() || currentState != "paused") return
        try {
            mediaRecorder?.resume()
            if (pausedAtMs > 0L) {
                accumulatedPausedMs += (System.currentTimeMillis() - pausedAtMs).coerceAtLeast(0L)
                pausedAtMs = 0L
            }
            val elapsed = computeElapsedMs()
            val bytes = safeFileLength(tempOutputFile)
            updateStateSnapshot("recording", elapsed, bytes)
            updateNotification("Recording screen…", isPaused = false)
            currentEventListener()?.onStateChanged("recording", elapsed, bytes)
        } catch (_: Exception) {
            currentEventListener()?.onAudioWarning("Unable to resume recording on this device.")
        }
    }

    private fun stopRecordingAndSelf(interruptionReason: String?) {
        if (!isStopping.compareAndSet(false, true)) {
            return
        }

        stopMonitorThread()
        try {
            displayManager?.unregisterDisplayListener(displayListener)
        } catch (_: Exception) {
        } finally {
            displayManager = null
        }

        val elapsed = computeElapsedMs()
        val partialBytes = safeFileLength(tempOutputFile)
        updateStateSnapshot("stopping", elapsed, partialBytes)
        currentEventListener()?.onStateChanged("stopping", elapsed, partialBytes)

        var stopError: String? = null
        val recorder = mediaRecorder
        if (recorder != null) {
            try {
                recorder.stop()
            } catch (ex: Exception) {
                stopError = "Recording finalization failed: ${ex.message ?: "interrupted"}"
            } finally {
                try {
                    recorder.reset()
                } catch (_: Exception) {
                }
                try {
                    recorder.release()
                } catch (_: Exception) {
                }
                mediaRecorder = null
            }
        }

        try {
            virtualDisplay?.release()
        } catch (_: Exception) {
        } finally {
            virtualDisplay = null
        }

        val projection = mediaProjection
        val callbackToRemove = projectionCallback
        mediaProjection = null
        projectionCallback = null
        if (projection != null) {
            if (callbackToRemove != null) {
                try {
                    projection.unregisterCallback(callbackToRemove)
                } catch (_: Exception) {
                }
            }
            try {
                projection.stop()
            } catch (_: Exception) {
            }
        }

        if (interruptionReason != null) {
            currentEventListener()?.onInterrupted(interruptionReason)
        }

        var finalizedMeta: JSObject? = null
        val tempFile = tempOutputFile
        val targetFinalFile = finalOutputFile
        tempOutputFile = null
        finalOutputFile = null

        if (tempFile != null && targetFinalFile != null) {
            if (tempFile.exists() && tempFile.length() > 0L) {
                var durationMs = elapsed
                var width = targetWidth
                var height = targetHeight
                var metadataReadable = false
                val retriever = MediaMetadataRetriever()
                try {
                    retriever.setDataSource(tempFile.absolutePath)
                    val parsedDuration = retriever
                        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                        ?.toLongOrNull()
                    val parsedWidth = retriever
                        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
                        ?.toIntOrNull()
                    val parsedHeight = retriever
                        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
                        ?.toIntOrNull()
                    if (parsedDuration != null && parsedDuration > 0L) durationMs = parsedDuration
                    if (parsedWidth != null && parsedWidth > 0) width = parsedWidth
                    if (parsedHeight != null && parsedHeight > 0) height = parsedHeight
                    metadataReadable = (parsedDuration ?: 0L) > 0L && (parsedWidth ?: 0) > 0
                } catch (_: Exception) {
                    metadataReadable = false
                } finally {
                    try {
                        retriever.release()
                    } catch (_: Exception) {
                    }
                }

                if (stopError == null || metadataReadable) {
                    val renamed = try {
                        if (targetFinalFile.exists()) targetFinalFile.delete()
                        tempFile.renameTo(targetFinalFile)
                    } catch (_: Exception) {
                        false
                    }

                    if (renamed && targetFinalFile.exists() && targetFinalFile.length() > 0L) {
                        val meta = JSObject().apply {
                            put("id", targetFinalFile.nameWithoutExtension)
                            put("uri", targetFinalFile.toURI().toString())
                            put("title", targetFinalFile.nameWithoutExtension)
                            put("durationMs", durationMs)
                            put("sizeBytes", targetFinalFile.length())
                            put("width", width)
                            put("height", height)
                            put("fps", targetFps)
                            put("mimeType", "video/mp4")
                            put("hasMicrophone", includeMic)
                            put("hasInternalAudio", false)
                            put("hasAudioTrack", includeMic)
                            put("audioSource", if (includeMic) "microphone" else "none")
                            put("createdAt", targetFinalFile.lastModified())
                        }
                        finalizedMeta = meta
                        synchronized(companionLock) {
                            lastSavedFileMeta = meta
                        }
                        currentEventListener()?.onRecordingComplete(meta)
                    } else {
                        stopError = "Unable to finalize recording file on storage."
                        try {
                            if (tempFile.exists()) tempFile.delete()
                        } catch (_: Exception) {
                        }
                    }
                } else {
                    try {
                        tempFile.delete()
                    } catch (_: Exception) {
                    }
                }
            } else {
                try {
                    if (tempFile.exists()) tempFile.delete()
                } catch (_: Exception) {
                }
            }
        }

        val callback = consumeStopCompletionListener()
        updateStateSnapshot("idle", 0L, 0L)
        startedAtMs = 0L
        pausedAtMs = 0L
        accumulatedPausedMs = 0L
        isStopping.set(false)
        currentEventListener()?.onStateChanged("idle", 0L, 0L)
        callback?.onStopCompleted(
            finalizedMeta,
            if (finalizedMeta == null) (stopError ?: interruptionReason) else null
        )
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        } catch (_: Exception) {
        }
        stopSelf()
    }

    private fun readDisplayMetrics(): Triple<Int, Int, Int> {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val dm = resources.displayMetrics
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bounds = wm.currentWindowMetrics.bounds
            Triple(bounds.width().coerceAtLeast(320), bounds.height().coerceAtLeast(320), dm.densityDpi)
        } else {
            val metrics = DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(metrics)
            Triple(metrics.widthPixels.coerceAtLeast(320), metrics.heightPixels.coerceAtLeast(320), metrics.densityDpi)
        }
    }

    private fun readDisplayRotation(): Int {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                display?.rotation ?: Surface.ROTATION_0
            } else {
                val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
                @Suppress("DEPRECATION")
                wm.defaultDisplay.rotation
            }
        } catch (_: Exception) {
            Surface.ROTATION_0
        }
    }

    private fun safeAvailableBytes(dir: File): Long? {
        return try {
            StatFs(dir.absolutePath).availableBytes
        } catch (_: Exception) {
            null
        }
    }

    private fun safeFileLength(file: File?): Long {
        return try {
            if (file != null && file.exists()) file.length() else 0L
        } catch (_: Exception) {
            0L
        }
    }

    private fun computeElapsedMs(): Long {
        if (startedAtMs == 0L) return 0L
        val ref = if (currentState == "paused" && pausedAtMs > 0L) pausedAtMs else System.currentTimeMillis()
        return (ref - startedAtMs - accumulatedPausedMs).coerceAtLeast(0L)
    }

    private fun computeScaledDimensions(rawW: Int, rawH: Int, resolution: String): Pair<Int, Int> {
        val maxLongEdge = when (resolution) {
            "720p" -> 1280
            "1080p" -> 1920
            "1440p" -> 2560
            else -> maxOf(rawW, rawH)
        }
        val longEdge = maxOf(rawW, rawH).coerceAtLeast(2)
        val scale = if (longEdge > maxLongEdge) maxLongEdge.toFloat() / longEdge.toFloat() else 1f
        val w = (((rawW * scale).toInt() / 2) * 2).coerceAtLeast(320)
        val h = (((rawH * scale).toInt() / 2) * 2).coerceAtLeast(320)
        return Pair(w, h)
    }

    private fun computeBitrate(resolution: String, fps: Int, quality: String): Int {
        val base = when (resolution) {
            "720p" -> 4_000_000
            "1440p" -> 14_000_000
            else -> 8_000_000
        }
        val fpsFactor = if (fps >= 60) 1.45 else if (fps <= 24) 0.85 else 1.0
        val qualityFactor = when (quality) {
            "standard" -> 0.65
            "ultra" -> 1.55
            else -> 1.0
        }
        return (base * fpsFactor * qualityFactor).toInt()
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Screen Recording",
                NotificationManager.IMPORTANCE_LOW
            )
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }

    private fun updateNotification(text: String, isPaused: Boolean = false) {
        try {
            val manager = getSystemService(NotificationManager::class.java)
            manager.notify(NOTIFICATION_ID, buildNotification(text, isPaused))
        } catch (_: Exception) {
        }
    }

    private fun buildNotification(text: String, isPaused: Boolean): Notification {
        val stopIntent = Intent(this, ScreenRecordForegroundService::class.java).apply { action = ACTION_STOP }
        val stopPending = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Alking Screen Recorder")
            .setContentText(text)
            .setOngoing(true)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .addAction(0, "Stop", stopPending)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val toggleAction = if (isPaused) ACTION_RESUME else ACTION_PAUSE
            val toggleLabel = if (isPaused) "Resume" else "Pause"
            val toggleIntent = Intent(this, ScreenRecordForegroundService::class.java).apply { action = toggleAction }
            val togglePending = PendingIntent.getService(
                this,
                2,
                toggleIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            builder.addAction(0, toggleLabel, togglePending)
        }

        return builder.build()
    }
}

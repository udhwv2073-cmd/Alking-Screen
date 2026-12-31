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
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.alking.cameraai.R
import com.getcapacitor.JSObject
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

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
 * On Android 10+ (API 29+) ScreenCaptureEncoder records the screen with device playback and/or
 * the microphone, and what it wrote survives a crash. Apps that opt out of playback capture (or
 * use DRM) stay silent. If it cannot start, and on older versions, the session falls back to
 * MediaRecorder, which has no device audio and cannot be recovered after a crash.
 */
class ScreenRecordForegroundService : Service() {

    interface EventListener {
        fun onStateChanged(state: String, elapsedMs: Long, recordedBytes: Long)
        fun onRecordingComplete(fileMeta: JSObject)
        fun onInterrupted(reason: String)
        fun onLowStorage(availableBytes: Long)
        fun onAudioWarning(message: String) {}
        fun onGallerySaved(id: String, saved: Boolean, appCopyDeleted: Boolean) {}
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
        const val EXTRA_SAVE_TO_GALLERY = "save_to_gallery"
        const val EXTRA_KEEP_APP_COPY = "keep_app_copy"
        const val EXTRA_MAX_DURATION_MS = "max_duration_ms"
        const val EXTRA_STOP_ON_SHAKE = "stop_on_shake"
        const val EXTRA_STOP_ON_SCREEN_OFF = "stop_on_screen_off"
        const val EXTRA_FLOATING_CONTROLS = "floating_controls"
        const val EXTRA_CAMERA_BUBBLE = "camera_bubble"
        const val EXTRA_ORIENTATION = "orientation"
        const val EXTRA_MIC_VOLUME = "mic_volume"
        const val EXTRA_DEVICE_VOLUME = "device_volume"
        const val EXTRA_REDUCE_NOISE = "reduce_noise"

        private const val CHANNEL_ID = "alking_screen_recording"
        private const val NOTIFICATION_ID = 4102
        private const val MIN_FREE_BYTES = 100L * 1024L * 1024L
        private const val TICK_INTERVAL_MS = 1000L
        private const val TEMP_SUFFIX = ".part"
        private const val JOURNAL_SUFFIX = ".idx"
        private const val ABANDONED_TEMP_AGE_MS = 60_000L
        private const val SYNC_EVERY_TICKS = 5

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

        /** True only while the active session is really capturing the microphone. */
        @Volatile
        var currentHasMicrophone: Boolean = false
            private set

        /** True only while the active session is really capturing device playback. */
        @Volatile
        var currentHasInternalAudio: Boolean = false
            private set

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

        /** Shared by the app UI and the Quick Settings tile so both honour the same settings. */
        fun buildStartIntent(context: Context, resultCode: Int, resultData: Intent, settings: JSONObject): Intent =
            Intent(context, ScreenRecordForegroundService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_RESULT_CODE, resultCode)
                putExtra(EXTRA_RESULT_DATA, resultData)
                putExtra(EXTRA_RESOLUTION, settings.optString("resolution", "1080p"))
                putExtra(EXTRA_FPS, settings.optInt("fps", 30))
                putExtra(EXTRA_QUALITY, settings.optString("quality", "high"))
                putExtra(EXTRA_INCLUDE_MIC, settings.optBoolean("includeMicrophone", false))
                putExtra(EXTRA_INCLUDE_INTERNAL, settings.optBoolean("includeInternalAudio", false))
                putExtra(EXTRA_SAVE_TO_GALLERY, settings.optBoolean("saveToGallery", true))
                putExtra(EXTRA_KEEP_APP_COPY, settings.optBoolean("keepAppCopy", true))
                putExtra(EXTRA_MAX_DURATION_MS, settings.optInt("maxDurationMinutes", 0) * 60_000L)
                putExtra(EXTRA_STOP_ON_SHAKE, settings.optBoolean("stopOnShake", false))
                putExtra(EXTRA_STOP_ON_SCREEN_OFF, settings.optBoolean("stopOnScreenOff", false))
                putExtra(EXTRA_FLOATING_CONTROLS, settings.optBoolean("floatingControls", false))
                putExtra(EXTRA_CAMERA_BUBBLE, settings.optBoolean("cameraBubble", false))
                putExtra(EXTRA_ORIENTATION, settings.optString("orientation", "auto"))
                putExtra(EXTRA_MIC_VOLUME, settings.optInt("microphoneVolume", 100))
                putExtra(EXTRA_DEVICE_VOLUME, settings.optInt("deviceVolume", 100))
                putExtra(EXTRA_REDUCE_NOISE, settings.optBoolean("noiseReduction", true))
            }

        @Volatile
        private var stateObserver: (() -> Unit)? = null

        /** For the floating panel. Unlike the plugin's listener, it works while the app UI is closed. */
        internal fun setStateObserver(observer: (() -> Unit)?) {
            stateObserver = observer
        }

        private fun updateStateSnapshot(state: String, elapsedMs: Long, recordedBytes: Long) {
            synchronized(companionLock) {
                currentState = state
                lastElapsedMs = elapsedMs
                lastRecordedBytes = recordedBytes
            }
            stateObserver?.invoke()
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

        /** The file being recorded right now, so clean-up never touches it. */
        @Volatile
        private var activeTempFile: File? = null

        /**
         * Finishes recordings that a crash or an empty battery cut off, and removes incomplete
         * files that hold nothing playable. Never deletes a finished `.mp4`. Returns the ids of
         * the recovered recordings. Reads whole journals, so call it off the main thread.
         */
        @Synchronized
        fun recoverInterruptedRecordings(recordingsDir: File): List<String> {
            val recovered = ArrayList<String>()
            for (file in recordingsDir.listFiles().orEmpty()) {
                val active = activeTempFile
                if (!file.isFile || (active != null && file.name.startsWith(active.name.removeSuffix(TEMP_SUFFIX)))) continue
                val name = file.name.lowercase()
                val isTemp = name.endsWith(TEMP_SUFFIX) || name.endsWith(".tmp") || name.endsWith(".partial")
                val isLooseJournal = name.endsWith(JOURNAL_SUFFIX) &&
                    !File(file.path.removeSuffix(JOURNAL_SUFFIX) + TEMP_SUFFIX).exists()
                if (!isTemp && !isLooseJournal) continue
                if (currentState != "idle" && System.currentTimeMillis() - file.lastModified() < ABANDONED_TEMP_AGE_MS) continue
                val journal = File(file.path.removeSuffix(TEMP_SUFFIX) + JOURNAL_SUFFIX)
                val target = File(file.path.removeSuffix(TEMP_SUFFIX))
                try {
                    if (isTemp && !target.exists() && CrashSafeMp4Writer.recover(file, journal) && file.renameTo(target)) {
                        recovered.add(target.nameWithoutExtension)
                        continue
                    }
                } catch (_: Exception) {
                    // For example no space for the index. The journal is still there, so try again next time.
                    if (journal.exists()) continue
                }
                file.delete()
                if (isTemp) journal.delete()
            }
            return recovered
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
    private var includeInternal: Boolean = false
    private var saveToGallery: Boolean = false
    private var keepAppCopy: Boolean = true
    @Volatile
    private var maxDurationMs: Long = 0L
    @Volatile
    private var encoder: ScreenCaptureEncoder? = null
    private var ticks = 0
    private val controls by lazy {
        SessionControls(this) { reason -> stopRecordingAndSelf(reason) }
    }
    /** Gallery copies in progress; the service must stay foreground until they finish. Main thread only. */
    private var pendingGallerySaves = 0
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
                if (maxDurationMs > 0L && elapsed >= maxDurationMs) {
                    handler.post { stopRecordingAndSelf("Maximum recording duration reached.") }
                    return
                }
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
                ticks += 1
                if (ticks % SYNC_EVERY_TICKS == 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) encoder?.sync()
                monitorHandler?.postDelayed(this, TICK_INTERVAL_MS)
            }
        }
    }

    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) {}
        override fun onDisplayRemoved(displayId: Int) {}
        override fun onDisplayChanged(displayId: Int) {
            controls.onRotationChanged()
            val newRotation = readDisplayRotation()
            if (newRotation != lastRotation) {
                lastRotation = newRotation
                // VirtualDisplay AUTO_MIRROR adapts the captured frame to the rotated surface.
                updateNotification(
                    getString(if (currentState == "paused") R.string.panel_paused else R.string.panel_recording),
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
                    finishIfIdle()
                } else {
                    stopRecordingAndSelf(null)
                }
            }
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Preserve active user recording when app task is swiped away, but shut down cleanly if idle.
        finishIfIdle()
        super.onTaskRemoved(rootIntent)
    }

    private fun finishIfIdle() {
        if (currentState != "idle" || isStarting.get() || isStopping.get() || pendingGallerySaves > 0) return
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        } catch (_: Exception) {
        }
        stopSelf()
    }

    private fun copyToGallery(file: File) {
        val deleteAppCopy = !keepAppCopy
        pendingGallerySaves += 1
        updateNotification(getString(R.string.recording_to_gallery), showActions = false)
        Thread({
            val id = file.nameWithoutExtension
            val saved = RecordingGallery.save(this, file)
            val deleted = saved && deleteAppCopy && file.delete()
            if (deleted) RecorderStore.remove(this, id)
            handler.post {
                pendingGallerySaves -= 1
                currentEventListener()?.onGallerySaved(id, saved, deleted)
                finishIfIdle()
            }
        }, "AlkingGallerySave").start()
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
        micRequestedAndPermitted: Boolean,
        cameraRequestedAndPermitted: Boolean
    ): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
                (micRequestedAndPermitted || cameraRequestedAndPermitted)
            ) {
                var types = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
                if (micRequestedAndPermitted) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                if (cameraRequestedAndPermitted) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
                return try {
                    startForeground(NOTIFICATION_ID, notification, types)
                    micRequestedAndPermitted
                } catch (_: SecurityException) {
                    // Android 14+ may deny these foreground types if app was backgrounded before start.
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
            updateStateSnapshot("idle", 0L, 0L)
            saveToGallery = intent.getBooleanExtra(EXTRA_SAVE_TO_GALLERY, true)
            keepAppCopy = intent.getBooleanExtra(EXTRA_KEEP_APP_COPY, true)
            maxDurationMs = intent.getLongExtra(EXTRA_MAX_DURATION_MS, 0L)
            val requestedInternal = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                intent.getBooleanExtra(EXTRA_INCLUDE_INTERNAL, false)
            val requestedMic = intent.getBooleanExtra(EXTRA_INCLUDE_MIC, false)
            val hasRecordAudioPerm = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            includeMic = requestedMic && hasRecordAudioPerm
            includeInternal = requestedInternal && hasRecordAudioPerm
            if ((requestedMic || requestedInternal) && !hasRecordAudioPerm) {
                currentEventListener()?.onAudioWarning("Microphone permission missing — continuing with video only.")
            }

            ensureNotificationChannel()
            val notification = buildNotification(getString(R.string.panel_recording), isPaused = false)
            val wantsCamera = intent.getBooleanExtra(EXTRA_CAMERA_BUBBLE, false) && SessionControls.canUseCamera(this)
            val micFgsPermitted =
                startForegroundWithCapabilities(notification, includeMic || includeInternal, wantsCamera)
            if ((includeMic || includeInternal) && !micFgsPermitted) {
                includeMic = false
                includeInternal = false
                currentEventListener()?.onAudioWarning("Microphone foreground capture blocked by system — continuing with video only.")
            }

            val recordingsDir = File(getExternalFilesDir(null), "AlkingRecordings").apply { mkdirs() }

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

            FloatingPanelService.hideBeforeCapture()
            val (screenW, screenH, densityDpi) = readDisplayMetrics()
            targetDensityDpi = densityDpi
            lastRotation = readDisplayRotation()

            displayManager = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
            displayManager?.registerDisplayListener(displayListener, handler)

            val resolution = intent.getStringExtra(EXTRA_RESOLUTION) ?: "1080p"
            val (frameW, frameH) =
                orientedSize(screenW, screenH, intent.getStringExtra(EXTRA_ORIENTATION) ?: "auto")
            val (scaledW, scaledH) = computeScaledDimensions(frameW, frameH, resolution)
            targetWidth = scaledW
            targetHeight = scaledH
            targetFps = intent.getIntExtra(EXTRA_FPS, 30).coerceIn(15, 60)
            val quality = intent.getStringExtra(EXTRA_QUALITY) ?: "high"
            val bitrate = computeBitrate(resolution, targetFps, quality)

            val baseName = "alking_screen_${System.currentTimeMillis()}"
            val tempFile = File(recordingsDir, "$baseName.mp4$TEMP_SUFFIX")
            val finalFile = File(recordingsDir, "$baseName.mp4")
            val journal = File(recordingsDir, "$baseName.mp4$JOURNAL_SUFFIX")
            activeTempFile = tempFile
            tempOutputFile = tempFile
            finalOutputFile = finalFile

            var started = false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                fun attempt(device: Boolean): Boolean {
                    val sources = CaptureAudio(
                        device = device,
                        microphone = includeMic,
                        deviceGain = intent.getIntExtra(EXTRA_DEVICE_VOLUME, 100).coerceIn(0, 200) / 100f,
                        microphoneGain = intent.getIntExtra(EXTRA_MIC_VOLUME, 100).coerceIn(0, 200) / 100f,
                        reduceNoise = intent.getBooleanExtra(EXTRA_REDUCE_NOISE, true)
                    )
                    val ok = tryStartEncoder(projection, tempFile, journal, bitrate, sources)
                    if (!ok) {
                        tempFile.delete()
                        journal.delete()
                    }
                    return ok
                }
                started = attempt(includeInternal)
                if (!started && includeInternal) {
                    currentEventListener()?.onAudioWarning("Device audio unavailable — continuing without it.")
                    includeInternal = false
                    started = attempt(false)
                }
            }
            if (!started) {
                started = tryPrepareAndStart(projection, tempFile, bitrate, useMicrophone = includeMic)
            }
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

            ticks = 0
            startedAtMs = System.currentTimeMillis()
            pausedAtMs = 0L
            accumulatedPausedMs = 0L
            currentHasMicrophone = includeMic
            currentHasInternalAudio = includeInternal
            updateStateSnapshot("recording", 0L, 0L)
            currentEventListener()?.onStateChanged("recording", 0L, 0L)
            startMonitorThread()
            monitorHandler?.postDelayed(tickRunnable, TICK_INTERVAL_MS)
            controls.start(
                stopOnShake = intent.getBooleanExtra(EXTRA_STOP_ON_SHAKE, false),
                stopOnScreenOff = intent.getBooleanExtra(EXTRA_STOP_ON_SCREEN_OFF, false),
                camera = wantsCamera
            )
            // Usually already running; a recording started from the tile can be the first to need it.
            if (intent.getBooleanExtra(EXTRA_FLOATING_CONTROLS, false)) FloatingPanelService.sync(this)
        } catch (ex: Exception) {
            stopRecordingAndSelf("Failed to start recording: ${ex.message ?: "unexpected error"}")
        } finally {
            isStarting.set(false)
        }
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun tryStartEncoder(
        projection: MediaProjection,
        file: File,
        journal: File,
        bitrate: Int,
        sources: CaptureAudio
    ): Boolean {
        val candidate = ScreenCaptureEncoder(file, journal, sources) {
            handler.post { stopRecordingAndSelf("Encoder error during recording.") }
        }
        return try {
            candidate.prepare(targetWidth, targetHeight, targetFps, bitrate, projection)
            attachDisplay(projection, candidate.surface)
            candidate.start()
            if (includeMic && !candidate.hasMicrophone) {
                includeMic = false
                currentEventListener()?.onAudioWarning("Microphone unavailable — recording device audio only.")
            }
            encoder = candidate
            true
        } catch (_: Exception) {
            detachDisplay()
            candidate.release()
            false
        }
    }

    /** Android 14+ allows one createVirtualDisplay() per MediaProjection, so a retry reuses it. */
    private fun attachDisplay(projection: MediaProjection, surface: Surface) {
        val existingDisplay = virtualDisplay
        if (existingDisplay != null) {
            existingDisplay.surface = surface
            return
        }
        virtualDisplay = projection.createVirtualDisplay(
            "AlkingScreenCapture",
            targetWidth,
            targetHeight,
            targetDensityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            surface,
            null,
            handler
        )
    }

    private fun detachDisplay() {
        try {
            virtualDisplay?.surface = null
        } catch (_: Exception) {
        }
    }

    private fun tryPrepareAndStart(
        projection: MediaProjection,
        file: File,
        bitrate: Int,
        useMicrophone: Boolean
    ): Boolean {
        var recorder: MediaRecorder? = null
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

            attachDisplay(projection, recorder.surface)

            recorder.start()
            mediaRecorder = recorder
            true
        } catch (_: Exception) {
            detachDisplay()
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
        finishIfIdle()
    }

    private fun pauseCapture() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || isStopping.get() || currentState != "recording") return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) encoder?.pause()
            mediaRecorder?.pause()
            pausedAtMs = System.currentTimeMillis()
            val elapsed = computeElapsedMs()
            val bytes = safeFileLength(tempOutputFile)
            updateStateSnapshot("paused", elapsed, bytes)
            updateNotification(getString(R.string.panel_paused), isPaused = true)
            currentEventListener()?.onStateChanged("paused", elapsed, bytes)
        } catch (_: Exception) {
            currentEventListener()?.onAudioWarning("Unable to pause recording on this device.")
        }
    }

    private fun resumeCapture() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || isStopping.get() || currentState != "paused") return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) encoder?.resume()
            mediaRecorder?.resume()
            if (pausedAtMs > 0L) {
                accumulatedPausedMs += (System.currentTimeMillis() - pausedAtMs).coerceAtLeast(0L)
                pausedAtMs = 0L
            }
            val elapsed = computeElapsedMs()
            val bytes = safeFileLength(tempOutputFile)
            updateStateSnapshot("recording", elapsed, bytes)
            updateNotification(getString(R.string.panel_recording), isPaused = false)
            currentEventListener()?.onStateChanged("recording", elapsed, bytes)
        } catch (_: Exception) {
            currentEventListener()?.onAudioWarning("Unable to resume recording on this device.")
        }
    }

    private fun stopRecordingAndSelf(interruptionReason: String?) {
        if (!isStopping.compareAndSet(false, true)) {
            return
        }

        controls.release()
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                encoder?.stop()
            } catch (ex: Exception) {
                stopError = "Recording finalization failed: ${ex.message ?: "interrupted"}"
            }
            encoder = null
        }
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
        var finalizedFile: File? = null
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
                        val id = targetFinalFile.nameWithoutExtension
                        val audioSource = when {
                            includeInternal && includeMic -> "both"
                            includeInternal -> "internal"
                            includeMic -> "microphone"
                            else -> "none"
                        }
                        RecorderStore.update(this, id, "audio", audioSource)
                        val meta = JSObject().apply {
                            put("id", id)
                            put("uri", targetFinalFile.toURI().toString())
                            put("title", RecorderStore.titleOf(this@ScreenRecordForegroundService, targetFinalFile))
                            put("durationMs", durationMs)
                            put("sizeBytes", targetFinalFile.length())
                            put("width", width)
                            put("height", height)
                            put("fps", targetFps)
                            put("mimeType", "video/mp4")
                            put("hasMicrophone", includeMic)
                            put("hasInternalAudio", includeInternal)
                            put("hasAudioTrack", includeMic || includeInternal)
                            put("audioSource", audioSource)
                            put("createdAt", targetFinalFile.lastModified())
                        }
                        finalizedMeta = meta
                        finalizedFile = targetFinalFile
                        currentEventListener()?.onRecordingComplete(meta)
                    } else {
                        stopError = "Unable to finalize recording file on storage."
                        try {
                            if (tempFile.exists()) tempFile.delete()
                        } catch (_: Exception) {
                        }
                    }
                } else if (!File(tempFile.path.removeSuffix(TEMP_SUFFIX) + JOURNAL_SUFFIX).exists()) {
                    // With a journal the next look at the library recovers the recording instead.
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

        activeTempFile = null
        val callback = consumeStopCompletionListener()
        currentHasMicrophone = false
        currentHasInternalAudio = false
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
        if (finalizedFile != null && saveToGallery) copyToGallery(finalizedFile)
        finishIfIdle()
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
                getString(R.string.tile_record),
                NotificationManager.IMPORTANCE_LOW
            )
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }

    private fun updateNotification(text: String, isPaused: Boolean = false, showActions: Boolean = true) {
        try {
            val manager = getSystemService(NotificationManager::class.java)
            manager.notify(NOTIFICATION_ID, buildNotification(text, isPaused, showActions))
        } catch (_: Exception) {
        }
    }

    private fun buildNotification(text: String, isPaused: Boolean, showActions: Boolean = true): Notification {
        val stopIntent = Intent(this, ScreenRecordForegroundService::class.java).apply { action = ACTION_STOP }
        val stopPending = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(text)
            .setOngoing(true)
            .setSmallIcon(R.drawable.ic_tile_record)
        if (!showActions) return builder.build()
        builder.addAction(0, getString(R.string.control_stop), stopPending)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val toggleAction = if (isPaused) ACTION_RESUME else ACTION_PAUSE
            val toggleLabel = getString(if (isPaused) R.string.control_resume else R.string.control_pause)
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

/** One video has one frame shape, so the user can pick the shape of the app they are about to open. */
internal fun orientedSize(width: Int, height: Int, orientation: String): Pair<Int, Int> {
    val swap = (orientation == "landscape" && width < height) || (orientation == "portrait" && width > height)
    return if (swap) Pair(height, width) else Pair(width, height)
}

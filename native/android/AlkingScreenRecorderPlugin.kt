package com.alking.cameraai.recorder

import android.Manifest
import android.app.Activity
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.media.audiofx.NoiseSuppressor
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.StatFs
import android.provider.Settings
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.alking.cameraai.R
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URLDecoder
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONArray
import org.json.JSONException

/**
 * Capacitor Android plugin connecting the dedicated Alking Screen Recorder UI
 * to MediaProjection + ScreenRecordForegroundService.
 *
 * Security & finalization guarantees (Phase 1.2 + Phase 2):
 *  - All recording IDs are validated against SAFE_RECORDING_ID_REGEX and
 *    canonicalized inside AlkingRecordings/ (rejects traversal, encoded
 *    traversal, absolute paths, and symbolic links).
 *  - Prevents duplicate startRecording()/stopRecording() calls safely.
 *  - Exposes live elapsedMs/recordedBytes on getCapabilities() for Activity recreation sync.
 *  - Excludes `.part`/`.tmp` incomplete capture files and zero-byte files from listRecordings().
 *  - stopRecording() waits for MediaRecorder.stop(), atomic rename, resource release,
 *    and finalized file verification before resolving (bounded 8s timeout).
 *  - shareRecording() grants temporary read permission via FileProvider + ClipData.
 */
internal object RecordingPathValidator {
    private val SAFE_RECORDING_ID_REGEX = Regex("^[a-zA-Z0-9_-]{1,80}$")

    fun isSafeRecordingId(rawId: String?): Boolean {
        if (rawId.isNullOrBlank()) return false

        // Defense-in-depth: reject if URL-decoding alters the identifier or reveals traversal.
        val decoded = try {
            URLDecoder.decode(rawId, "UTF-8")
        } catch (_: Exception) {
            return false
        }
        if (decoded != rawId) return false
        if (!SAFE_RECORDING_ID_REGEX.matches(rawId)) return false
        if (rawId.contains("..") || rawId.contains('/') || rawId.contains('\\') || rawId.contains('\u0000')) {
            return false
        }
        return true
    }

    private fun isSymbolicLinkCompat(file: File): Boolean {
        return try {
            val stat = Os.lstat(file.path)
            OsConstants.S_ISLNK(stat.st_mode)
        } catch (_: ErrnoException) {
            false
        } catch (_: LinkageError) {
            // Host JVM unit tests without Android framework classes fall back to canonical path checks.
            false
        } catch (_: Exception) {
            false
        }
    }

    fun resolveRecordingFileInDir(baseDir: File, rawId: String?): File? {
        if (!isSafeRecordingId(rawId)) return null
        val safeId = rawId!!

        return try {
            val canonicalBase = baseDir.canonicalFile
            val candidate = File(canonicalBase, "$safeId.mp4")

            if (isSymbolicLinkCompat(candidate)) return null

            val canonicalCandidate = candidate.canonicalFile
            if (canonicalCandidate.path != candidate.path) return null

            val canonicalParent = canonicalCandidate.parentFile?.canonicalFile ?: return null
            if (canonicalParent != canonicalBase) return null

            val basePrefix = if (canonicalBase.path.endsWith(File.separator)) {
                canonicalBase.path
            } else {
                "${canonicalBase.path}${File.separator}"
            }
            if (!canonicalCandidate.path.startsWith(basePrefix)) return null
            if (canonicalCandidate.name != "$safeId.mp4") return null

            canonicalCandidate
        } catch (_: Exception) {
            null
        }
    }
}

@CapacitorPlugin(
    name = "AlkingScreenRecorder",
    permissions = [
        Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone"),
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications"),
        Permission(strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE], alias = "storage"),
        Permission(strings = [Manifest.permission.CAMERA], alias = "camera")
    ]
)
class AlkingScreenRecorderPlugin : Plugin() {

    companion object {
        private const val STOP_TIMEOUT_MS = 8_000L
        private const val MAX_THUMBNAIL_LIST_COUNT = 24
        private const val MAX_THUMBNAIL_BASE64_CHARS = 48_000
        private const val MAX_TITLE_CHARS = 80
        private const val MIN_TRIM_MS = 500L
        private val CAPTION_LANGUAGES = setOf("ar", "de", "en")
        private const val TRASH_RETENTION_MS = 30L * 24L * 60L * 60L * 1000L
    }

    private val startLock = Any()
    private var pendingStartCall: PluginCall? = null
    private val stopLock = Any()
    private var pendingStopCall: PluginCall? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var stopTimeoutRunnable: Runnable? = null
    private val isUpdating = AtomicBoolean(false)
    @Volatile
    private var cancelTranscription = false
    private val ioExecutor: ExecutorService = Executors.newSingleThreadExecutor()

    override fun load() {
        super.load()
        EditWork.listener = { state, percent, title -> notifyEdit(state, percent, title) }
        ScreenRecordForegroundService.setEventListener(object : ScreenRecordForegroundService.EventListener {
            override fun onStateChanged(state: String, elapsedMs: Long, recordedBytes: Long) {
                val payload = JSObject().apply {
                    put("state", state)
                    put("elapsedMs", elapsedMs)
                    put("recordedBytes", recordedBytes)
                    put("hasMicrophone", ScreenRecordForegroundService.currentHasMicrophone)
                    put("hasInternalAudio", ScreenRecordForegroundService.currentHasInternalAudio)
                }
                mainHandler.post { notifyListeners("stateChange", payload) }
            }

            override fun onRecordingComplete(fileMeta: JSObject) {
                val fileId = fileMeta.getString("id")
                val safeFile = resolveRecordingFile(fileId)
                runOnIoExecutor {
                    val enriched = JSObject(fileMeta.toString())
                    if (safeFile != null && safeFile.exists() && safeFile.length() > 0L) {
                        extractThumbnailDataUrl(safeFile)?.let { thumb ->
                            enriched.put("thumbnailDataUrl", thumb)
                        }
                    }
                    mainHandler.post {
                        notifyListeners("recordingComplete", JSObject().put("file", enriched))
                    }
                }
            }

            override fun onInterrupted(reason: String) {
                mainHandler.post {
                    notifyListeners("interruption", JSObject().put("reason", reason))
                }
            }

            override fun onLowStorage(availableBytes: Long) {
                mainHandler.post {
                    notifyListeners("lowStorage", JSObject().put("availableBytes", availableBytes))
                }
            }

            override fun onGallerySaved(id: String, saved: Boolean, appCopyDeleted: Boolean) {
                val payload = JSObject().put("id", id).put("saved", saved).put("appCopyDeleted", appCopyDeleted)
                mainHandler.post { notifyListeners("gallerySaved", payload) }
            }

            override fun onAudioWarning(message: String) {
                mainHandler.post {
                    notifyListeners("audioWarning", JSObject().put("message", message))
                }
            }
        })
    }

    override fun handleOnDestroy() {
        ScreenRecordForegroundService.setEventListener(null)
        EditWork.listener = null
        VoiceoverRecorder.cancel(context)
        ScreenRecordForegroundService.setStopCompletionListener(null)
        synchronized(startLock) {
            pendingStartCall = null
        }
        synchronized(stopLock) {
            stopTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
            stopTimeoutRunnable = null
            pendingStopCall = null
        }
        ioExecutor.shutdownNow()
        super.handleOnDestroy()
    }

    private fun editPayload(state: String, percent: Int, title: Int) = JSObject()
        .put("state", state)
        .put("percent", percent)
        .put("kind", if (title == R.string.edit_captions) "captions" else "video")

    private fun notifyEdit(state: String, percent: Int, title: Int) {
        mainHandler.post { notifyListeners("editProgress", editPayload(state, percent, title)) }
    }

    /** Editing and recording would compete for the same hardware encoder. */
    private fun isBusy() = EditWork.isActive || ScreenRecordForegroundService.currentState != "idle"

    @PluginMethod
    fun getCapabilities(call: PluginCall) {
        val recordingsDir = getRecordingsDirectory()
        val availableBytes = try {
            StatFs(recordingsDir.absolutePath).availableBytes
        } catch (_: Exception) {
            null
        }
        val snapshot = ScreenRecordForegroundService.getStateSnapshot()
        val result = JSObject().apply {
            put("platform", "android")
            put("engine", "android_media_projection")
            put("supportsPauseResume", Build.VERSION.SDK_INT >= Build.VERSION_CODES.N)
            put("supportsInternalAudio", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            put("availableStorageBytes", availableBytes)
            put("appVersion", context.packageManager.getPackageInfo(context.packageName, 0).versionName)
            put("supportsNoiseReduction", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && NoiseSuppressor.isAvailable())
            if (EditWork.isActive) put("edit", editPayload("running", EditWork.percent, EditWork.title))
            put("batteryUnrestricted", isBatteryUnrestricted())
            put("canDrawOverlays", Settings.canDrawOverlays(context))
            put("activeState", snapshot.state)
            put("elapsedMs", snapshot.elapsedMs)
            put("recordedBytes", snapshot.recordedBytes)
            put("hasMicrophone", ScreenRecordForegroundService.currentHasMicrophone)
            put("hasInternalAudio", ScreenRecordForegroundService.currentHasInternalAudio)
        }
        call.resolve(result)
    }

    @PluginMethod
    fun requestMicrophonePermission(call: PluginCall) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        requestPermissionForAlias("microphone", call, "microphonePermissionCallback")
    }

    @PermissionCallback
    private fun microphonePermissionCallback(call: PluginCall) {
        val granted = getPermissionState("microphone") == PermissionState.GRANTED
        call.resolve(JSObject().put("granted", granted))
    }

    @PluginMethod
    fun startRecording(call: PluginCall) {
        if (ScreenRecordForegroundService.currentState != "idle") {
            call.reject("A recording session is already active.", "already_recording")
            return
        }

        if (EditWork.isActive) {
            call.reject("Finish or cancel the video processing first.", "edit_busy")
            return
        }

        synchronized(startLock) {
            if (pendingStartCall != null) {
                call.reject("A recording start request is already in progress.", "already_recording")
                return
            }
            pendingStartCall = call
        }

        val includeMic = call.getBoolean("includeMicrophone", false) ?: false
        if (includeMic && !hasAudioPermission()) {
            synchronized(startLock) { pendingStartCall = null }
            call.reject("Microphone permission is required before enabling mic audio.", "mic_permission_denied")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissionForAlias("notifications", call, "notificationPermissionCallback")
            return
        }

        // Before Android 10 the gallery copy needs storage access; ask once, then record either way.
        if (call.getBoolean("saveToGallery", true) == true &&
            !RecordingGallery.hasPermission(context) &&
            getPermissionState("storage") == PermissionState.PROMPT
        ) {
            requestPermissionForAlias("storage", call, "startStoragePermissionCallback")
            return
        }

        launchSystemCaptureConsent(call)
    }

    @PermissionCallback
    private fun startStoragePermissionCallback(call: PluginCall) {
        launchSystemCaptureConsent(call)
    }

    /** Mirrors UI settings natively for the Quick Settings tile and the floating panel. */
    @PluginMethod
    fun saveSettings(call: PluginCall) {
        RecorderStore.saveSettings(context, call.data)
        FloatingPanelService.sync(context)
        call.resolve()
    }

    @PluginMethod
    fun saveToGallery(call: PluginCall) {
        if (!RecordingGallery.hasPermission(context)) {
            requestPermissionForAlias("storage", call, "galleryPermissionCallback")
            return
        }
        copyToGallery(call)
    }

    @PermissionCallback
    private fun galleryPermissionCallback(call: PluginCall) {
        copyToGallery(call)
    }

    private fun copyToGallery(call: PluginCall) = withRecordingFile(call) { file ->
        val saved = RecordingGallery.save(context, file)
        mainHandler.post { call.resolve(JSObject().put("saved", saved)) }
    }

    @PluginMethod
    fun renameRecording(call: PluginCall) = withRecordingFile(call) { file ->
        val title = call.getString("title").orEmpty().trim().take(MAX_TITLE_CHARS)
        if (title.isEmpty()) {
            call.reject("A title is required.", "invalid_title")
        } else {
            RecorderStore.update(context, file.nameWithoutExtension, "title", title)
            call.resolve(JSObject().put("title", title))
        }
    }

    /** Writes the selected range as a new recording; the original is never modified. */
    @PluginMethod
    fun trimRecording(call: PluginCall) = withRecordingFile(call) { source ->
        val startMs = call.data.optLong("startMs", -1L)
        val endMs = call.data.optLong("endMs", -1L)
        if (startMs < 0L || endMs - startMs < MIN_TRIM_MS) {
            call.reject("The selected range is too short.", "trim_failed")
            return@withRecordingFile
        }
        // The cache directory is on the same volume and is not swept by the .part cleanup.
        val temp = File(context.externalCacheDir, "trim_${System.currentTimeMillis()}.mp4")
        try {
            val free = StatFs(source.parent).availableBytes
            check(free > source.length()) { "Not enough storage" }
            RecordingTrimmer.trim(source, temp, startMs * 1000L, endMs * 1000L)
            val target = File(source.parentFile, "alking_screen_${System.currentTimeMillis()}.mp4")
            check(temp.renameTo(target))
            val sourceEntry = RecorderStore.entry(context, source.nameWithoutExtension)
            val id = target.nameWithoutExtension
            RecorderStore.update(context, id, "audio", sourceEntry.optString("audio"))
            RecorderStore.update(context, id, "title", "${RecorderStore.titleOf(context, source).take(MAX_TITLE_CHARS - 4)} ✂")
            val meta = inspectVideoFile(target)
            mainHandler.post { call.resolve(JSObject().put("file", meta)) }
        } catch (_: Exception) {
            temp.delete()
            call.reject("Unable to trim this recording.", "trim_failed")
        }
    }

    private fun withRecordingFile(
        call: PluginCall,
        directory: File = getRecordingsDirectory(),
        action: (File) -> Unit
    ) {
        val file = RecordingPathValidator.resolveRecordingFileInDir(directory, call.getString("id"))
        if (file == null || !file.isFile) {
            call.reject("Invalid recording identifier.", "invalid_recording_id")
            return
        }
        if (!runOnIoExecutor { action(file) }) {
            call.reject("Recorder plugin is shutting down.", "storage_error")
        }
    }

    @PermissionCallback
    private fun notificationPermissionCallback(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            mainHandler.post {
                notifyListeners(
                    "audioWarning",
                    JSObject().put("message", "Notification permission denied; recording status notification may be hidden.")
                )
            }
        }
        launchSystemCaptureConsent(call)
    }

    private fun launchSystemCaptureConsent(call: PluginCall) {
        try {
            val projectionManager = context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            startActivityForResult(call, projectionManager.createScreenCaptureIntent(), "mediaProjectionResult")
        } catch (_: Exception) {
            synchronized(startLock) { pendingStartCall = null }
            call.reject("Unable to open screen capture consent dialog.", "encoder_error")
        }
    }

    @ActivityCallback
    private fun mediaProjectionResult(call: PluginCall?, result: ActivityResult) {
        val activeCall = synchronized(startLock) {
            val pending = pendingStartCall
            pendingStartCall = null
            call ?: pending
        } ?: return

        val resultData = result.data
        if (result.resultCode != Activity.RESULT_OK || resultData == null) {
            activeCall.reject("User cancelled screen capture consent.", "consent_cancelled")
            return
        }

        val serviceIntent = ScreenRecordForegroundService.buildStartIntent(
            context, result.resultCode, resultData, activeCall.data
        )

        try {
            ContextCompat.startForegroundService(context, serviceIntent)
            activeCall.resolve(JSObject().put("started", true))
        } catch (_: Exception) {
            activeCall.reject("Unable to start the screen recording service.", "encoder_error")
        }
    }

    @PluginMethod
    fun pauseRecording(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || ScreenRecordForegroundService.currentState != "recording") {
            call.resolve(JSObject().put("paused", false))
            return
        }
        val sent = sendServiceAction(ScreenRecordForegroundService.ACTION_PAUSE)
        call.resolve(JSObject().put("paused", sent))
    }

    @PluginMethod
    fun resumeRecording(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || ScreenRecordForegroundService.currentState != "paused") {
            call.resolve(JSObject().put("resumed", false))
            return
        }
        val sent = sendServiceAction(ScreenRecordForegroundService.ACTION_RESUME)
        call.resolve(JSObject().put("resumed", sent))
    }

    @PluginMethod
    fun stopRecording(call: PluginCall) {
        val state = ScreenRecordForegroundService.currentState
        if (state == "idle") {
            call.resolve(JSObject().put("file", JSObject.NULL))
            return
        }

        synchronized(stopLock) {
            if (pendingStopCall != null) {
                call.reject("A stop request is already in progress.", "stop_in_progress")
                return
            }
            pendingStopCall = call

            val timeout = Runnable {
                finishPendingStop(null, "Timed out waiting for recording finalization.")
            }
            stopTimeoutRunnable = timeout
            mainHandler.postDelayed(timeout, STOP_TIMEOUT_MS)

            ScreenRecordForegroundService.setStopCompletionListener(
                object : ScreenRecordForegroundService.StopCompletionListener {
                    override fun onStopCompleted(fileMeta: JSObject?, errorMessage: String?) {
                        mainHandler.post {
                            finishPendingStop(fileMeta, errorMessage)
                        }
                    }
                }
            )
        }

        val sent = sendServiceAction(ScreenRecordForegroundService.ACTION_STOP)
        if (!sent) {
            finishPendingStop(null, "Unable to signal the recording service to stop.")
        }
    }

    private fun finishPendingStop(fileMeta: JSObject?, errorMessage: String?) {
        val callToResolve: PluginCall?
        synchronized(stopLock) {
            stopTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
            stopTimeoutRunnable = null
            ScreenRecordForegroundService.setStopCompletionListener(null)
            callToResolve = pendingStopCall
            pendingStopCall = null
        }

        callToResolve ?: return
        if (fileMeta != null) {
            val safeFile = resolveRecordingFile(fileMeta.getString("id"))
            val copyMeta = JSObject(fileMeta.toString())
            val scheduled = runOnIoExecutor {
                if (safeFile != null && safeFile.exists() && safeFile.length() > 0L) {
                    extractThumbnailDataUrl(safeFile)?.let { thumb ->
                        copyMeta.put("thumbnailDataUrl", thumb)
                    }
                }
                mainHandler.post {
                    callToResolve.resolve(JSObject().put("file", copyMeta))
                }
            }
            if (!scheduled) {
                callToResolve.resolve(JSObject().put("file", copyMeta))
            }
        } else if (errorMessage != null) {
            callToResolve.reject(errorMessage, "recording_finalize_failed")
        } else {
            callToResolve.resolve(JSObject().put("file", JSObject.NULL))
        }
    }

    @PluginMethod
    fun listRecordings(call: PluginCall) {
        val dir = getRecordingsDirectory()
        val scheduled = runOnIoExecutor {
            try {
                val recovered = ScreenRecordForegroundService.recoverInterruptedRecordings(dir)
                val files = dir.listFiles { file ->
                    file.isFile &&
                        file.extension.equals("mp4", ignoreCase = true) &&
                        !file.name.endsWith(".part", ignoreCase = true) &&
                        !file.name.endsWith(".tmp", ignoreCase = true) &&
                        file.length() > 0L &&
                        resolveRecordingFile(file.nameWithoutExtension) != null
                }
                    ?.sortedByDescending { it.lastModified() }
                    ?: emptyList()

                val jsonList = JSArray()
                files.forEachIndexed { index, file ->
                    val includeThumbnail = index < MAX_THUMBNAIL_LIST_COUNT
                    jsonList.put(inspectVideoFile(file, includeThumbnail))
                }
                val payload = JSObject().put("files", jsonList).put("recoveredCount", recovered.size)
                mainHandler.post { call.resolve(payload) }
            } catch (_: Exception) {
                mainHandler.post { call.reject("Unable to enumerate recordings.", "storage_error") }
            }
        }
        if (!scheduled) {
            call.reject("Recorder plugin is shutting down.", "storage_error")
        }
    }

    private fun runOnIoExecutor(task: () -> Unit): Boolean {
        if (ioExecutor.isShutdown) return false
        return try {
            ioExecutor.execute(task)
            true
        } catch (_: RejectedExecutionException) {
            false
        }
    }

    /** Moves the recording to the trash, where it stays restorable for 30 days. */
    @PluginMethod
    fun deleteRecording(call: PluginCall) = withRecordingFile(call) { file ->
        val moved = file.renameTo(File(getTrashDirectory(), file.name))
        if (moved) {
            RecorderStore.update(
                context, file.nameWithoutExtension, "deletedAt", System.currentTimeMillis().toString()
            )
        }
        call.resolve(JSObject().put("deleted", moved))
    }

    @PluginMethod
    fun listTrash(call: PluginCall) {
        val scheduled = runOnIoExecutor {
            val files = JSArray()
            val now = System.currentTimeMillis()
            getTrashDirectory().listFiles().orEmpty()
                .filter { it.isFile && it.extension == "mp4" }
                .map { it to deletedAtOf(it) }
                .sortedByDescending { it.second }
                .forEach { (file, deletedAt) ->
                    if (now - deletedAt > TRASH_RETENTION_MS) {
                        purge(file)
                    } else {
                        files.put(inspectVideoFile(file).put("deletedAt", deletedAt))
                    }
                }
            mainHandler.post { call.resolve(JSObject().put("files", files)) }
        }
        if (!scheduled) call.reject("Recorder plugin is shutting down.", "storage_error")
    }

    @PluginMethod
    fun restoreRecording(call: PluginCall) = withRecordingFile(call, getTrashDirectory()) { file ->
        val target = File(getRecordingsDirectory(), file.name)
        val restored = !target.exists() && file.renameTo(target)
        if (restored) RecorderStore.update(context, file.nameWithoutExtension, "deletedAt", "")
        call.resolve(JSObject().put("restored", restored))
    }

    /** Permanent; only ever reaches files that are already in the trash. */
    @PluginMethod
    fun purgeRecording(call: PluginCall) = withRecordingFile(call, getTrashDirectory()) { file ->
        call.resolve(JSObject().put("purged", purge(file)))
    }

    private fun purge(file: File): Boolean {
        val removed = file.delete()
        if (removed) RecorderStore.remove(context, file.nameWithoutExtension)
        return removed
    }

    /** A missing timestamp starts the 30 days now instead of removing the file early. */
    private fun deletedAtOf(file: File): Long {
        val id = file.nameWithoutExtension
        RecorderStore.entry(context, id).optString("deletedAt").toLongOrNull()?.let { return it }
        val now = System.currentTimeMillis()
        RecorderStore.update(context, id, "deletedAt", now.toString())
        return now
    }

    /**
     * Makes a new recording from one or more others. `ids` holds the clips in order; every other
     * field is one optional change, described by EditRequest in types.ts.
     */
    @PluginMethod
    fun editRecording(call: PluginCall) {
        val sources = call.getArray("ids")?.toList<String>().orEmpty().map { resolveRecordingFile(it) }
        val files = sources.filterNotNull().filter { it.isFile }
        if (files.isEmpty() || files.size != sources.size) {
            call.reject("Invalid recording identifier.", "invalid_recording_id")
            return
        }
        fun region(key: String) = call.getObject(key)?.let {
            FrameRegion(
                it.optDouble("left").toFloat(), it.optDouble("top").toFloat(),
                it.optDouble("width").toFloat(), it.optDouble("height").toFloat()
            )
        }
        val voiceover = call.getObject("voiceover")
        val cut = call.getObject("cut")?.let { it.optLong("startMs", 0L)..it.optLong("endMs", 0L) }
        if (cut != null && (cut.first < 0L || cut.last - cut.first < MIN_TRIM_MS)) {
            call.reject("The selected range is too short.", "edit_failed")
            return
        }
        val request = EditSpec(
            shortSide = call.getInt("shortSide"),
            bitrate = call.getInt("bitrate"),
            hidden = region("region"),
            crop = region("crop"),
            captions = call.getArray("captions")?.let(Caption::listFromJson).orEmpty(),
            marks = call.getArray("marks")?.let(Mark::listFromJson).orEmpty(),
            cut = cut,
            speed = call.data.optDouble("speed", 1.0).toFloat().coerceIn(0.25f, 8f),
            voice = if (voiceover == null) null else VoiceoverRecorder.take(context),
            originalVolume = voiceover?.optDouble("originalVolume", 1.0)?.toFloat()?.coerceIn(0f, 1f) ?: 1f
        )
        mainHandler.post {
            if (isBusy()) {
                request.voice?.delete()
                call.reject("Another recording or edit is in progress.", "edit_busy")
                return@post
            }
            val title = call.getString("title").orEmpty()
            EditJob.start(context.applicationContext, files, request, title, getRecordingsDirectory()) { result ->
                request.voice?.delete()
                val file = result.getOrNull()
                if (file == null) {
                    val code = (result.exceptionOrNull() as? EditFailure)?.code ?: "edit_failed"
                    call.reject("Unable to edit this recording.", code)
                } else if (!runOnIoExecutor { call.resolve(JSObject().put("file", inspectVideoFile(file))) }) {
                    // The screen is gone, but the file is in the library.
                    call.resolve(JSObject())
                }
            }
        }
    }

    @PluginMethod
    fun cancelEdit(call: PluginCall) {
        EditWork.cancel()
        call.resolve()
    }

    @PluginMethod
    fun startVoiceover(call: PluginCall) {
        mainHandler.post {
            try {
                check(!isBusy() && hasAudioPermission())
                VoiceoverRecorder.start(context)
                call.resolve()
            } catch (_: Exception) {
                call.reject("The microphone could not be opened.", "mic_unavailable")
            }
        }
    }

    /** With `discard` the sound is thrown away. */
    @PluginMethod
    fun stopVoiceover(call: PluginCall) {
        mainHandler.post {
            if (call.getBoolean("discard", false) == true) {
                VoiceoverRecorder.cancel(context)
                call.resolve(JSObject().put("recorded", false))
            } else {
                call.resolve(JSObject().put("recorded", VoiceoverRecorder.stop(context)))
            }
        }
    }

    @PluginMethod
    fun getCaptions(call: PluginCall) = withRecordingFile(call) { file ->
        val saved = RecorderStore.entry(context, file.nameWithoutExtension).optString("captions")
        val captions = try {
            JSONArray(saved.ifEmpty { "[]" })
        } catch (_: JSONException) {
            JSONArray()
        }
        call.resolve(
            JSObject()
                .put("captions", captions)
                .put("modelReady", SpeechCaptions.isModelReady(context))
                .put("modelBytes", SpeechCaptions.modelBytes)
        )
    }

    @PluginMethod
    fun saveCaptions(call: PluginCall) = withRecordingFile(call) { file ->
        val captions = Caption.listFromJson(call.getArray("captions") ?: JSArray())
        storeCaptions(file, captions)
        call.resolve()
    }

    private fun storeCaptions(file: File, captions: List<Caption>) =
        RecorderStore.update(context, file.nameWithoutExtension, "captions", Caption.listToJson(captions).toString())

    /** Downloads the speech model when needed, then turns speech into captions on the device. */
    @PluginMethod
    fun transcribeRecording(call: PluginCall) {
        val file = resolveRecordingFile(call.getString("id"))
        if (file == null || !file.isFile) {
            call.reject("Invalid recording identifier.", "invalid_recording_id")
            return
        }
        val language = call.getString("language").orEmpty().takeIf { it in CAPTION_LANGUAGES }.orEmpty()
        val app = context.applicationContext
        cancelTranscription = false
        if (ScreenRecordForegroundService.currentState != "idle" ||
            !EditWork.begin(app, R.string.edit_captions) { cancelTranscription = true }
        ) {
            call.reject("Another recording or edit is in progress.", "edit_busy")
            return
        }
        Thread({
            var outcome = EditWork.Outcome.FAILED
            try {
                SpeechCaptions.downloadModel(app, captionProgress("download"))
                val captions = SpeechCaptions.transcribe(
                    app, file, language, { cancelTranscription }, captionProgress("transcribe")
                )
                storeCaptions(file, captions)
                outcome = EditWork.Outcome.DONE
                call.resolve(JSObject().put("captions", Caption.listToJson(captions)))
            } catch (_: Throwable) {
                // Also covers a missing native library on unsupported processors.
                if (cancelTranscription) outcome = EditWork.Outcome.CANCELLED
                call.reject("Unable to create captions.", "captions_failed")
            } finally {
                EditWork.end(app, outcome)
            }
        }, "AlkingCaptions").start()
    }

    private fun captionProgress(stage: String): (Int) -> Unit {
        val app = context.applicationContext
        var last = -1
        return { percent ->
            check(!cancelTranscription) { "Cancelled" }
            if (percent != last) {
                last = percent
                EditWork.progress(app, percent)
                val payload = JSObject().put("stage", stage).put("percent", percent)
                mainHandler.post { notifyListeners("captionProgress", payload) }
            }
        }
    }

    @PluginMethod
    fun cancelCaptions(call: PluginCall) {
        cancelTranscription = true
        call.resolve()
    }

    @PluginMethod
    fun shareCaptions(call: PluginCall) = withRecordingFile(call) { source ->
        val directory = File(context.externalCacheDir, "captions").apply { mkdirs() }
        val name = RecordingGallery.safeFileName(RecorderStore.titleOf(context, source), source.nameWithoutExtension)
        val file = File(directory, "$name.srt")
        file.writeText(call.getString("srt").orEmpty())
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "application/x-subrip"
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newRawUri(name, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        mainHandler.post {
            try {
                activity.startActivity(Intent.createChooser(intent, name))
                call.resolve()
            } catch (_: Exception) {
                call.reject("Unable to share the captions.", "share_failed")
            }
        }
    }

    /** Saves up to ten seconds as an animated GIF in the gallery. */
    @PluginMethod
    fun exportGif(call: PluginCall) = withRecordingFile(call) { source ->
        val startMs = call.data.optLong("startMs", 0L)
        val endMs = call.data.optLong("endMs", 0L)
        val temp = File(context.externalCacheDir, "gif_${System.currentTimeMillis()}.gif")
        try {
            check(startMs >= 0L && endMs - startMs >= MIN_TRIM_MS)
            GifExporter.export(source, temp, startMs, endMs)
            val saved = RecordingGallery.saveGif(context, temp, RecorderStore.titleOf(context, source))
            call.resolve(JSObject().put("saved", saved))
        } catch (_: Exception) {
            call.reject("Unable to create the GIF.", "gif_failed")
        } finally {
            temp.delete()
        }
    }

    /** Downloads, verifies and opens a release in Android's installer. Resolves with a `status`. */
    @PluginMethod
    fun installUpdate(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")
            )
            try {
                startActivityForResult(call, intent, "installPermissionResult")
            } catch (_: ActivityNotFoundException) {
                call.resolve(JSObject().put("status", "permission_denied"))
            }
            return
        }
        downloadUpdate(call)
    }

    @ActivityCallback
    private fun installPermissionResult(call: PluginCall?, result: ActivityResult) {
        call ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            call.resolve(JSObject().put("status", "permission_denied"))
        } else {
            downloadUpdate(call)
        }
    }

    private fun downloadUpdate(call: PluginCall) {
        val url = call.getString("url").orEmpty()
        val sha256 = call.getString("sha256").orEmpty()
        if (!UpdateInstaller.isTrustedRequest(url, sha256)) {
            call.reject("Untrusted update source.", "update_failed")
            return
        }
        if (!isUpdating.compareAndSet(false, true)) {
            call.reject("An update is already downloading.", "update_failed")
            return
        }
        Thread({
            try {
                val apk = UpdateInstaller.download(context, url, sha256) { percent ->
                    mainHandler.post { notifyListeners("updateProgress", JSObject().put("percent", percent)) }
                }
                mainHandler.post {
                    // Installing closes the app, which would cut off a recording or an edit.
                    if (isBusy()) {
                        call.resolve(JSObject().put("status", "busy"))
                        return@post
                    }
                    try {
                        context.startActivity(UpdateInstaller.installIntent(context, apk))
                        call.resolve(JSObject().put("status", "installing"))
                    } catch (_: Exception) {
                        call.reject("Unable to open the installer.", "update_failed")
                    }
                }
            } catch (_: Exception) {
                call.reject("Unable to download the update.", "update_failed")
            } finally {
                isUpdating.set(false)
            }
        }, "AlkingUpdate").start()
    }

    @PluginMethod
    fun requestCameraPermission(call: PluginCall) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            call.resolve(JSObject().put("granted", true))
        } else {
            requestPermissionForAlias("camera", call, "cameraPermissionCallback")
        }
    }

    @PermissionCallback
    private fun cameraPermissionCallback(call: PluginCall) {
        call.resolve(JSObject().put("granted", getPermissionState("camera") == PermissionState.GRANTED))
    }

    @PluginMethod
    fun requestOverlayPermission(call: PluginCall) {
        if (Settings.canDrawOverlays(context)) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
        try {
            startActivityForResult(call, intent, "overlayPermissionResult")
        } catch (_: ActivityNotFoundException) {
            call.resolve(JSObject().put("granted", false))
        }
    }

    @ActivityCallback
    private fun overlayPermissionResult(call: PluginCall?, result: ActivityResult) {
        call?.resolve(JSObject().put("granted", Settings.canDrawOverlays(context)))
    }

    private fun isBatteryUnrestricted(): Boolean =
        (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
            .isIgnoringBatteryOptimizations(context.packageName)

    /** Opens the app's page in the Android settings; the user decides there. */
    @PluginMethod
    fun openBatterySettings(call: PluginCall) {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
        try {
            startActivityForResult(call, intent, "batterySettingsResult")
        } catch (_: ActivityNotFoundException) {
            call.resolve(JSObject().put("unrestricted", isBatteryUnrestricted()))
        }
    }

    @ActivityCallback
    private fun batterySettingsResult(call: PluginCall?, result: ActivityResult) {
        call?.resolve(JSObject().put("unrestricted", isBatteryUnrestricted()))
    }

    /** Asks for the device fingerprint, face, PIN or pattern. */
    @PluginMethod
    fun authenticate(call: PluginCall) {
        val keyguard = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        @Suppress("DEPRECATION")
        val intent = keyguard.createConfirmDeviceCredentialIntent(call.getString("title"), null)
        if (intent == null) {
            call.resolve(JSObject().put("available", false).put("success", false))
            return
        }
        startActivityForResult(call, intent, "authenticationResult")
    }

    @ActivityCallback
    private fun authenticationResult(call: PluginCall?, result: ActivityResult) {
        call?.resolve(JSObject().put("available", true).put("success", result.resultCode == Activity.RESULT_OK))
    }

    @PluginMethod
    fun shareRecording(call: PluginCall) {
        val rawId = call.getString("id")
        val target = resolveRecordingFile(rawId)
            ?: return call.reject("Invalid recording identifier.", "invalid_recording_id")

        if (!target.exists() || !target.isFile || target.length() <= 0L) {
            call.resolve(JSObject().put("shared", false))
            return
        }

        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("Sharing is unavailable without an active screen.", "share_failed")
            return
        }

        try {
            val authority = "${context.packageName}.fileprovider"
            val uri = FileProvider.getUriForFile(context, authority, target)
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "video/mp4"
                putExtra(Intent.EXTRA_STREAM, uri)
                clipData = ClipData.newRawUri("Screen recording", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(shareIntent, "Share screen recording").apply {
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            currentActivity.startActivity(chooser)
            call.resolve(JSObject().put("shared", true))
        } catch (_: ActivityNotFoundException) {
            call.reject("No compatible app is available to share this video.", "share_failed")
        } catch (_: Exception) {
            call.reject("Unable to share the recording file.", "share_failed")
        }
    }

    /** Shares several recordings at once. */
    @PluginMethod
    fun shareRecordings(call: PluginCall) {
        val files = call.getArray("ids")?.toList<String>().orEmpty()
            .mapNotNull { resolveRecordingFile(it) }.filter { it.isFile && it.length() > 0L }
        if (files.isEmpty()) {
            call.reject("Invalid recording identifier.", "invalid_recording_id")
            return
        }
        try {
            val uris = ArrayList(files.map { FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", it) })
            val intent = Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                type = "video/mp4"
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                clipData = ClipData.newRawUri("Screen recordings", uris[0]).apply {
                    uris.drop(1).forEach { addItem(ClipData.Item(it)) }
                }
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.startActivity(Intent.createChooser(intent, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            call.resolve(JSObject().put("shared", true))
        } catch (_: Exception) {
            call.reject("Unable to share the recording file.", "share_failed")
        }
    }

    /**
     * Strictly validates a recording ID and confirms that the canonical file path
     * stays inside the dedicated AlkingRecordings directory (blocking path
     * traversal, URL-encoded traversal, absolute paths, and symbolic links) using
     * Android API 23+ compatible APIs.
     */
    internal fun resolveRecordingFile(rawId: String?): File? {
        return RecordingPathValidator.resolveRecordingFileInDir(getRecordingsDirectory(), rawId)
    }

    private fun inspectVideoFile(file: File, includeThumbnail: Boolean = true): JSObject {
        val fileId = file.nameWithoutExtension
        val audioSource = RecorderStore.entry(context, fileId).optString("audio")
        val obj = JSObject().apply {
            put("id", fileId)
            put("uri", file.toURI().toString())
            put("title", RecorderStore.titleOf(context, file))
            put("savedToGallery", RecordingGallery.isSaved(context, fileId))
            put("sizeBytes", file.length())
            put("mimeType", "video/mp4")
            put("createdAt", file.lastModified())
            put("durationMs", 0)
            put("width", 0)
            put("height", 0)
            put("fps", 30)
            put("hasMicrophone", audioSource == "microphone" || audioSource == "both")
            put("hasInternalAudio", audioSource == "internal" || audioSource == "both")
            put("hasAudioTrack", false)
            put("audioSource", audioSource.ifEmpty { "none" })
        }

        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(file.absolutePath)
            val duration = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
            val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            // Edited portrait clips may be stored sideways with a rotation flag.
            val rotation =
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            val sideways = rotation % 180 != 0
            val hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
            obj.put("durationMs", duration)
            obj.put("width", if (sideways) height else width)
            obj.put("height", if (sideways) width else height)
            obj.put("hasAudioTrack", hasAudio)
            // Recordings made before the source was stored can only say that audio exists.
            if (audioSource.isEmpty()) obj.put("audioSource", if (hasAudio) "unknown" else "none")
            if (includeThumbnail) {
                extractThumbnailDataUrl(retriever)?.let { obj.put("thumbnailDataUrl", it) }
            }
        } catch (_: Exception) {
            // Skip broken metadata cleanly without crashing list enumeration.
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
        return obj
    }

    private fun extractThumbnailDataUrl(file: File): String? {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(file.absolutePath)
            extractThumbnailDataUrl(retriever)
        } catch (_: Exception) {
            null
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
    }

    private fun extractThumbnailDataUrl(retriever: MediaMetadataRetriever): String? {
        val rawFrame = retriever.getFrameAtTime(300_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            ?: return null
        if (rawFrame.width <= 0 || rawFrame.height <= 0) {
            rawFrame.recycle()
            return null
        }
        var scaled: Bitmap? = null
        return try {
            val maxEdge = 280
            val scale = minOf(1f, maxEdge.toFloat() / maxOf(rawFrame.width, rawFrame.height).toFloat())
            scaled = if (scale < 1f) {
                Bitmap.createScaledBitmap(
                    rawFrame,
                    (rawFrame.width * scale).toInt().coerceAtLeast(1),
                    (rawFrame.height * scale).toInt().coerceAtLeast(1),
                    true
                )
            } else {
                rawFrame
            }
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, 68, out)
            val base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            if (base64.length > MAX_THUMBNAIL_BASE64_CHARS) {
                null
            } else {
                "data:image/jpeg;base64,$base64"
            }
        } catch (_: Exception) {
            null
        } finally {
            if (scaled != null && scaled !== rawFrame) {
                scaled.recycle()
            }
            rawFrame.recycle()
        }
    }

    private fun hasAudioPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun sendServiceAction(action: String): Boolean {
        return try {
            val intent = Intent(context, ScreenRecordForegroundService::class.java).apply {
                this.action = action
            }
            context.startService(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun getRecordingsDirectory(): File = appDirectory("AlkingRecordings")

    private fun getTrashDirectory(): File = appDirectory("AlkingTrash")

    private fun appDirectory(name: String): File {
        val dir = File(context.getExternalFilesDir(null), name)
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }
}

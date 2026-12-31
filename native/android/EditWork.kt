package com.alking.cameraai.recorder

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.StatFs
import androidx.annotation.OptIn
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.media3.common.util.UnstableApi
import com.alking.cameraai.R
import java.io.File

/**
 * The one long task the app may run at a time: editing a video or recognising speech. It belongs
 * to the process, not the screen, so it goes on after the user leaves the app.
 */
internal object EditWork {
    enum class Outcome(val label: String) { DONE("done"), FAILED("failed"), CANCELLED("cancelled") }

    @Volatile
    var isActive = false
        private set
    @Volatile
    var percent = 0
        private set
    @Volatile
    var title = 0
        private set
    @Volatile
    private var onCancel: (() -> Unit)? = null

    /** Receives "running" with a percentage, then one outcome. Any thread. */
    @Volatile
    var listener: ((state: String, percent: Int, title: Int) -> Unit)? = null

    /** False when another task is running. Call while the app is visible. */
    fun begin(context: Context, title: Int, onCancel: () -> Unit): Boolean {
        synchronized(this) {
            if (isActive) return false
            isActive = true
        }
        this.title = title
        this.onCancel = onCancel
        percent = 0
        listener?.invoke("running", 0, title)
        try {
            context.startService(Intent(context, EditForegroundService::class.java))
        } catch (_: IllegalStateException) {
            // Not allowed from the background; the task still runs while the process lives.
        }
        return true
    }

    fun progress(context: Context, value: Int) {
        if (!isActive || value == percent) return
        percent = value
        listener?.invoke("running", value, title)
        EditForegroundService.refresh(context)
    }

    fun cancel() {
        onCancel?.invoke()
    }

    fun end(context: Context, outcome: Outcome) {
        onCancel = null
        isActive = false
        listener?.invoke(outcome.label, 100, title)
        context.stopService(Intent(context, EditForegroundService::class.java))
        if (outcome != Outcome.CANCELLED && !isAppVisible()) EditForegroundService.notifyResult(context, outcome)
    }

    private fun isAppVisible(): Boolean {
        val state = ActivityManager.RunningAppProcessInfo()
        ActivityManager.getMyMemoryState(state)
        return state.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }
}

/** Keeps the process and the processor awake during [EditWork], and shows progress with a cancel button. */
class EditForegroundService : Service() {
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_CANCEL) {
            EditWork.cancel()
            return START_NOT_STICKY
        }
        if (!EditWork.isActive) {
            stopSelf()
            return START_NOT_STICKY
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
            0
        }
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, progressNotification(this), type)
        } catch (_: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (wakeLock == null) {
            wakeLock = (getSystemService(Context.POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AlkingScreen:edit")
                .apply { acquire(MAX_AWAKE_MS) }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        super.onDestroy()
    }

    companion object {
        private const val ACTION_CANCEL = "com.alking.cameraai.recorder.CANCEL_EDIT"
        private const val CHANNEL_ID = "alking_video_processing"
        private const val NOTIFICATION_ID = 4104
        private const val RESULT_ID = 4105
        private const val MAX_AWAKE_MS = 2L * 60L * 60L * 1000L

        private fun manager(context: Context): NotificationManager {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                manager.createNotificationChannel(
                    NotificationChannel(
                        CHANNEL_ID, context.getString(R.string.edit_running), NotificationManager.IMPORTANCE_LOW
                    )
                )
            }
            return manager
        }

        private fun builder(context: Context) = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_tile_record)
            .setContentIntent(
                context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
                    PendingIntent.getActivity(context, 5, it, PendingIntent.FLAG_IMMUTABLE)
                }
            )

        private fun progressNotification(context: Context): Notification {
            manager(context)
            val cancel = PendingIntent.getService(
                context, 6, Intent(context, EditForegroundService::class.java).setAction(ACTION_CANCEL),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            return builder(context)
                .setContentTitle(context.getString(EditWork.title))
                .setProgress(100, EditWork.percent, EditWork.percent == 0)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(0, context.getString(R.string.edit_cancel), cancel)
                .build()
        }

        internal fun refresh(context: Context) {
            try {
                if (EditWork.isActive) manager(context).notify(NOTIFICATION_ID, progressNotification(context))
            } catch (_: Exception) {
            }
        }

        internal fun notifyResult(context: Context, outcome: EditWork.Outcome) {
            val text = if (outcome == EditWork.Outcome.DONE) R.string.edit_done else R.string.edit_failed
            try {
                manager(context).notify(
                    RESULT_ID, builder(context).setContentTitle(context.getString(text)).setAutoCancel(true).build()
                )
            } catch (_: Exception) {
            }
        }
    }
}

/** Why an edit produced no file. [code] is shown to the user in their language. */
internal class EditFailure(val code: String) : Exception(code)

/** Runs one edit from the request to the finished file in the library. Main thread only. */
@OptIn(UnstableApi::class)
internal object EditJob {
    private const val POLL_MS = 500L
    private const val MAX_TITLE_CHARS = 80
    private val handler = Handler(Looper.getMainLooper())

    fun start(
        context: Context,
        sources: List<File>,
        request: EditSpec,
        title: String,
        recordingsDir: File,
        onDone: (Result<File>) -> Unit
    ) {
        val temp = File(context.externalCacheDir, "edit_${System.currentTimeMillis()}.mp4")
        var export: VideoExport? = null
        var cancelled = false
        val cancel: () -> Unit = {
            handler.post {
                // Once the file is written there is nothing left to stop.
                if (!cancelled && export != null) {
                    cancelled = true
                    export?.cancel()
                    temp.delete()
                    EditWork.end(context, EditWork.Outcome.CANCELLED)
                    onDone(Result.failure(EditFailure("edit_cancelled")))
                }
            }
        }
        if (!EditWork.begin(context, R.string.edit_running, cancel)) {
            onDone(Result.failure(EditFailure("edit_busy")))
            return
        }
        fun fail(code: String) {
            temp.delete()
            EditWork.end(context, EditWork.Outcome.FAILED)
            onDone(Result.failure(EditFailure(code)))
        }
        val expected = sources.sumOf { it.length() } * (if (request.speed < 1f) 2 else 1)
        if (StatFs(recordingsDir.path).availableBytes < expected) {
            fail("low_storage")
            return
        }
        try {
            export = RecordingEditor.start(context, sources, temp, request) { error ->
                export = null
                if (cancelled) return@start
                if (error != null) {
                    fail("edit_failed")
                    return@start
                }
                Thread({
                    val result = runCatching { store(context, sources, temp, title, request, recordingsDir) }
                    handler.post {
                        val failure = result.exceptionOrNull()
                        if (failure != null) {
                            fail((failure as? EditFailure)?.code ?: "edit_failed")
                        } else {
                            EditWork.end(context, EditWork.Outcome.DONE)
                            onDone(result)
                        }
                    }
                }, "AlkingEditStore").start()
            }
        } catch (_: Exception) {
            fail("edit_failed")
            return
        }
        handler.postDelayed(object : Runnable {
            override fun run() {
                val current = export ?: return
                current.percent()?.let { EditWork.progress(context, it) }
                handler.postDelayed(this, POLL_MS)
            }
        }, POLL_MS)
    }

    private fun store(
        context: Context, sources: List<File>, temp: File, title: String, request: EditSpec, recordingsDir: File
    ): File {
        if (request.shortSide != null && temp.length() >= sources.sumOf { it.length() }) throw EditFailure("no_size_gain")
        val target = File(recordingsDir, "alking_screen_${System.currentTimeMillis()}.mp4")
        check(temp.renameTo(target))
        val audio = sources.map { RecorderStore.entry(context, it.nameWithoutExtension).optString("audio") }
        val source = if (request.voice == null) audio.distinct().singleOrNull().orEmpty() else ""
        RecorderStore.update(context, target.nameWithoutExtension, "audio", source)
        if (title.isNotBlank()) {
            RecorderStore.update(context, target.nameWithoutExtension, "title", title.trim().take(MAX_TITLE_CHARS))
        }
        return target
    }
}

/** Records the user's voice for a commentary track while a recording plays. Main thread only. */
internal object VoiceoverRecorder {
    private var recorder: MediaRecorder? = null

    private fun file(context: Context) = File(context.externalCacheDir, "voiceover.m4a")

    /** Hands the finished take to an edit, so closing the screen cannot delete it meanwhile. */
    fun take(context: Context): File {
        val taken = File(context.externalCacheDir, "voiceover_${System.currentTimeMillis()}.m4a")
        file(context).renameTo(taken)
        return taken
    }

    /** Throws when the microphone cannot be opened. */
    fun start(context: Context) {
        cancel(context)
        @Suppress("DEPRECATION")
        val created = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context) else MediaRecorder()
        try {
            created.setAudioSource(MediaRecorder.AudioSource.MIC)
            created.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            created.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            created.setAudioEncodingBitRate(128_000)
            created.setAudioSamplingRate(44_100)
            created.setOutputFile(file(context).absolutePath)
            created.prepare()
            created.start()
        } catch (ex: Exception) {
            created.release()
            throw ex
        }
        recorder = created
    }

    /** False when nothing usable was recorded. */
    fun stop(context: Context): Boolean {
        val active = recorder ?: return false
        recorder = null
        return try {
            active.stop()
            file(context).length() > 0L
        } catch (_: RuntimeException) {
            // Stopping right after starting leaves no sound.
            file(context).delete()
            false
        } finally {
            active.release()
        }
    }

    fun cancel(context: Context) {
        recorder?.let {
            try {
                it.stop()
            } catch (_: RuntimeException) {
            }
            it.release()
        }
        recorder = null
        file(context).delete()
    }
}

package com.alking.cameraai.recorder

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.alking.cameraai.R
import java.util.Locale
import kotlin.math.hypot

/** What the panel offers in each recorder state. */
internal enum class PanelState(
    val canStart: Boolean = false,
    val canPause: Boolean = false,
    val canResume: Boolean = false,
    val canStop: Boolean = false
) {
    IDLE(canStart = true),
    RECORDING(canPause = true, canStop = true),
    PAUSED(canResume = true, canStop = true),
    SAVING;

    /**
     * Android has no public way to leave a window out of a screen recording, and FLAG_SECURE
     * would block every screenshot. So nothing is drawn while frames are captured. Before
     * Android 7 a recording cannot pause, and the icon is then the only way to reach Stop.
     */
    fun hidesPanel(sdk: Int): Boolean = this == RECORDING && sdk >= Build.VERSION_CODES.N

    companion object {
        fun of(recorderState: String) = when (recorderState) {
            "recording" -> RECORDING
            "paused" -> PAUSED
            "stopping" -> SAVING
            else -> IDLE
        }
    }
}

/** Extends the recorder's once-a-second elapsed time, so the display never skips a second. */
internal class PanelClock {
    private var elapsedMs = 0L
    private var receivedAtMs = 0L
    private var running = false

    fun update(state: PanelState, recorderElapsedMs: Long, nowMs: Long) {
        elapsedMs = recorderElapsedMs
        receivedAtMs = nowMs
        running = state == PanelState.RECORDING
    }

    fun elapsedAt(nowMs: Long): Long = if (running) elapsedMs + (nowMs - receivedAtMs) else elapsedMs

    companion object {
        fun format(ms: Long): String {
            val seconds = ms.coerceAtLeast(0L) / 1000L
            val minutes = seconds / 60 % 60
            return if (seconds >= 3600) {
                String.format(Locale.US, "%d:%02d:%02d", seconds / 3600, minutes, seconds % 60)
            } else {
                String.format(Locale.US, "%02d:%02d", minutes, seconds % 60)
            }
        }
    }
}

/**
 * Keeps the floating Alking Screen icon and its control panel above other apps, before,
 * during and after a recording. It only sends commands: ScreenRecordForegroundService still
 * owns recording, and Android's own dialog still asks for consent every time.
 */
class FloatingPanelService : Service() {

    companion object {
        private const val ACTION_HIDE = "com.alking.cameraai.recorder.HIDE_PANEL"
        private const val CHANNEL_ID = "alking_floating_panel"
        private const val NOTIFICATION_ID = 4103

        private var running: FloatingPanelService? = null

        /** Called on the main thread right before the first frame is captured. */
        internal fun hideBeforeCapture() {
            running?.panel?.hide()
        }

        private fun isWanted(context: Context) =
            RecorderStore.loadSettings(context).optBoolean("floatingControls", false) &&
                Settings.canDrawOverlays(context)

        /** Starts or stops the single panel so it matches the saved setting. Safe to call repeatedly. */
        fun sync(context: Context) {
            val intent = Intent(context, FloatingPanelService::class.java)
            try {
                if (isWanted(context)) context.startService(intent) else context.stopService(intent)
            } catch (_: IllegalStateException) {
                // Not allowed from the background; the next app start brings the icon back.
            }
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private var panel: FloatingPanel? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
            0
        }
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), type)
        } catch (_: Exception) {
            stopSelf()
            return
        }
        val created = FloatingPanel(this, ::startRecording, ::sendToRecorder)
        if (!created.show()) {
            stopSelf()
            return
        }
        panel = created
        running = this
        ScreenRecordForegroundService.setStateObserver { handler.post(::render) }
        render()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_HIDE || !isWanted(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        panel?.keepOnScreen()
    }

    override fun onDestroy() {
        running = null
        ScreenRecordForegroundService.setStateObserver(null)
        handler.removeCallbacksAndMessages(null)
        panel?.release()
        panel = null
        super.onDestroy()
    }

    private fun render() {
        val snapshot = ScreenRecordForegroundService.getStateSnapshot()
        panel?.render(PanelState.of(snapshot.state), snapshot.elapsedMs)
    }

    private fun startRecording() {
        if (QuickRecordActivity.isOpen) return
        try {
            startActivity(Intent(this, QuickRecordActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
        }
    }

    private fun sendToRecorder(action: String) {
        // The recorder can finish between the tap and here; never start it just to pass a command.
        if (ScreenRecordForegroundService.currentState == "idle") return
        try {
            startService(Intent(this, ScreenRecordForegroundService::class.java).setAction(action))
        } catch (_: IllegalStateException) {
        }
    }

    private fun buildNotification(): Notification {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL_ID, getString(R.string.panel_title), NotificationManager.IMPORTANCE_MIN)
            )
        }
        val hide = PendingIntent.getService(
            this, 3, Intent(this, FloatingPanelService::class.java).setAction(ACTION_HIDE),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 4, it, PendingIntent.FLAG_IMMUTABLE)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.panel_title))
            .setContentText(getString(R.string.panel_notification))
            .setSmallIcon(R.drawable.ic_tile_record)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(0, getString(R.string.panel_hide), hide)
            .build()
    }
}

/** The icon and the panel share one window, so there can never be two of them. Main thread only. */
@SuppressLint("ClickableViewAccessibility") // The icon forwards taps to performClick().
private class FloatingPanel(
    private val context: Context,
    onStart: () -> Unit,
    onCommand: (String) -> Unit
) {
    private val windows = OverlayWindows(context)
    private val handler = Handler(Looper.getMainLooper())
    private val clock = PanelClock()
    private var state = PanelState.IDLE
    private var expanded = false
    private var side = Gravity.RIGHT
    private var drawing: DrawingView? = null
    /** Ignores late "paused" updates between hiding the panel and the recorder resuming. */
    private var resumingUntilMs = 0L

    private val iconPx = windows.dp(52)
    private val params = windows.params(WindowManager.LayoutParams.WRAP_CONTENT).apply {
        gravity = Gravity.TOP or side
        x = windows.dp(EDGE_DP)
        y = windows.dp(160)
    }

    private val ring = GradientDrawable().apply { shape = GradientDrawable.OVAL }
    private val icon: ImageView = ImageView(context).apply {
        setImageResource(R.mipmap.ic_launcher_round)
        background = ring
        val inset = windows.dp(4)
        setPadding(inset, inset, inset, inset)
        layoutParams = LinearLayout.LayoutParams(iconPx, iconPx)
        setOnClickListener { setExpanded(!expanded) }
        setOnTouchListener(dragListener())
    }

    private val timer = TextView(context).apply {
        setTextColor(Color.WHITE)
        textSize = 16f
        typeface = Typeface.MONOSPACE
        textDirection = View.TEXT_DIRECTION_LTR
    }
    private val status = TextView(context).apply { textSize = 11f }

    private val start = button(R.drawable.ic_panel_start, R.string.control_start, RED, onStart)
    private val pause = button(R.drawable.ic_panel_pause, R.string.control_pause, Color.WHITE) {
        onCommand(ScreenRecordForegroundService.ACTION_PAUSE)
    }
    private val resume = button(R.drawable.ic_panel_resume, R.string.control_resume, AMBER) {
        resumingUntilMs = SystemClock.elapsedRealtime() + RESUME_GRACE_MS
        hide()
        // Give the screen time to redraw without the panel before frames are captured again.
        handler.postDelayed({ onCommand(ScreenRecordForegroundService.ACTION_RESUME) }, HIDE_SETTLE_MS)
    }
    private val draw = button(R.drawable.ic_panel_draw, R.string.control_draw, Color.WHITE, ::toggleDrawing)
    private val stop = button(R.drawable.ic_panel_stop, R.string.control_stop, RED) {
        onCommand(ScreenRecordForegroundService.ACTION_STOP)
    }
    private val close = button(R.drawable.ic_panel_close, R.string.control_close, MUTED) { setExpanded(false) }

    private val panel = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        layoutDirection = context.resources.configuration.layoutDirection
        background = GradientDrawable().apply {
            cornerRadius = windows.dp(18).toFloat()
            setColor(Color.argb(238, 14, 16, 22))
            setStroke(windows.dp(1), Color.argb(40, 255, 255, 255))
        }
        visibility = View.GONE
        val label = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(windows.dp(14), windows.dp(6), windows.dp(8), windows.dp(6))
            addView(timer)
            addView(status)
        }
        addView(label)
        listOf(start, pause, resume, draw, stop, close).forEach(::addView)
    }

    /** Draws nothing. Marks the spot where the icon was: a tap pauses, which brings the panel back. */
    private val edge = View(context).apply {
        contentDescription = context.getString(R.string.control_pause)
        layoutParams = LinearLayout.LayoutParams(windows.dp(EDGE_TAP_DP), iconPx)
        visibility = View.GONE
        setOnClickListener { onCommand(ScreenRecordForegroundService.ACTION_PAUSE) }
    }

    private val root = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        // Physical edges, not start and end: the icon stays where the user dropped it.
        layoutDirection = View.LAYOUT_DIRECTION_LTR
        gravity = side
        addView(icon)
        addView(edge)
        addView(panel, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = windows.dp(6) })
    }

    private val tick = object : Runnable {
        override fun run() {
            timer.text = PanelClock.format(clock.elapsedAt(SystemClock.elapsedRealtime()))
            handler.postDelayed(this, 250L)
        }
    }

    fun show(): Boolean = windows.add(root, params)

    fun release() {
        handler.removeCallbacksAndMessages(null)
        windows.remove(drawing)
        drawing = null
        windows.remove(root)
    }

    /** Removes everything visible, leaving only the invisible edge spot. */
    fun hide() = setHidden(true)

    private fun setHidden(hidden: Boolean) {
        icon.showWhen(!hidden)
        panel.showWhen(!hidden && expanded)
        edge.showWhen(hidden)
        params.x = if (hidden) 0 else windows.dp(EDGE_DP)
        windows.update(root, params)
    }

    fun render(next: PanelState, elapsedMs: Long) {
        if (next == PanelState.PAUSED && SystemClock.elapsedRealtime() < resumingUntilMs) return
        // Whoever pauses wants the controls, so open them.
        if (next == PanelState.PAUSED && state != PanelState.PAUSED) expanded = true
        val wasHidden = edge.visibility == View.VISIBLE
        state = next
        clock.update(next, elapsedMs, SystemClock.elapsedRealtime())
        val color = when (next) {
            PanelState.RECORDING -> RED
            PanelState.PAUSED, PanelState.SAVING -> AMBER
            PanelState.IDLE -> MUTED
        }
        val label = context.getString(
            when (next) {
                PanelState.IDLE -> R.string.panel_idle
                PanelState.RECORDING -> R.string.panel_recording
                PanelState.PAUSED -> R.string.panel_paused
                PanelState.SAVING -> R.string.panel_saving
            }
        )
        ring.setColor(Color.rgb(14, 16, 22))
        ring.setStroke(windows.dp(3), color)
        status.text = label
        status.setTextColor(color)
        icon.contentDescription = "${context.getString(R.string.panel_title)}, $label"
        timer.text = PanelClock.format(clock.elapsedAt(SystemClock.elapsedRealtime()))
        start.showWhen(next.canStart)
        // MediaRecorder cannot pause before Android 7.
        pause.showWhen(next.canPause && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N)
        resume.showWhen(next.canResume)
        draw.showWhen(next.canStop)
        stop.showWhen(next.canStop)
        if (!next.canStop) {
            windows.remove(drawing)
            drawing = null
        }
        updateTimer()
        val hidden = next.hidesPanel(Build.VERSION.SDK_INT)
        if (hidden != wasHidden) setHidden(hidden)
    }

    fun keepOnScreen() {
        val height = context.resources.displayMetrics.heightPixels
        params.y = params.y.coerceIn(0, (height - iconPx).coerceAtLeast(0))
        windows.update(root, params)
    }

    private fun setExpanded(value: Boolean) {
        expanded = value
        panel.showWhen(value)
        updateTimer()
    }

    private fun updateTimer() {
        handler.removeCallbacks(tick)
        if (expanded && state == PanelState.RECORDING) tick.run()
    }

    private fun toggleDrawing() {
        if (drawing != null) {
            windows.remove(drawing)
            drawing = null
            return
        }
        val layer = DrawingView(context, windows.dp(4).toFloat())
        if (!windows.add(layer, windows.params(WindowManager.LayoutParams.MATCH_PARENT))) return
        drawing = layer
        // Re-add the panel so it stays above the full-screen drawing layer.
        windows.remove(root)
        windows.add(root, params)
    }

    private fun dragListener(): View.OnTouchListener = object : View.OnTouchListener {
        private val slop = ViewConfiguration.get(context).scaledTouchSlop
        private var downX = 0f
        private var downY = 0f
        private var originX = 0
        private var originY = 0
        private var dragging = false

        override fun onTouch(view: View, event: MotionEvent): Boolean {
            val screenWidth = context.resources.displayMetrics.widthPixels
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX
                    downY = event.rawY
                    originX = if (side == Gravity.RIGHT) screenWidth - iconPx - params.x else params.x
                    originY = params.y
                    dragging = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (!dragging && hypot(dx, dy) > slop) {
                        dragging = true
                        // Only the icon moves; the panel returns once it is dropped.
                        panel.showWhen(false)
                    }
                    if (dragging) {
                        params.gravity = Gravity.TOP or Gravity.LEFT
                        params.x = originX + dx.toInt()
                        params.y = originY + dy.toInt()
                        windows.update(root, params)
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    if (dragging) {
                        // Rest against the nearer edge, where it covers the least of other apps.
                        side = if (params.x + iconPx / 2 > screenWidth / 2) Gravity.RIGHT else Gravity.LEFT
                        params.gravity = Gravity.TOP or side
                        params.x = windows.dp(EDGE_DP)
                        root.gravity = side
                        panel.showWhen(expanded)
                        keepOnScreen()
                    } else if (event.actionMasked == MotionEvent.ACTION_UP) {
                        view.performClick()
                    }
                }
            }
            return true
        }
    }

    private fun button(image: Int, label: Int, tint: Int, action: () -> Unit) = ImageButton(context).apply {
        setImageResource(image)
        setColorFilter(tint)
        background = null
        contentDescription = context.getString(label)
        layoutParams = LinearLayout.LayoutParams(windows.dp(48), windows.dp(48))
        setOnClickListener { action() }
    }

    private fun View.showWhen(visible: Boolean) {
        visibility = if (visible) View.VISIBLE else View.GONE
    }

    private companion object {
        const val EDGE_DP = 4
        const val EDGE_TAP_DP = 20
        const val HIDE_SETTLE_MS = 150L
        const val RESUME_GRACE_MS = 1_000L
        val RED = Color.rgb(229, 72, 77)
        val AMBER = Color.rgb(229, 169, 60)
        val MUTED = Color.rgb(152, 160, 173)
    }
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

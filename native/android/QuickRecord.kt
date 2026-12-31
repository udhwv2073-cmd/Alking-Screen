package com.alking.cameraai.recorder

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.widget.Toast
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import com.alking.cameraai.R

/** Quick Settings tile: starts a recording with the last app settings, or stops the active one. */
@RequiresApi(Build.VERSION_CODES.N)
class RecordTileService : TileService() {

    private fun showActive(active: Boolean) {
        qsTile?.apply {
            state = if (active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
            updateTile()
        }
    }

    override fun onStartListening() {
        showActive(ScreenRecordForegroundService.currentState != "idle")
    }

    override fun onClick() {
        if (ScreenRecordForegroundService.currentState != "idle") {
            startService(
                Intent(this, ScreenRecordForegroundService::class.java)
                    .setAction(ScreenRecordForegroundService.ACTION_STOP)
            )
            showActive(false)
        } else if (isLocked) {
            unlockAndRun { openConsent() }
        } else {
            openConsent()
        }
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    private fun openConsent() {
        val intent = Intent(this, QuickRecordActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE))
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
    }
}

/** Invisible host for the system permission and capture-consent dialogs opened from the tile or floating panel. */
class QuickRecordActivity : Activity() {

    companion object {
        /** Stops a second tap from opening a second consent dialog. */
        var isOpen = false
            private set

        // Android guards device audio, available from Android 10, with the microphone permission.
        internal fun needsAudioPermission(microphone: Boolean, internalAudio: Boolean, sdk: Int): Boolean =
            microphone || (internalAudio && sdk >= Build.VERSION_CODES.Q)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        isOpen = true
        if (savedInstanceState != null) return
        if (ScreenRecordForegroundService.currentState != "idle") {
            finish()
            return
        }
        // Editing and recording would compete for the same hardware encoder.
        if (EditWork.isActive) {
            Toast.makeText(this, R.string.edit_busy, Toast.LENGTH_LONG).show()
            finish()
            return
        }
        val settings = RecorderStore.loadSettings(this)
        val needsAudio = needsAudioPermission(
            settings.optBoolean("includeMicrophone", false),
            settings.optBoolean("includeInternalAudio", false),
            Build.VERSION.SDK_INT
        )
        if (needsAudio && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 2)
        } else {
            askForCapture()
        }
    }

    override fun onDestroy() {
        isOpen = false
        super.onDestroy()
    }

    // Without audio permission the recorder continues with video only, as it does from the app.
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        askForCapture()
    }

    private fun askForCapture() {
        try {
            val manager = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            @Suppress("DEPRECATION")
            startActivityForResult(manager.createScreenCaptureIntent(), 1)
        } catch (_: Exception) {
            finish()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (resultCode == RESULT_OK && data != null) {
            ContextCompat.startForegroundService(
                this,
                ScreenRecordForegroundService.buildStartIntent(
                    this, resultCode, data, RecorderStore.loadSettings(this)
                )
            )
        }
        finish()
    }
}

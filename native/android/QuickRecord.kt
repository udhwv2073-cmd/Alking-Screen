package com.alking.cameraai.recorder

import android.annotation.SuppressLint
import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat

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

/** Invisible host for the system capture-consent dialog opened from the tile. */
class QuickRecordActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState != null) return
        if (ScreenRecordForegroundService.currentState != "idle") {
            finish()
            return
        }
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

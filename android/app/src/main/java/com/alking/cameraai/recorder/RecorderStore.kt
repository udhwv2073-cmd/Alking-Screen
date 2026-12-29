package com.alking.cameraai.recorder

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONObject

/**
 * On-device state that must outlive the WebView: the last recorder settings (used by the
 * Quick Settings tile) and each recording's title, audio source and gallery copy.
 */
internal object RecorderStore {
    private const val PREFS = "alking_recorder"
    private const val KEY_SETTINGS = "settings"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun read(context: Context, key: String): JSONObject = try {
        JSONObject(prefs(context).getString(key, null) ?: "{}")
    } catch (_: Exception) {
        JSONObject()
    }

    fun loadSettings(context: Context): JSONObject = read(context, KEY_SETTINGS)

    fun saveSettings(context: Context, settings: JSONObject) {
        prefs(context).edit().putString(KEY_SETTINGS, settings.toString()).apply()
    }

    fun entry(context: Context, id: String): JSONObject = read(context, "rec_$id")

    @Synchronized
    fun update(context: Context, id: String, key: String, value: String) {
        prefs(context).edit().putString("rec_$id", entry(context, id).put(key, value).toString()).apply()
    }

    fun remove(context: Context, id: String) {
        prefs(context).edit().remove("rec_$id").apply()
    }

    fun titleOf(context: Context, file: File): String {
        val id = file.nameWithoutExtension
        val custom = entry(context, id).optString("title")
        if (custom.isNotBlank()) return custom
        val createdAt = id.substringAfterLast('_').toLongOrNull() ?: file.lastModified()
        return "Alking Screen " + SimpleDateFormat("yyyy-MM-dd HH-mm-ss", Locale.US).format(Date(createdAt))
    }
}

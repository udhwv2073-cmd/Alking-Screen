package com.alking.cameraai.recorder

import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import java.io.File
import java.io.OutputStream

/** Copies finished recordings to the public `Movies/Alking Screen` album, which survives uninstall. */
internal object RecordingGallery {
    private const val ALBUM = "Alking Screen"
    private const val RESERVED_BYTES = 50L * 1024L * 1024L

    fun hasPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) ==
            PackageManager.PERMISSION_GRANTED

    fun isSaved(context: Context, id: String): Boolean {
        val uri = RecorderStore.entry(context, id).optString("galleryUri")
        if (uri.isEmpty()) return false
        return try {
            context.contentResolver.query(Uri.parse(uri), arrayOf(MediaStore.MediaColumns._ID), null, null, null)
                ?.use { it.moveToFirst() } ?: false
        } catch (_: Exception) {
            false
        }
    }

    /** Returns true only when a complete copy exists in the gallery. Blocking; call off the main thread. */
    @Synchronized
    fun save(context: Context, file: File): Boolean {
        val id = file.nameWithoutExtension
        if (isSaved(context, id)) return true
        if (!hasPermission(context)) return false
        return try {
            val free = StatFs(Environment.getExternalStorageDirectory().path).availableBytes
            if (free < file.length() + RESERVED_BYTES) return false
            val name = safeFileName(RecorderStore.titleOf(context, file), id)
            val uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                saveScoped(context, file, name)
            } else {
                saveLegacy(context, file, name)
            } ?: return false
            RecorderStore.update(context, id, "galleryUri", uri.toString())
            true
        } catch (_: Exception) {
            false
        }
    }

    internal fun safeFileName(title: String, fallback: String): String =
        title.replace(Regex("[\\\\/:*?\"<>|\\x00-\\x1f]"), "_").trim().trim('.').take(80).ifBlank { fallback }

    private fun copyFully(file: File, output: OutputStream?) {
        checkNotNull(output)
        val copied = output.use { out -> file.inputStream().use { it.copyTo(out, 1 shl 20) } }
        check(copied == file.length())
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun saveScoped(context: Context, file: File, name: String): Uri? {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, "$name.mp4")
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/$ALBUM")
            put(MediaStore.Video.Media.IS_PENDING, 1)
        }
        val collection = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val uri = resolver.insert(collection, values) ?: return null
        return try {
            copyFully(file, resolver.openOutputStream(uri))
            val published = ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }
            check(resolver.update(uri, published, null, null) > 0)
            uri
        } catch (ex: Exception) {
            resolver.delete(uri, null, null)
            throw ex
        }
    }

    @Suppress("DEPRECATION")
    private fun saveLegacy(context: Context, file: File, name: String): Uri? {
        val album = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), ALBUM)
        album.mkdirs()
        var target = File(album, "$name.mp4")
        var suffix = 1
        while (target.exists()) target = File(album, "$name (${suffix++}).mp4")
        try {
            copyFully(file, target.outputStream())
        } catch (ex: Exception) {
            target.delete()
            throw ex
        }
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DATA, target.absolutePath)
            put(MediaStore.Video.Media.DISPLAY_NAME, target.name)
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
        }
        return context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
    }
}

package com.alking.cameraai.recorder

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Downloads a published release and hands it to Android's own installer, which asks the user. */
internal object UpdateInstaller {
    private const val RELEASE_PREFIX = "https://github.com/udhwv2073-cmd/Alking-Screen/releases/download/"
    private const val MAX_BYTES = 200L * 1024L * 1024L
    private val SHA256_REGEX = Regex("^[0-9a-f]{64}$")

    fun isTrustedRequest(url: String, sha256: String): Boolean =
        url.startsWith(RELEASE_PREFIX) && !url.contains("..") && SHA256_REGEX.matches(sha256)

    /** Blocking. Throws unless the file matches [sha256] and is a newer build of this app. */
    fun download(context: Context, url: String, sha256: String, onProgress: (Int) -> Unit): File {
        require(isTrustedRequest(url, sha256))
        val directory = File(context.externalCacheDir, "updates")
        directory.mkdirs()
        val target = File(directory, "update.apk")
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            check(connection.responseCode == HttpURLConnection.HTTP_OK) { "HTTP ${connection.responseCode}" }
            val total = connection.contentLength.toLong()
            val digest = MessageDigest.getInstance("SHA-256")
            var received = 0L
            var lastPercent = -1
            connection.inputStream.use { input ->
                target.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        received += count
                        check(received <= MAX_BYTES) { "Update is too large" }
                        digest.update(buffer, 0, count)
                        output.write(buffer, 0, count)
                        val percent = if (total > 0) (received * 100 / total).toInt() else 0
                        if (percent != lastPercent) {
                            lastPercent = percent
                            onProgress(percent)
                        }
                    }
                }
            }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            check(actual == sha256) { "Checksum mismatch" }
            check(isNewerBuildOfThisApp(context, target)) { "Not a newer build of this app" }
            return target
        } catch (ex: Exception) {
            target.delete()
            throw ex
        } finally {
            connection.disconnect()
        }
    }

    // Android itself also refuses an update that is not signed with the installed app's key.
    private fun isNewerBuildOfThisApp(context: Context, apk: File): Boolean {
        val manager = context.packageManager
        val update = manager.getPackageArchiveInfo(apk.absolutePath, 0) ?: return false
        val installed = manager.getPackageInfo(context.packageName, 0)
        return update.packageName == context.packageName &&
            PackageInfoCompat.getLongVersionCode(update) > PackageInfoCompat.getLongVersionCode(installed)
    }

    fun installIntent(context: Context, apk: File): Intent {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apk)
        return Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}

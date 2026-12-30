package com.alking.cameraai.recorder

import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Downloads a file whose SHA-256 is known in advance. */
internal object VerifiedDownload {
    /** Blocking. Leaves no file behind unless it is complete and matches [sha256]. */
    fun fetch(url: String, target: File, sha256: String, maxBytes: Long, onBytes: (received: Long, total: Long) -> Unit) {
        require(url.startsWith("https://"))
        target.parentFile?.mkdirs()
        val partial = File(target.path + ".download")
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            check(connection.responseCode == HttpURLConnection.HTTP_OK) { "HTTP ${connection.responseCode}" }
            val total = connection.contentLength.toLong()
            val digest = MessageDigest.getInstance("SHA-256")
            var received = 0L
            connection.inputStream.use { input ->
                partial.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        received += count
                        check(received <= maxBytes) { "Download is too large" }
                        digest.update(buffer, 0, count)
                        output.write(buffer, 0, count)
                        onBytes(received, total)
                    }
                }
            }
            check(digest.digest().joinToString("") { "%02x".format(it) } == sha256) { "Checksum mismatch" }
            check(partial.renameTo(target))
        } finally {
            partial.delete()
            connection.disconnect()
        }
    }
}

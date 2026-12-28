package com.alking.cameraai.recorder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.file.Files

/**
 * JVM unit tests verifying API 23-25 compatible recording ID validation,
 * traversal resistance, symlink blocking, and canonical-path containment.
 */
class RecordingPathValidatorTest {

    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun acceptsValidRecordingIdsInsideBaseDirectory() {
        val recordingsDir = tempFolder.newFolder("AlkingRecordings")
        val resolved = RecordingPathValidator.resolveRecordingFileInDir(
            recordingsDir,
            "alking_screen_2026-12-28_01"
        )
        assertNotNull(resolved)
        assertEquals("alking_screen_2026-12-28_01.mp4", resolved?.name)
        assertEquals(recordingsDir.canonicalFile, resolved?.parentFile?.canonicalFile)
    }

    @Test
    fun rejectsTraversalUrlEncodedAbsoluteAndMalformedIds() {
        val recordingsDir = tempFolder.newFolder("AlkingRecordings")
        val invalidIds = listOf(
            null,
            "",
            "   ",
            "../secret",
            "..\\secret",
            "%2e%2e%2fsecret",
            "%2e%2e",
            "foo/bar",
            "foo\\bar",
            "/etc/passwd",
            "rec.part",
            "rec.mp4",
            "bad id!",
            "null\u0000byte",
            "a".repeat(81)
        )
        for (rawId in invalidIds) {
            assertFalse("Expected invalid id: $rawId", RecordingPathValidator.isSafeRecordingId(rawId))
            assertNull(
                "Expected null resolution for: $rawId",
                RecordingPathValidator.resolveRecordingFileInDir(recordingsDir, rawId)
            )
        }
    }

    @Test
    fun rejectsSymbolicLinksPointingOutsideOrInsideRecordingsDirectory() {
        val recordingsDir = tempFolder.newFolder("AlkingRecordings")
        val outsideTarget = tempFolder.newFile("outside_secret.mp4")
        val validTarget = File(recordingsDir, "real_clip.mp4").apply { writeText("mp4") }

        val outsideLink = File(recordingsDir, "link_outside.mp4")
        val insideLink = File(recordingsDir, "link_inside.mp4")

        Files.createSymbolicLink(outsideLink.toPath(), outsideTarget.toPath())
        Files.createSymbolicLink(insideLink.toPath(), validTarget.toPath())

        assertNull(RecordingPathValidator.resolveRecordingFileInDir(recordingsDir, "link_outside"))
        assertNull(RecordingPathValidator.resolveRecordingFileInDir(recordingsDir, "link_inside"))
        assertNotNull(RecordingPathValidator.resolveRecordingFileInDir(recordingsDir, "real_clip"))
    }
}

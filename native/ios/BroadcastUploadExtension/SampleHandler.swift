import ReplayKit
import AVFoundation

/**
 * ReplayKit Broadcast Upload Extension sample handler for full-device iOS recording.
 *
 * Phase 1.2 hardening:
 *  - Dedicated serial writerQueue prevents concurrent sampleBuffer / finish races.
 *  - Bounded finishWriting timeout (5s) avoids deadlocks and extension watchdog kills.
 *  - Detects disk-full and AVAssetWriter failures, releases resources, and removes
 *    zero-byte/corrupt partial MP4 files safely.
 *  - Connects App Group resolution and FPS settings to AVAssetWriter output settings
 *    and timestamp-based frame throttling.
 *
 * Add to a "Broadcast Upload Extension" target named BroadcastUploadExtension
 * (bundle ID: com.alking.cameraai.BroadcastUploadExtension), and enable App Group:
 * group.com.alking.cameraai.recorder on both targets.
 */
class SampleHandler: RPBroadcastSampleHandler {

    private let appGroupIdentifier = "group.com.alking.cameraai.recorder"
    private let minFreeBytes: Int64 = 100 * 1024 * 1024
    private let finishTimeoutSeconds: Int = 5
    private let writerQueue = DispatchQueue(label: "com.alking.cameraai.recorder.writer")

    private var assetWriter: AVAssetWriter?
    private var videoInput: AVAssetWriterInput?
    private var appAudioInput: AVAssetWriterInput?
    private var micAudioInput: AVAssetWriterInput?
    private var sessionStarted = false
    private var isFinishing = false
    private var outputURL: URL?
    private var containerURL: URL?
    private var targetFps: Int = 30
    private var lastAppendedVideoPts: CMTime = .invalid
    private var videoFrameCounter: Int = 0

    override func broadcastStarted(withSetupInfo setupInfo: [String : NSObject]?) {
        writerQueue.sync {
            guard let container = FileManager.default.containerURL(
                forSecurityApplicationGroupIdentifier: appGroupIdentifier
            ) else {
                finishBroadcastWithError(makeError(code: 1, message: "Missing shared App Group container."))
                return
            }
            containerURL = container

            if let freeBytes = availableFreeBytes(at: container), freeBytes < minFreeBytes {
                finishBroadcastWithError(makeError(code: 2, message: "Insufficient storage space to start screen recording."))
                return
            }

            let dir = container.appendingPathComponent("AlkingRecordings", isDirectory: true)
            do {
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                let url = dir.appendingPathComponent("alking_screen_\(Int(Date().timeIntervalSince1970 * 1000)).mp4")
                outputURL = url
                assetWriter = try AVAssetWriter(outputURL: url, fileType: .mp4)
                sessionStarted = false
                isFinishing = false
                lastAppendedVideoPts = .invalid
                videoFrameCounter = 0
                postDarwinNotification("com.alking.cameraai.recorder.started")
            } catch {
                cleanupResourcesLocked(removePartialFile: true)
                finishBroadcastWithError(error)
            }
        }
    }

    override func broadcastFinished() {
        var didTimeout = false
        var writerError: Error?

        writerQueue.sync {
            guard !isFinishing else { return }
            isFinishing = true

            guard let writer = assetWriter, sessionStarted else {
                cleanupResourcesLocked(removePartialFile: true)
                return
            }

            videoInput?.markAsFinished()
            appAudioInput?.markAsFinished()
            micAudioInput?.markAsFinished()

            if writer.status == .writing {
                let semaphore = DispatchSemaphore(value: 0)
                writer.finishWriting {
                    semaphore.signal()
                }
                let result = semaphore.wait(timeout: .now() + .seconds(finishTimeoutSeconds))
                if result == .timedOut {
                    didTimeout = true
                    writer.cancelWriting()
                } else if writer.status == .failed {
                    writerError = writer.error
                }
            } else if writer.status == .failed {
                writerError = writer.error
            }

            let removePartial = didTimeout || writerError != nil || !isValidOutputFile(outputURL)
            cleanupResourcesLocked(removePartialFile: removePartial)
        }

        postDarwinNotification("com.alking.cameraai.recorder.finished")

        if didTimeout {
            finishBroadcastWithError(makeError(code: 3, message: "Recording finalization timed out."))
        } else if let error = writerError {
            finishBroadcastWithError(error)
        }
    }

    override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
        guard CMSampleBufferDataIsReady(sampleBuffer) else { return }

        var fatalError: Error?
        writerQueue.sync {
            guard !isFinishing, let writer = assetWriter else { return }

            if writer.status == .failed {
                fatalError = writer.error ?? makeError(code: 4, message: "Video writer encountered a fatal error.")
                cleanupResourcesLocked(removePartialFile: !isValidOutputFile(outputURL))
                isFinishing = true
                return
            }

            if !sessionStarted && sampleBufferType == .video {
                setupInputsLocked(for: sampleBuffer, writer: writer)
                guard writer.startWriting() else {
                    fatalError = writer.error ?? makeError(code: 5, message: "Unable to start writing screen recording.")
                    cleanupResourcesLocked(removePartialFile: true)
                    isFinishing = true
                    return
                }
                writer.startSession(atSourceTime: CMSampleBufferGetPresentationTimeStamp(sampleBuffer))
                sessionStarted = true
            }

            guard sessionStarted else { return }

            switch sampleBufferType {
            case .video:
                videoFrameCounter += 1
                if videoFrameCounter % 60 == 0,
                   let container = containerURL,
                   let freeBytes = availableFreeBytes(at: container),
                   freeBytes < minFreeBytes / 2 {
                    fatalError = makeError(code: 6, message: "Low storage space — stopping recording safely.")
                    videoInput?.markAsFinished()
                    appAudioInput?.markAsFinished()
                    micAudioInput?.markAsFinished()
                    writer.cancelWriting()
                    cleanupResourcesLocked(removePartialFile: !isValidOutputFile(outputURL))
                    isFinishing = true
                    return
                }

                let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
                if shouldAppendVideoFrame(at: pts), videoInput?.isReadyForMoreMediaData == true {
                    if videoInput?.append(sampleBuffer) == true {
                        lastAppendedVideoPts = pts
                    } else if writer.status == .failed {
                        fatalError = writer.error ?? makeError(code: 7, message: "Failed to append video frame.")
                    }
                }
            case .audioApp:
                if appAudioInput?.isReadyForMoreMediaData == true {
                    _ = appAudioInput?.append(sampleBuffer)
                }
            case .audioMic:
                if micAudioInput?.isReadyForMoreMediaData == true {
                    _ = micAudioInput?.append(sampleBuffer)
                }
            @unknown default:
                break
            }
        }

        if let error = fatalError {
            postDarwinNotification("com.alking.cameraai.recorder.finished")
            finishBroadcastWithError(error)
        }
    }

    private func setupInputsLocked(for videoSample: CMSampleBuffer, writer: AVAssetWriter) {
        let defaults = UserDefaults(suiteName: appGroupIdentifier)
        let resolution = defaults?.string(forKey: "alking_rec_resolution") ?? "1080p"
        let requestedFps = defaults?.integer(forKey: "alking_rec_fps") ?? 30
        targetFps = [24, 30, 60].contains(requestedFps) ? requestedFps : 30
        let quality = defaults?.string(forKey: "alking_rec_quality") ?? "high"
        let includeInternal = defaults?.bool(forKey: "alking_rec_internal_audio") ?? true
        let includeMic = defaults?.bool(forKey: "alking_rec_mic") ?? false

        let formatDesc = CMSampleBufferGetFormatDescription(videoSample)
        let rawDimensions = formatDesc.map { CMVideoFormatDescriptionGetDimensions($0) }
        let rawW = Int(rawDimensions?.width ?? 1080)
        let rawH = Int(rawDimensions?.height ?? 1920)
        let (width, height) = computeScaledDimensions(rawWidth: rawW, rawHeight: rawH, resolution: resolution)
        let bitrate = computeBitrate(resolution: resolution, fps: targetFps, quality: quality)

        let vInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: bitrate,
                AVVideoExpectedSourceFrameRateKey: targetFps,
                AVVideoMaxKeyFrameIntervalKey: targetFps * 2,
            ],
        ])
        vInput.expectsMediaDataInRealTime = true
        if writer.canAdd(vInput) {
            writer.add(vInput)
            videoInput = vInput
        }

        let audioSettings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVNumberOfChannelsKey: 2,
            AVSampleRateKey: 44_100,
            AVEncoderBitRateKey: 128_000,
        ]

        if includeInternal {
            let aInput = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
            aInput.expectsMediaDataInRealTime = true
            if writer.canAdd(aInput) {
                writer.add(aInput)
                appAudioInput = aInput
            }
        }

        if includeMic {
            let mInput = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
            mInput.expectsMediaDataInRealTime = true
            if writer.canAdd(mInput) {
                writer.add(mInput)
                micAudioInput = mInput
            }
        }
    }

    private func shouldAppendVideoFrame(at pts: CMTime) -> Bool {
        guard lastAppendedVideoPts.isValid, targetFps > 0 else { return true }
        let minInterval = 1.0 / Double(targetFps)
        let delta = CMTimeGetSeconds(CMTimeSubtract(pts, lastAppendedVideoPts))
        // Allow small jitter tolerance (10%) so 30/60fps sources don't drop alternate frames.
        return !delta.isFinite || delta >= (minInterval * 0.9)
    }

    private func computeScaledDimensions(rawWidth: Int, rawHeight: Int, resolution: String) -> (Int, Int) {
        let maxLongEdge: Int
        switch resolution {
        case "720p":
            maxLongEdge = 1280
        case "1080p":
            maxLongEdge = 1920
        case "1440p":
            maxLongEdge = 2560
        default:
            maxLongEdge = max(rawWidth, rawHeight)
        }
        let longEdge = max(2, max(rawWidth, rawHeight))
        let scale = longEdge > maxLongEdge ? Double(maxLongEdge) / Double(longEdge) : 1.0
        let w = max(320, (Int(Double(rawWidth) * scale) / 2) * 2)
        let h = max(320, (Int(Double(rawHeight) * scale) / 2) * 2)
        return (w, h)
    }

    private func computeBitrate(resolution: String, fps: Int, quality: String) -> Int {
        let base: Int
        switch resolution {
        case "720p":
            base = 4_000_000
        case "1440p":
            base = 14_000_000
        default:
            base = 8_000_000
        }
        let fpsFactor = fps >= 60 ? 1.45 : (fps <= 24 ? 0.85 : 1.0)
        let qualityFactor = quality == "standard" ? 0.65 : (quality == "ultra" ? 1.55 : 1.0)
        return Int(Double(base) * fpsFactor * qualityFactor)
    }

    private func cleanupResourcesLocked(removePartialFile: Bool) {
        if removePartialFile, let url = outputURL {
            try? FileManager.default.removeItem(at: url)
        }
        videoInput = nil
        appAudioInput = nil
        micAudioInput = nil
        assetWriter = nil
        outputURL = nil
        sessionStarted = false
        lastAppendedVideoPts = .invalid
    }

    private func isValidOutputFile(_ url: URL?) -> Bool {
        guard let url = url else { return false }
        let attrs = try? FileManager.default.attributesOfItem(atPath: url.path)
        let size = (attrs?[.size] as? NSNumber)?.int64Value ?? 0
        return size > 0
    }

    private func availableFreeBytes(at url: URL) -> Int64? {
        return (try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?
            .volumeAvailableCapacityForImportantUsage
    }

    private func makeError(code: Int, message: String) -> NSError {
        return NSError(
            domain: "AlkingScreenRecorder",
            code: code,
            userInfo: [NSLocalizedDescriptionKey: message]
        )
    }

    private func postDarwinNotification(_ name: String) {
        let center = CFNotificationCenterGetDarwinNotifyCenter()
        CFNotificationCenterPostNotification(center, CFNotificationName(name as CFString), nil, nil, true)
    }
}

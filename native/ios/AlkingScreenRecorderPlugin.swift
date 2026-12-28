import Foundation
import AVFoundation
import Capacitor
import ReplayKit
import UIKit

/**
 * Capacitor iOS plugin integrating Apple ReplayKit for system-wide recording.
 *
 * Uses RPSystemBroadcastPickerView + BroadcastUploadExtension/SampleHandler.swift
 * via a shared App Group container. Listens for Darwin notifications emitted by
 * the extension when broadcasting starts or finishes so React UI reflects real
 * iOS recording state without fake timers.
 *
 * Apple ReplayKit system broadcasts do NOT support programmatic pause/resume;
 * supportsPauseResume is explicitly reported as false.
 */
@objc(AlkingScreenRecorderPlugin)
public class AlkingScreenRecorderPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AlkingScreenRecorderPlugin"
    public let jsName = "AlkingScreenRecorder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestMicrophonePermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pauseRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resumeRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listRecordings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareRecording", returnType: CAPPluginReturnPromise),
    ]

    private let appGroupIdentifier = "group.com.alking.cameraai.recorder"
    private let extensionBundleId = "com.alking.cameraai.BroadcastUploadExtension"
    private let startedNotificationName = "com.alking.cameraai.recorder.started" as CFString
    private let finishedNotificationName = "com.alking.cameraai.recorder.finished" as CFString

    public override func load() {
        super.load()
        registerDarwinObservers()
    }

    deinit {
        CFNotificationCenterRemoveEveryObserver(
            CFNotificationCenterGetDarwinNotifyCenter(),
            Unmanaged.passUnretained(self).toOpaque()
        )
    }

    @objc func getCapabilities(_ call: CAPPluginCall) {
        call.resolve([
            "platform": "ios",
            "engine": "ios_replaykit",
            "supportsPauseResume": false,
            "supportsInternalAudio": true,
            "availableStorageBytes": availableDiskSpaceBytes() as Any,
        ])
    }

    @objc func requestMicrophonePermission(_ call: CAPPluginCall) {
        AVAudioSession.sharedInstance().requestRecordPermission { granted in
            call.resolve(["granted": granted])
        }
    }

    @objc func startRecording(_ call: CAPPluginCall) {
        guard RPScreenRecorder.shared().isAvailable else {
            call.reject("ReplayKit is unavailable or restricted on this device.", "not_supported")
            return
        }

        if let defaults = UserDefaults(suiteName: appGroupIdentifier) {
            defaults.set(call.getString("resolution") ?? "1080p", forKey: "alking_rec_resolution")
            defaults.set(call.getInt("fps") ?? 30, forKey: "alking_rec_fps")
            defaults.set(call.getString("quality") ?? "high", forKey: "alking_rec_quality")
            defaults.set(call.getBool("includeMicrophone") ?? false, forKey: "alking_rec_mic")
            defaults.set(call.getBool("includeInternalAudio") ?? true, forKey: "alking_rec_internal_audio")
            defaults.synchronize()
        }

        DispatchQueue.main.async {
            guard #available(iOS 12.0, *) else {
                call.reject("System-wide broadcast recording requires iOS 12+.", "not_supported")
                return
            }

            let picker = RPSystemBroadcastPickerView(frame: .zero)
            picker.preferredExtension = self.extensionBundleId
            picker.showsMicrophoneButton = call.getBool("includeMicrophone") ?? false

            for subview in picker.subviews {
                if let button = subview as? UIButton {
                    button.sendActions(for: .touchUpInside)
                    call.resolve(["started": true])
                    return
                }
            }
            call.reject("Unable to launch ReplayKit broadcast picker.", "unknown")
        }
    }

    @objc func pauseRecording(_ call: CAPPluginCall) {
        call.resolve(["paused": false])
    }

    @objc func resumeRecording(_ call: CAPPluginCall) {
        call.resolve(["resumed": false])
    }

    @objc func stopRecording(_ call: CAPPluginCall) {
        // Users stop system broadcasts from the iOS red status indicator or Control Center.
        call.resolve(["file": NSNull()])
    }

    @objc func listRecordings(_ call: CAPPluginCall) {
        guard let dir = sharedRecordingsDirectory() else {
            call.resolve(["files": []])
            return
        }
        let urls = (try? FileManager.default.contentsOfDirectory(
            at: dir,
            includingPropertiesForKeys: [.fileSizeKey, .creationDateKey],
            options: .skipsHiddenFiles
        )) ?? []

        let items = urls
            .filter { $0.pathExtension.lowercased() == "mp4" }
            .sorted {
                let d1 = (try? $0.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast
                let d2 = (try? $1.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast
                return d1 > d2
            }
            .map { inspectVideoFile($0) }

        call.resolve(["files": items])
    }

    @objc func deleteRecording(_ call: CAPPluginCall) {
        guard let id = call.getString("id"),
              let dir = sharedRecordingsDirectory() else {
            call.resolve(["deleted": false])
            return
        }
        let fileUrl = dir.appendingPathComponent("\(id).mp4")
        let deleted = (try? FileManager.default.removeItem(at: fileUrl)) != nil
        call.resolve(["deleted": deleted])
    }

    @objc func shareRecording(_ call: CAPPluginCall) {
        guard let id = call.getString("id"),
              let dir = sharedRecordingsDirectory() else {
            call.resolve(["shared": false])
            return
        }
        let fileUrl = dir.appendingPathComponent("\(id).mp4")
        guard FileManager.default.fileExists(atPath: fileUrl.path) else {
            call.resolve(["shared": false])
            return
        }
        DispatchQueue.main.async {
            let activity = UIActivityViewController(activityItems: [fileUrl], applicationActivities: nil)
            self.bridge?.viewController?.present(activity, animated: true)
            call.resolve(["shared": true])
        }
    }

    private func registerDarwinObservers() {
        let center = CFNotificationCenterGetDarwinNotifyCenter()
        let observer = Unmanaged.passUnretained(self).toOpaque()

        CFNotificationCenterAddObserver(
            center,
            observer,
            { _, observerPtr, name, _, _ in
                guard let observerPtr = observerPtr else { return }
                let plugin = Unmanaged<AlkingScreenRecorderPlugin>.fromOpaque(observerPtr).takeUnretainedValue()
                if name?.rawValue as String? == "com.alking.cameraai.recorder.started" {
                    plugin.notifyListeners("stateChange", ["state": "recording", "elapsedMs": 0, "recordedBytes": 0])
                } else {
                    plugin.notifyListeners("stateChange", ["state": "idle", "elapsedMs": 0, "recordedBytes": 0])
                    if let dir = plugin.sharedRecordingsDirectory(),
                       let latest = plugin.latestRecordingURL(in: dir) {
                        plugin.notifyListeners("recordingComplete", ["file": plugin.inspectVideoFile(latest)])
                    }
                }
            },
            startedNotificationName,
            nil,
            .deliverImmediately
        )

        CFNotificationCenterAddObserver(
            center,
            observer,
            { _, observerPtr, _, _, _ in
                guard let observerPtr = observerPtr else { return }
                let plugin = Unmanaged<AlkingScreenRecorderPlugin>.fromOpaque(observerPtr).takeUnretainedValue()
                plugin.notifyListeners("stateChange", ["state": "idle", "elapsedMs": 0, "recordedBytes": 0])
                if let dir = plugin.sharedRecordingsDirectory(),
                   let latest = plugin.latestRecordingURL(in: dir) {
                    plugin.notifyListeners("recordingComplete", ["file": plugin.inspectVideoFile(latest)])
                }
            },
            finishedNotificationName,
            nil,
            .deliverImmediately
        )
    }

    private func latestRecordingURL(in dir: URL) -> URL? {
        let urls = (try? FileManager.default.contentsOfDirectory(
            at: dir,
            includingPropertiesForKeys: [.creationDateKey],
            options: .skipsHiddenFiles
        )) ?? []
        return urls
            .filter { $0.pathExtension.lowercased() == "mp4" }
            .max {
                let d1 = (try? $0.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast
                let d2 = (try? $1.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast
                return d1 < d2
            }
    }

    private func inspectVideoFile(_ url: URL) -> [String: Any] {
        let attrs = try? url.resourceValues(forKeys: [.fileSizeKey, .creationDateKey])
        let createdAt = (attrs?.creationDate?.timeIntervalSince1970 ?? 0) * 1000
        let asset = AVURLAsset(url: url)
        let durationMs = max(0, CMTimeGetSeconds(asset.duration) * 1000)
        var width = 0
        var height = 0
        if let track = asset.tracks(withMediaType: .video).first {
            let size = track.naturalSize.applying(track.preferredTransform)
            width = Int(abs(size.width))
            height = Int(abs(size.height))
        }
        let hasAudio = !asset.tracks(withMediaType: .audio).isEmpty

        var dict: [String: Any] = [
            "id": url.deletingPathExtension().lastPathComponent,
            "uri": url.absoluteString,
            "title": url.deletingPathExtension().lastPathComponent,
            "sizeBytes": attrs?.fileSize ?? 0,
            "durationMs": durationMs.isFinite ? Int(durationMs) : 0,
            "width": width,
            "height": height,
            "fps": 30,
            "mimeType": "video/mp4",
            "hasMicrophone": false,
            "hasInternalAudio": hasAudio,
            "createdAt": createdAt,
        ]
        if let thumb = extractThumbnailDataUrl(for: asset) {
            dict["thumbnailDataUrl"] = thumb
        }
        return dict
    }

    private func extractThumbnailDataUrl(for asset: AVAsset) -> String? {
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 360, height: 360)
        let time = CMTime(seconds: 0.3, preferredTimescale: 600)
        guard let cgImage = try? generator.copyCGImage(at: time, actualTime: nil) else {
            return nil
        }
        let uiImage = UIImage(cgImage: cgImage)
        guard let data = uiImage.jpegData(compressionQuality: 0.76) else {
            return nil
        }
        return "data:image/jpeg;base64,\(data.base64EncodedString())"
    }

    private func sharedRecordingsDirectory() -> URL? {
        guard let container = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: appGroupIdentifier
        ) else {
            return nil
        }
        let dir = container.appendingPathComponent("AlkingRecordings", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private func availableDiskSpaceBytes() -> Int64? {
        let home = URL(fileURLWithPath: NSHomeDirectory())
        return (try? home.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?
            .volumeAvailableCapacityForImportantUsage
    }
}

// clip.swift: the macOS built-in video path for tools/video.js (AVFoundation, no ffmpeg needed).
//
//   clip probe <source>
//       prints one JSON line: { width, height (as shown, after any rotation), duration, fps, audio, rotation }
//   clip make <source> <out.mp4> <poster.jpg> --width 720 --height 1280 --bitrate 2200000
//             [--start s] [--duration s] [--poster-at s]
//       writes an upright H.264 (High) MP4 of exactly width x height (filled and centred, any rotation baked in),
//       AAC 128 kb/s stereo audio when the source has sound, index first (fast start), with no metadata at all,
//       then a JPEG poster of the frame at --poster-at. Prints one JSON line.
import Foundation
import AVFoundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers

func fail(_ m: String) -> Never { FileHandle.standardError.write(("clip: " + m + "\n").data(using: .utf8)!); exit(1) }
func json(_ d: [String: Any]) { print(String(data: try! JSONSerialization.data(withJSONObject: d, options: [.sortedKeys]), encoding: .utf8)!) }

var args = Array(CommandLine.arguments.dropFirst())
if args.count < 2 { fail("usage: clip probe <source> | clip make <source> <out.mp4> <poster.jpg> [options]") }
let mode = args.removeFirst()
let src = URL(fileURLWithPath: args.removeFirst())
var outPath = "", posterPath = ""
if mode == "make" {
    if args.count < 2 { fail("make needs <out.mp4> <poster.jpg>") }
    outPath = args.removeFirst(); posterPath = args.removeFirst()
}
var W = 720, H = 1280, bitrate = 2_200_000, start = 0.0, duration = -1.0, posterAt = 0.7
while !args.isEmpty {
    let a = args.removeFirst()
    guard let v = args.first else { fail("missing value for " + a) }
    args.removeFirst()
    switch a {
    case "--width": W = Int(v)!
    case "--height": H = Int(v)!
    case "--bitrate": bitrate = Int(v)!
    case "--start": start = Double(v)!
    case "--duration": duration = Double(v)!
    case "--poster-at": posterAt = Double(v)!
    default: fail("unknown option " + a)
    }
}

let asset = AVURLAsset(url: src, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
func load<T>(_ f: @escaping () async throws -> T) -> T {
    var r: Result<T, Error>!
    let s = DispatchSemaphore(value: 0)
    Task { do { r = .success(try await f()) } catch { r = .failure(error) }; s.signal() }
    s.wait()
    switch r! { case .success(let v): return v; case .failure(let e): fail("cannot read the source: \(e.localizedDescription)") }
}
let vTracks = load { try await asset.loadTracks(withMediaType: .video) }
let aTracks = load { try await asset.loadTracks(withMediaType: .audio) }
guard let vTrack = vTracks.first else { fail("the source has no video track") }
let natural = load { try await vTrack.load(.naturalSize) }
let pref = load { try await vTrack.load(.preferredTransform) }
let fpsRaw = load { try await vTrack.load(.nominalFrameRate) }
let total = load { try await asset.load(.duration) }.seconds
let shown = CGRect(origin: .zero, size: natural).applying(pref)
let dispW = abs(shown.width), dispH = abs(shown.height)
var rotation = Int((atan2(Double(pref.b), Double(pref.a)) * 180 / .pi).rounded())
if rotation < 0 { rotation += 360 }

if mode == "probe" {
    json(["width": Int(dispW.rounded()), "height": Int(dispH.rounded()), "duration": total, "fps": Double(fpsRaw),
          "audio": !aTracks.isEmpty, "rotation": rotation, "storedWidth": Int(natural.width), "storedHeight": Int(natural.height)])
    exit(0)
}
if mode != "make" { fail("unknown mode " + mode) }

if duration < 0 || start + duration > total { duration = max(0.1, total - start) }
let range = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: CMTime(seconds: duration, preferredTimescale: 600))
let fps = fpsRaw > 1 && fpsRaw <= 60 ? Double(fpsRaw) : 30

// Turn the stored frame upright (the source's own rotation), then scale it to fill W x H and centre it.
let scale = max(CGFloat(W) / dispW, CGFloat(H) / dispH)
var t = pref.concatenating(CGAffineTransform(translationX: -shown.minX, y: -shown.minY))
t = t.concatenating(CGAffineTransform(scaleX: scale, y: scale))
t = t.concatenating(CGAffineTransform(translationX: (CGFloat(W) - dispW * scale) / 2, y: (CGFloat(H) - dispH * scale) / 2))
let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: vTrack)
layer.setTransform(t, at: .zero)
let instruction = AVMutableVideoCompositionInstruction()
instruction.timeRange = CMTimeRange(start: .zero, duration: CMTime(seconds: total + 1, preferredTimescale: 600))
instruction.layerInstructions = [layer]
let comp = AVMutableVideoComposition()
comp.renderSize = CGSize(width: W, height: H)
comp.frameDuration = CMTime(value: 1, timescale: CMTimeScale(fps.rounded()))
comp.instructions = [instruction]

let reader = try! AVAssetReader(asset: asset)
reader.timeRange = range
let vOut = AVAssetReaderVideoCompositionOutput(videoTracks: [vTrack], videoSettings: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange])
vOut.videoComposition = comp
vOut.alwaysCopiesSampleData = false
reader.add(vOut)
var aOut: AVAssetReaderAudioMixOutput? = nil
if !aTracks.isEmpty {
    let o = AVAssetReaderAudioMixOutput(audioTracks: aTracks, audioSettings: [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2,
        AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
    reader.add(o); aOut = o
}

let outURL = URL(fileURLWithPath: outPath)
try? FileManager.default.removeItem(at: outURL)
let writer = try! AVAssetWriter(outputURL: outURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true          // index (moov) before the picture data
writer.metadata = []
let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: bitrate,
                                      AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                                      AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCABAC,
                                      AVVideoMaxKeyFrameIntervalKey: Int(fps.rounded()) * 2,
                                      AVVideoAllowFrameReorderingKey: true]])
vIn.expectsMediaDataInRealTime = false
writer.add(vIn)
var aIn: AVAssetWriterInput? = nil
if aOut != nil {
    let a = AVAssetWriterInput(mediaType: .audio, outputSettings: [
        AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 128_000])
    a.expectsMediaDataInRealTime = false
    writer.add(a); aIn = a
}
guard reader.startReading() else { fail("cannot read the source: \(String(describing: reader.error))") }
guard writer.startWriting() else { fail("cannot write: \(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

// Samples keep their source times; shift them so the clip starts at zero.
let shift = range.start
func retimed(_ sb: CMSampleBuffer) -> CMSampleBuffer? {
    var count: CMItemCount = 0
    CMSampleBufferGetSampleTimingInfoArray(sb, entryCount: 0, arrayToFill: nil, entriesNeededOut: &count)
    var timing = [CMSampleTimingInfo](repeating: CMSampleTimingInfo(), count: count)
    CMSampleBufferGetSampleTimingInfoArray(sb, entryCount: count, arrayToFill: &timing, entriesNeededOut: &count)
    for i in 0..<timing.count {
        if timing[i].presentationTimeStamp.isValid { timing[i].presentationTimeStamp = timing[i].presentationTimeStamp - shift }
        if timing[i].decodeTimeStamp.isValid { timing[i].decodeTimeStamp = timing[i].decodeTimeStamp - shift }
    }
    var out: CMSampleBuffer?
    CMSampleBufferCreateCopyWithNewTiming(allocator: nil, sampleBuffer: sb, sampleTimingEntryCount: count, sampleTimingArray: &timing, sampleBufferOut: &out)
    return out
}
let group = DispatchGroup()
var frames = 0
func pump(_ input: AVAssetWriterInput, _ output: AVAssetReaderOutput, _ label: String, _ isVideo: Bool) {
    group.enter()
    input.requestMediaDataWhenReady(on: DispatchQueue(label: label)) {
        while input.isReadyForMoreMediaData {
            guard let sb = output.copyNextSampleBuffer() else { input.markAsFinished(); group.leave(); return }
            if CMSampleBufferGetPresentationTimeStamp(sb) < shift { continue }
            if let r = retimed(sb) {
                if !input.append(r) { input.markAsFinished(); group.leave(); return }
                if isVideo { frames += 1 }
            }
        }
    }
}
pump(vIn, vOut, "video", true)
if let a = aIn, let o = aOut { pump(a, o, "audio", false) }
group.wait()
if reader.status == .failed { writer.cancelWriting(); fail("reading the source failed: \(String(describing: reader.error))") }
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
// the fast-start rewrite can leave a "<name>.sb-XXXX" scratch copy next to the output
let dir = outURL.deletingLastPathComponent()
for f in (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? [] where f.hasPrefix(outURL.lastPathComponent + ".sb-") {
    try? FileManager.default.removeItem(at: dir.appendingPathComponent(f))
}
if writer.status != .completed { fail("writing failed: \(String(describing: writer.error))") }

// Poster: the frame at --poster-at from the finished clip, so it matches the clip exactly.
let made = AVURLAsset(url: outURL)
let gen = AVAssetImageGenerator(asset: made)
gen.appliesPreferredTrackTransform = true
gen.requestedTimeToleranceBefore = .zero
gen.requestedTimeToleranceAfter = .zero
gen.maximumSize = CGSize(width: W, height: H)
let at = CMTime(seconds: min(posterAt, max(0, duration - 0.1)), preferredTimescale: 600)
let img: CGImage = load { try await gen.image(at: at).image }
let pURL = URL(fileURLWithPath: posterPath)
try? FileManager.default.removeItem(at: pURL)
guard let dest = CGImageDestinationCreateWithURL(pURL as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { fail("cannot write the poster") }
CGImageDestinationAddImage(dest, img, [kCGImageDestinationLossyCompressionQuality: 0.82] as CFDictionary)
if !CGImageDestinationFinalize(dest) { fail("cannot write the poster") }

json(["out": outPath, "poster": posterPath, "width": W, "height": H, "frames": frames, "duration": duration,
      "posterWidth": img.width, "posterHeight": img.height])

// qr-decode.swift — reads QR codes back with Apple's own decoders (Vision and Core Image).
//
// It exists so tools/test-qr.js can prove that assets/js/qr.js makes symbols a real reader accepts.
// Nothing in here shares code with the encoder: the pictures go in, Apple's frameworks say what they hold.
//
//   swift tools/qr-decode.swift <list-file>
//
// <list-file> has one image path per line (.png, or .svg which is drawn at 8 pixels per module on a
// black backdrop, so an SVG that forgot its own light background and quiet zone cannot be read).
// One JSON line comes out per image:
//   {"file": "...", "vision": [reading, ...], "coreimage": [reading, ...]}
// A reading is what the decoder found in one symbol:
//   text       the decoded string, as hex of its UTF-8 bytes
//   version    1-40          mask   0-7          ec   "L" | "M" | "Q" | "H"
//   codewords  the data codewords after error correction, as hex (mode, length, bytes, padding)

import AppKit
import CoreImage
import Vision

let svgScale: CGFloat = 8

func hex(_ data: Data) -> String { data.map { String(format: "%02x", $0) }.joined() }

func loadImage(_ path: String) -> CGImage? {
    let url = URL(fileURLWithPath: path)
    if !path.hasSuffix(".svg") {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }
    // The SVG has a viewBox and no width or height, so its natural size is the viewBox: one unit per module.
    guard let image = NSImage(contentsOf: url) else { return nil }
    let width = Int(image.size.width * svgScale), height = Int(image.size.height * svgScale)
    guard width > 0, height > 0,
          let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    context.setFillColor(CGColor(gray: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
    image.draw(in: NSRect(x: 0, y: 0, width: width, height: height))
    NSGraphicsContext.current = nil
    return context.makeImage()
}

func reading(_ text: String?, _ symbol: CIQRCodeDescriptor?) -> [String: Any] {
    var out: [String: Any] = [:]
    if let text = text { out["text"] = hex(Data(text.utf8)) }
    if let symbol = symbol {
        out["version"] = symbol.symbolVersion
        out["mask"] = Int(symbol.maskPattern)
        out["ec"] = String(UnicodeScalar(UInt8(symbol.errorCorrectionLevel.rawValue)))   // the raw value is the ASCII letter
        out["codewords"] = hex(symbol.errorCorrectedPayload)
    }
    return out
}

// Decoder 1: the Vision framework, Apple's current barcode reader.
func readWithVision(_ image: CGImage) -> [[String: Any]] {
    let request = VNDetectBarcodesRequest()
    request.symbologies = [.qr]
    do { try VNImageRequestHandler(cgImage: image, options: [:]).perform([request]) } catch { return [["error": "\(error)"]] }
    return (request.results ?? []).map { reading($0.payloadStringValue, $0.barcodeDescriptor as? CIQRCodeDescriptor) }
}

// Decoder 2: Core Image's older QR detector.
let detector = CIDetector(ofType: CIDetectorTypeQRCode, context: CIContext(), options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])
func readWithCoreImage(_ image: CGImage) -> [[String: Any]] {
    guard let detector = detector else { return [["error": "CIDetector is not available"]] }
    return detector.features(in: CIImage(cgImage: image)).compactMap { $0 as? CIQRCodeFeature }
        .map { reading($0.messageString, $0.symbolDescriptor) }
}

guard CommandLine.arguments.count == 2, let list = try? String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8) else {
    FileHandle.standardError.write(Data("usage: swift qr-decode.swift <file with one image path per line>\n".utf8))
    exit(2)
}
for path in list.split(separator: "\n").map(String.init) where !path.isEmpty {
    autoreleasepool {
        var line: [String: Any] = ["file": path]
        if let image = loadImage(path) {
            line["vision"] = readWithVision(image)
            line["coreimage"] = readWithCoreImage(image)
        } else {
            line["error"] = "could not open the image"
        }
        let json = try! JSONSerialization.data(withJSONObject: line, options: [.sortedKeys])
        print(String(data: json, encoding: .utf8)!)
    }
}

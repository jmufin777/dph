import AppKit
import Foundation
import Vision

struct LineOut: Encodable {
    let text: String
    let confidence: Double
    let bbox: BBox
}

struct BBox: Encodable {
    let x: Double
    let y: Double
    let w: Double
    let h: Double
}

struct ResultOut: Encodable {
    let text: String
    let lines: [LineOut]
    let engine: String
}

guard CommandLine.arguments.count >= 2 else {
    fputs("usage: ocr <image-path>\n", stderr)
    exit(2)
}

let url = URL(fileURLWithPath: CommandLine.arguments[1])
guard let image = NSImage(contentsOf: url),
      let tiff = image.tiffRepresentation,
      let bitmap = NSBitmapImageRep(data: tiff),
      let cgImage = bitmap.cgImage
else {
    fputs("cannot read image\n", stderr)
    exit(3)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
if #available(macOS 13.0, *) {
    request.automaticallyDetectsLanguage = true
}
request.recognitionLanguages = ["cs-CZ", "sk-SK", "en-US", "de-DE"]

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
do {
    try handler.perform([request])
} catch {
    fputs("vision: \(error)\n", stderr)
    exit(4)
}

var lines: [LineOut] = []
for observation in request.results ?? [] {
    guard let candidate = observation.topCandidates(1).first else { continue }
    let box = observation.boundingBox
    lines.append(
        LineOut(
            text: candidate.string,
            confidence: Double(candidate.confidence),
            bbox: BBox(x: box.origin.x, y: box.origin.y, w: box.size.width, h: box.size.height)
        )
    )
}

let joined = lines.map(\.text).joined(separator: "\n")
let payload = ResultOut(text: joined, lines: lines, engine: "mac-vision")
let data = try JSONEncoder().encode(payload)
FileHandle.standardOutput.write(data)
FileHandle.standardOutput.write(Data("\n".utf8))

import CoreImage
import Foundation
import ImageIO
import Vision
import zlib

func fail(_ message: String, _ code: Int32) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(code)
}

// ImageIO tolerates damaged IDAT chunks, sometimes producing an empty image.
func validChunks(_ data: Data) -> Bool {
    guard data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]) else { return false }
    return data.withUnsafeBytes { bytes in
        func word(_ index: Int) -> UInt32 {
            UInt32(bigEndian: bytes.loadUnaligned(fromByteOffset: index, as: UInt32.self))
        }
        let start = bytes.bindMemory(to: Bytef.self).baseAddress!
        var index = 8
        while index + 12 <= bytes.count {
            let size = Int(word(index))
            let end = index + 12 + size
            guard end <= bytes.count,
                  crc32(0, start + index + 4, uInt(size + 4)) == word(end - 4)
            else { return false }
            if word(index + 4) == 0x49454E44 { return size == 0 && end == bytes.count } // IEND
            index = end
        }
        return false
    }
}

func readPNG() throws -> CGImage {
    let limit = 24 * 1024 * 1024
    var data = Data()
    while let chunk = try FileHandle.standardInput.read(upToCount: 65536), !chunk.isEmpty {
        guard data.count + chunk.count <= limit else { fail("PNG exceeds 24 MiB", 2) }
        data.append(chunk)
    }

    let options = [kCGImageSourceShouldCache: false] as CFDictionary
    guard validChunks(data),
          let source = CGImageSourceCreateWithData(data as CFData, options),
          CGImageSourceGetType(source) as String? == "public.png",
          CGImageSourceGetCount(source) == 1,
          let info = CGImageSourceCopyPropertiesAtIndex(source, 0, options) as? [CFString: Any],
          let width = info[kCGImagePropertyPixelWidth] as? Int,
          let height = info[kCGImagePropertyPixelHeight] as? Int,
          (1...2048).contains(width), (1...2048).contains(height)
    else { fail("Expected a single PNG up to 2048 x 2048", 2) }

    let decode = [kCGImageSourceShouldCacheImmediately: true] as CFDictionary
    guard let image = CGImageSourceCreateImageAtIndex(source, 0, decode),
          image.width == width, image.height == height,
          CGImageSourceGetStatusAtIndex(source, 0) == .statusComplete
    else { fail("Cannot decode PNG", 2) }
    return image
}

@available(macOS 14.0, *)
func masks(for image: CGImage) throws -> [String] {
    let handler = VNImageRequestHandler(cgImage: image)
    let request = VNGenerateForegroundInstanceMaskRequest()
    try handler.perform([request])
    guard let observation = request.results?.first else { return [] }

    let instances = observation.allInstances
    var groups = instances.prefix(5).map { IndexSet(integer: $0) }
    if instances.count > 5 { groups.append(IndexSet(instances.dropFirst(5))) }
    let context = CIContext()
    let gray = CGColorSpaceCreateDeviceGray()
    return try groups.map { group in
        try autoreleasepool {
            let mask = try observation.generateScaledMaskForImage(forInstances: group, from: handler)
            let pixels = CIImage(cvPixelBuffer: mask)
            guard let png = context.pngRepresentation(of: pixels, format: .L8, colorSpace: gray)
            else { fail("Cannot encode mask", 1) }
            return png.base64EncodedString()
        }
    }
}

guard #available(macOS 14.0, *) else { fail("macOS 14 or newer required", 3) }
do {
    let result = try masks(for: readPNG())
    let encoder = JSONEncoder()
    encoder.outputFormatting = .withoutEscapingSlashes
    FileHandle.standardOutput.write(try encoder.encode(["masks": result]))
} catch {
    fail("Foreground segmentation failed", 1)
}

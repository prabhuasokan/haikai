import RealityKit
import UIKit

enum Palette {
    static let ivory = UIColor(red: 0.955, green: 0.915, blue: 0.775, alpha: 1)
    static let ink = UIColor(red: 0.20, green: 0.19, blue: 0.19, alpha: 1)
    static let red = UIColor(red: 0.69, green: 0.12, blue: 0.17, alpha: 1)
}

enum Textures {
    /// A square ivory face with the word printed on it.
    static func faceImage(_ face: Face, side: CGFloat = 384) -> CGImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format)
        let image = renderer.image { ctx in
            Palette.ivory.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: side, height: side))
            guard !face.text.isEmpty else { return }

            // Prompts stack one word per line, like the printed cubes.
            let text = face.isPrompt ? face.text.replacingOccurrences(of: " ", with: "\n") : face.text
            let paragraph = NSMutableParagraphStyle()
            paragraph.alignment = .center
            paragraph.lineHeightMultiple = 0.88

            let maxWidth = side * 0.86
            let maxHeight = side * 0.80
            var size: CGFloat = face.isPrompt ? side * 0.21 : side * 0.25
            var attributed = NSAttributedString()
            var bounds = CGRect.zero
            while size > 12 {
                let font = UIFont(name: "HelveticaNeue-CondensedBold", size: size)
                    ?? UIFont.systemFont(ofSize: size, weight: .bold)
                attributed = NSAttributedString(string: text, attributes: [
                    .font: font,
                    .foregroundColor: face.isPrompt ? Palette.red : Palette.ink,
                    .paragraphStyle: paragraph,
                    .kern: size * 0.01,
                ])
                bounds = attributed.boundingRect(
                    with: CGSize(width: 4000, height: 4000),
                    options: [.usesLineFragmentOrigin], context: nil)
                if bounds.width <= maxWidth && bounds.height <= maxHeight { break }
                size -= 3
            }
            attributed.draw(in: CGRect(
                x: 0, y: (side - bounds.height) / 2,
                width: side, height: bounds.height + 2))
        }
        return image.cgImage!
    }

    static func faceMaterial(_ face: Face) -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        if let texture = try? TextureResource.generate(
            from: faceImage(face), options: .init(semantic: .color)) {
            material.baseColor = .init(tint: .white, texture: .init(texture))
        } else {
            material.baseColor = .init(tint: Palette.ivory)
        }
        material.roughness = 0.38
        material.metallic = 0.0
        material.clearcoat = .init(floatLiteral: 0.5)
        material.clearcoatRoughness = .init(floatLiteral: 0.2)
        return material
    }

    /// Studio environment: a soft warm light overhead, a dark oxblood backdrop
    /// at eye level, and a dim warm floor. Used for lighting and as the backdrop.
    static func environment() -> EnvironmentResource? {
        let size = CGSize(width: 1024, height: 512)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
            let colors = [
                UIColor(red: 1.00, green: 0.97, blue: 0.90, alpha: 1),
                UIColor(red: 0.95, green: 0.88, blue: 0.78, alpha: 1),
                UIColor(red: 0.30, green: 0.10, blue: 0.11, alpha: 1),
                UIColor(red: 0.17, green: 0.045, blue: 0.06, alpha: 1),
                UIColor(red: 0.10, green: 0.03, blue: 0.04, alpha: 1),
                UIColor(red: 0.30, green: 0.20, blue: 0.16, alpha: 1),
            ].map(\.cgColor) as CFArray
            let stops: [CGFloat] = [0, 0.22, 0.40, 0.50, 0.62, 1]
            let gradient = CGGradient(
                colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: stops)!
            ctx.cgContext.drawLinearGradient(
                gradient, start: .zero, end: CGPoint(x: 0, y: size.height), options: [])
        }
        guard let cg = image.cgImage else { return nil }
        return try? EnvironmentResource(equirectangular: cg, withName: "studio")
    }
}

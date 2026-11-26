import Observation
import RealityKit
import SwiftUI
import UIKit
import simd

private func quat(_ degrees: Float, _ axis: SIMD3<Float>) -> simd_quatf {
    simd_quatf(angle: degrees * .pi / 180, axis: axis)
}

/// Face order: 0 +Z, 1 -Z, 2 +X, 3 -X, 4 +Y, 5 -Y.
private let faceRotations: [simd_quatf] = [
    quat(0, [0, 1, 0]), quat(180, [0, 1, 0]),
    quat(90, [0, 1, 0]), quat(-90, [0, 1, 0]),
    quat(-90, [1, 0, 0]), quat(90, [1, 0, 0]),
]
private let faceNormals: [SIMD3<Float>] = [
    [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0],
]
/// Rotation that brings face `i` to the front with its word upright.
private func frontRotation(_ face: Int) -> simd_quatf { faceRotations[face].inverse }

private struct Cube {
    let entity: Entity
    let faces: [Face]
    var slot: Int
    var inTray = false
    var frontFace = 0
    var homeRot: simd_quatf

    var pos: SIMD3<Float>
    var vel: SIMD3<Float> = .zero
    var rot: simd_quatf
    var scale: Float = 1

    var targetPos: SIMD3<Float>
    var targetRot: simd_quatf
    var targetScale: Float = 1
    /// Seconds to hold still before chasing the target (for staggered motion).
    var delay: Float = 0
}

@MainActor
@Observable
final class CubeModel {
    // MARK: Observable state for the overlay

    private(set) var lineTexts: [String] = ["", "", ""]
    private(set) var lineSyllables: [Int] = [0, 0, 0]
    var activeLine = 0
    /// Screen y of the three tray rows, in points.
    private(set) var rowScreenY: [CGFloat] = [0, 0, 0]
    private(set) var pickedCount = 0
    var hasPicked: Bool { pickedCount > 0 }
    static let targets = [5, 7, 5]
    private(set) var isComposing = false
    /// How the last automatic haiku was made; empty until Compose is used.
    private(set) var composerNote = ""
    /// Bumped each time a cube is refused, to flash the line counts.
    private(set) var refusals = 0
    /// The reading shown under the haiku after Unfold; empty until asked for.
    private(set) var reading = HaikuReading.empty
    private(set) var isReading = false
    var canUnfold: Bool { pickedCount >= 2 && reading.isEmpty && !isReading && !isComposing }

    // MARK: Scene

    @ObservationIgnored let root = Entity()
    @ObservationIgnored private let blockRoot = Entity()
    @ObservationIgnored private let camera = PerspectiveCamera()
    @ObservationIgnored private var cubes: [Cube] = []
    @ObservationIgnored private var lines: [[Int]] = [[], [], []]
    @ObservationIgnored var updateSubscription: EventSubscription?

    // Block layout
    private let columns = 7, rows = 3, layers = 3
    private let pitch: Float = 1.03
    private let fov: Float = 30

    // Camera frame, in world units at the z = 0 plane.
    @ObservationIgnored private var viewSize = CGSize(width: 402, height: 874)
    @ObservationIgnored private var distance: Float = 36
    @ObservationIgnored private var halfW: Float = 4.5
    @ObservationIgnored private var halfH: Float = 9.8
    @ObservationIgnored private var blockCenter: SIMD3<Float> = [0, 4, 0]
    @ObservationIgnored private var rowY: [Float] = [-3, -4.8, -6.6]

    // Block spin
    @ObservationIgnored private var blockRot = quat(-28, [0, 1, 0]) * quat(0, [1, 0, 0])
    @ObservationIgnored private var spin: SIMD2<Float> = .zero   // rad/s: yaw, pitch
    @ObservationIgnored private var idleTime: Float = 0

    // Touch
    private enum Touch { case none, block, trayCube(Int) }
    @ObservationIgnored private var touch: Touch = .none
    @ObservationIgnored private var lastTranslation: CGSize = .zero
    @ObservationIgnored private var lastMoveTime: TimeInterval = 0

    @ObservationIgnored private let pickHaptic = UIImpactFeedbackGenerator(style: .rigid)
    @ObservationIgnored private let softHaptic = UIImpactFeedbackGenerator(style: .soft)

    init() {
        blockRot = quat(18, [1, 0, 0]) * quat(-28, [0, 1, 0])
        buildScene()
    }

    // MARK: Building

    private func slotPosition(_ slot: Int) -> SIMD3<Float> {
        let x = slot % columns
        let y = (slot / columns) % rows
        let z = slot / (columns * rows)
        return [
            (Float(x) - Float(columns - 1) / 2) * pitch,
            (Float(y) - Float(rows - 1) / 2) * pitch,
            (Float(z) - Float(layers - 1) / 2) * pitch,
        ]
    }

    private func randomHomeRotation() -> simd_quatf {
        quat(Float(Int.random(in: 0..<4)) * 90, [0, 0, 1]) * frontRotation(Int.random(in: 0..<6))
    }

    private func buildScene() {
        root.addChild(blockRoot)

        camera.camera = PerspectiveCameraComponent(near: 4, far: 200, fieldOfViewInDegrees: fov)
        root.addChild(camera)

        let key = DirectionalLight()
        key.light.intensity = 3900
        key.light.color = UIColor(red: 1, green: 0.96, blue: 0.88, alpha: 1)
        key.shadow = DirectionalLightComponent.Shadow(maximumDistance: 70, depthBias: 3)
        key.look(at: .zero, from: [-7, 11, 14], relativeTo: nil)
        root.addChild(key)

        let fill = DirectionalLight()
        fill.light.intensity = 1300
        fill.light.color = UIColor(red: 1, green: 0.85, blue: 0.8, alpha: 1)
        fill.look(at: .zero, from: [9, -2, 10], relativeTo: nil)
        root.addChild(fill)

        let corner: Float = 0.085
        let bodyMesh = MeshResource.generateBox(size: 1, cornerRadius: corner)
        let labelSide = 1 - corner * 2 + 0.02
        let labelMesh = MeshResource.generatePlane(width: labelSide, height: labelSide, cornerRadius: 0.03)
        let bodyMaterial = Textures.faceMaterial(Face(text: ""))

        let count = columns * rows * layers
        let slots = Array(0..<count).shuffled()
        for (index, faces) in WordSet.cubes(count: count).enumerated() {
            let entity = Entity()
            entity.addChild(ModelEntity(mesh: bodyMesh, materials: [bodyMaterial]))
            for (f, face) in faces.enumerated() where !face.text.isEmpty {
                let label = ModelEntity(mesh: labelMesh, materials: [Textures.faceMaterial(face)])
                label.orientation = faceRotations[f]
                label.position = faceNormals[f] * 0.5015
                entity.addChild(label)
            }
            blockRoot.addChild(entity)

            let slot = slots[index]
            let home = slotPosition(slot)
            let rot = randomHomeRotation()
            // Start scattered and small; the springs assemble the block.
            let scatter = home * 3.2 + SIMD3<Float>.random(in: -3...3)
            var cube = Cube(
                entity: entity, faces: faces, slot: slot, homeRot: rot,
                pos: scatter, rot: randomHomeRotation() * quat(40, [1, 1, 0]),
                targetPos: home, targetRot: rot)
            cube.scale = 0.01
            cube.delay = 0.25 + Float(slot % columns) * 0.045 + Float.random(in: 0...0.25)
            cubes.append(cube)
        }
        spin = [1.1, 0]
        applyBlockTransform()
        for i in cubes.indices { apply(i) }
    }

    // MARK: Layout

    func setViewSize(_ size: CGSize) {
        guard size.width > 10, size.height > 10 else { return }
        viewSize = size
        let aspect = Float(size.width / size.height)
        let tanHalf = tan(fov * .pi / 360)
        halfW = 4.7
        distance = halfW / (tanHalf * aspect)
        halfH = distance * tanHalf
        camera.position = [0, 0, distance]
        blockCenter = [0, halfH * 0.46, 0]
        rowY = [-0.16, -0.33, -0.50].map { $0 * halfH }
        rowScreenY = rowY.map { CGFloat(0.5 - $0 / (2 * halfH)) * size.height }
        applyBlockTransform()
        layoutTray()
    }

    private func layoutTray() {
        for (lineIndex, line) in lines.enumerated() {
            let n = Float(line.count)
            guard n > 0 else { continue }
            let usable = halfW * 2 * 0.90
            let scale = min(1.32, usable / (n * 1.07))
            for (i, cubeIndex) in line.enumerated() {
                let x = (Float(i) - (n - 1) / 2) * scale * 1.07
                cubes[cubeIndex].targetPos = [x, rowY[lineIndex], 0]
                cubes[cubeIndex].targetScale = scale
            }
        }
    }

    private func publishLines() {
        pickedCount = lines.reduce(0) { $0 + $1.count }
        // Any change to the haiku makes the old reading stale.
        reading = .empty
        isReading = false
        lineTexts = lines.map { line in
            line.map { cubes[$0].faces[cubes[$0].frontFace].text }
                .filter { !$0.isEmpty }.joined(separator: " ")
        }
        lineSyllables = lines.map { line in
            line.reduce(0) { $0 + Syllables.count(cubes[$1].faces[cubes[$1].frontFace].text) }
        }
    }

    // MARK: Frame update

    func tick(_ rawDt: Float) {
        let dt = min(rawDt, 1 / 30)

        // Block spin with inertia, plus a slow drift when left alone.
        if case .block = touch {} else {
            idleTime += dt
            if isComposing { spin.x += (1.6 - spin.x) * (1 - exp(-dt * 3)) }
            let angle = spin * dt
            if simd_length(angle) > 1e-6 {
                blockRot = quat(angle.x * 180 / .pi, [0, 1, 0]) * quat(angle.y * 180 / .pi, [1, 0, 0]) * blockRot
            }
            spin *= exp(-dt * 2.2)
            if idleTime > 2.5 {
                let drift: Float = 0.07 * min(1, (idleTime - 2.5) / 2)
                blockRot = simd_quatf(angle: drift * dt, axis: [0, 1, 0]) * blockRot
            }
            blockRot = blockRot.normalized
        }
        applyBlockTransform()

        let stiffness: Float = 110
        let damping: Float = 2 * sqrt(stiffness) * 0.72
        for i in cubes.indices {
            if cubes[i].delay > 0 {
                cubes[i].delay -= dt
                cubes[i].pos += cubes[i].vel * dt
                cubes[i].vel *= exp(-dt * 4)
                apply(i)
                continue
            }
            var target = cubes[i].targetPos
            if cubes[i].inTray {
                // Arc toward the camera while travelling so cubes clear the block.
                let remaining = simd_length(cubes[i].targetPos - cubes[i].pos)
                target.z += min(3.5, remaining * 0.6)
            }
            let acceleration = (target - cubes[i].pos) * stiffness - cubes[i].vel * damping
            cubes[i].vel += acceleration * dt
            cubes[i].pos += cubes[i].vel * dt
            cubes[i].rot = simd_slerp(cubes[i].rot, cubes[i].targetRot, 1 - exp(-dt * 9))
            cubes[i].scale += (cubes[i].targetScale - cubes[i].scale) * (1 - exp(-dt * 10))
            apply(i)
        }
    }

    private func applyBlockTransform() {
        blockRoot.transform = Transform(scale: .one, rotation: blockRot, translation: blockCenter)
    }

    private func apply(_ i: Int) {
        cubes[i].entity.transform = Transform(
            scale: SIMD3(repeating: cubes[i].scale), rotation: cubes[i].rot, translation: cubes[i].pos)
    }

    // MARK: Picking

    private func ray(at point: CGPoint) -> (origin: SIMD3<Float>, direction: SIMD3<Float>) {
        let nx = Float(point.x / viewSize.width) * 2 - 1
        let ny = 1 - Float(point.y / viewSize.height) * 2
        let origin: SIMD3<Float> = [0, 0, distance]
        let onPlane: SIMD3<Float> = [nx * halfW, ny * halfH, 0]
        return (origin, simd_normalize(onPlane - origin))
    }

    /// Nearest cube under the point, and which of its faces was touched.
    private func hitTest(_ point: CGPoint) -> (cube: Int, face: Int)? {
        let world = ray(at: point)
        let blockInverse = blockRot.inverse
        let blockOrigin = blockInverse.act(world.origin - blockCenter)
        let blockDirection = blockInverse.act(world.direction)

        var best: (cube: Int, face: Int, t: Float)?
        for (i, cube) in cubes.enumerated() {
            let o = cube.inTray ? world.origin : blockOrigin
            let d = cube.inTray ? world.direction : blockDirection
            let inverse = cube.rot.inverse
            let localO = inverse.act(o - cube.pos)
            let localD = inverse.act(d)
            guard let hit = Self.intersect(origin: localO, direction: localD, half: 0.5 * cube.scale)
            else { continue }
            if best == nil || hit.t < best!.t { best = (i, hit.face, hit.t) }
        }
        return best.map { ($0.cube, $0.face) }
    }

    private static func intersect(
        origin: SIMD3<Float>, direction: SIMD3<Float>, half: Float
    ) -> (t: Float, face: Int)? {
        var tMin = -Float.infinity, tMax = Float.infinity
        var axis = 0
        var positive = true
        for a in 0..<3 {
            if abs(direction[a]) < 1e-6 {
                if abs(origin[a]) > half { return nil }
                continue
            }
            var t1 = (-half - origin[a]) / direction[a]
            var t2 = (half - origin[a]) / direction[a]
            var enteredPositive = false
            if t1 > t2 { swap(&t1, &t2); enteredPositive = true }
            if t1 > tMin { tMin = t1; axis = a; positive = enteredPositive }
            tMax = min(tMax, t2)
            if tMin > tMax { return nil }
        }
        guard tMin > 0 else { return nil }
        let face = [positive ? 2 : 3, positive ? 4 : 5, positive ? 0 : 1][axis]
        return (tMin, face)
    }

    // MARK: Touch handling

    func touchBegan(at point: CGPoint) {
        lastTranslation = .zero
        lastMoveTime = CACurrentMediaTime()
        idleTime = 0
        if let hit = hitTest(point), cubes[hit.cube].inTray {
            touch = .trayCube(hit.cube)
        } else {
            touch = .block
            spin = .zero
        }
    }

    func touchMoved(translation: CGSize) {
        guard case .block = touch else { return }
        let dx = Float(translation.width - lastTranslation.width)
        let dy = Float(translation.height - lastTranslation.height)
        lastTranslation = translation
        let now = CACurrentMediaTime()
        let dt = Float(max(now - lastMoveTime, 1 / 240))
        lastMoveTime = now

        let radiansPerPoint: Float = 0.0085
        let yaw = dx * radiansPerPoint, pitch = dy * radiansPerPoint
        blockRot = (simd_quatf(angle: yaw, axis: [0, 1, 0]) * simd_quatf(angle: pitch, axis: [1, 0, 0]) * blockRot).normalized
        let instant = SIMD2<Float>(yaw, pitch) / dt
        spin = spin * 0.6 + instant * 0.4
    }

    func touchEnded(at point: CGPoint, translation: CGSize) {
        let moved = hypot(translation.width, translation.height)
        let current = touch
        touch = .none
        idleTime = 0

        switch current {
        case .trayCube(let index):
            if moved < 10 {
                returnToBlock(index)
            } else {
                roll(index, translation: translation)
            }
        case .block:
            if CACurrentMediaTime() - lastMoveTime > 0.08 { spin = .zero }
            let speed = simd_length(spin)
            if speed > 14 { spin *= 14 / speed }
            if moved < 10 {
                spin = .zero
                if !isComposing, let hit = hitTest(point), !cubes[hit.cube].inTray {
                    pick(hit.cube, face: hit.face)
                }
            }
        case .none:
            break
        }
    }

    // MARK: Actions

    private func pick(_ index: Int, face: Int, line: Int? = nil) {
        guard !cubes[index].inTray else { return }
        if let line {
            activeLine = line
        } else {
            // Strict 5-7-5: a cube only lands on a line it fits. Try the active line,
            // then the ones after it; if it fits nowhere, it stays in the block.
            let weight = Syllables.count(cubes[index].faces[face].text)
            guard let home = (0..<3).map({ (activeLine + $0) % 3 }).first(where: { hasRoom($0, for: weight) })
            else {
                cubes[index].vel += simd_normalize(cubes[index].pos) * 2.6
                refuse()
                return
            }
            activeLine = home
        }

        // Re-parent from the spinning block to the still world, keeping its pose.
        cubes[index].pos = blockCenter + blockRot.act(cubes[index].pos)
        cubes[index].rot = blockRot * cubes[index].rot
        cubes[index].vel = blockRot.act(cubes[index].vel)
        cubes[index].entity.setParent(root)
        cubes[index].inTray = true
        cubes[index].delay = 0
        cubes[index].frontFace = face
        cubes[index].targetRot = quat(Float.random(in: -2.5...2.5), [0, 0, 1]) * frontRotation(face)
        lines[activeLine].append(index)

        layoutTray()
        publishLines()
        pickHaptic.impactOccurred(intensity: 0.8)

        // Move on once the line has its syllables.
        if line == nil, lineSyllables[activeLine] >= Self.targets[activeLine], activeLine < 2,
           lines[activeLine + 1].isEmpty {
            activeLine += 1
        }
    }

    private func returnToBlock(_ index: Int, delay: Float = 0) {
        guard cubes[index].inTray else { return }
        let inverse = blockRot.inverse
        cubes[index].pos = inverse.act(cubes[index].pos - blockCenter)
        cubes[index].rot = inverse * cubes[index].rot
        cubes[index].vel = inverse.act(cubes[index].vel)
        cubes[index].entity.setParent(blockRoot)
        cubes[index].inTray = false
        cubes[index].delay = delay
        cubes[index].targetPos = slotPosition(cubes[index].slot)
        cubes[index].targetRot = cubes[index].homeRot
        cubes[index].targetScale = 1
        for l in lines.indices { lines[l].removeAll { $0 == index } }
        layoutTray()
        publishLines()
        softHaptic.impactOccurred()
    }

    /// Swipe a tray cube to turn it to a neighbouring face.
    private func roll(_ index: Int, translation: CGSize) {
        let horizontal = abs(translation.width) > abs(translation.height)
        let turn: simd_quatf = horizontal
            ? quat(translation.width > 0 ? 90 : -90, [0, 1, 0])
            : quat(translation.height > 0 ? 90 : -90, [1, 0, 0])
        let rolled = turn * frontRotation(cubes[index].frontFace)
        let front = (0..<6).max { a, b in
            rolled.act(faceNormals[a]).z < rolled.act(faceNormals[b]).z
        } ?? 0
        // Turning to a longer word must not push the line past its count.
        let change = Syllables.count(cubes[index].faces[front].text)
            - Syllables.count(cubes[index].faces[cubes[index].frontFace].text)
        if let line = lines.firstIndex(where: { $0.contains(index) }),
           lineSyllables[line] + change > Self.targets[line] {
            if horizontal {
                cubes[index].vel.x += translation.width > 0 ? 3 : -3
            } else {
                cubes[index].vel.y += translation.height > 0 ? -3 : 3
            }
            refuse()
            return
        }
        cubes[index].frontFace = front
        cubes[index].targetRot = frontRotation(front)
        publishLines()
        softHaptic.impactOccurred()
    }

    /// Whether a line can take another cube worth `weight` syllables.
    private func hasRoom(_ line: Int, for weight: Int) -> Bool {
        lines[line].count < Self.targets[line] && lineSyllables[line] + weight <= Self.targets[line]
    }

    /// A cube that does not fit: a warning tap and a flash on the line counts.
    private func refuse() {
        refusals += 1
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
    }

    func clear() {
        var delay: Float = 0
        for line in lines {
            for index in line {
                returnToBlock(index, delay: delay)
                delay += 0.035
            }
        }
        activeLine = 0
    }

    /// Compose a haiku automatically and fly its cubes out one by one.
    func compose() {
        guard !isComposing else { return }
        isComposing = true
        composerNote = ""
        clear()
        idleTime = 0
        let inventory = cubes.map { $0.faces.map(\.text) }
        Task { @MainActor in
            async let pause: Void? = try? Task.sleep(for: .milliseconds(700))
            let plan = await HaikuComposer.compose(inventory: inventory)
            _ = await pause
            for (line, picks) in plan.lines.enumerated() {
                for item in picks {
                    pick(item.cube, face: item.face, line: line)
                    try? await Task.sleep(for: .milliseconds(170))
                }
                try? await Task.sleep(for: .milliseconds(160))
            }
            composerNote = plan.source == .appleIntelligence
                ? "composed by Apple Intelligence" : "composed by chance and grammar"
            isComposing = false
        }
    }

    /// Ask for a short reading of what the current haiku expresses.
    func unfold() {
        guard canUnfold else { return }
        let poem = lineTexts
        isReading = true
        softHaptic.impactOccurred()
        Task { @MainActor in
            let result = await HaikuReader.read(lines: poem)
            // Ignore the answer if the haiku changed while it was being read.
            guard isReading, lineTexts == poem else { return }
            reading = result
            isReading = false
        }
    }

    func shuffle() {
        guard !isComposing else { return }
        let blockCubes = cubes.indices.filter { !cubes[$0].inTray }
        let newSlots = blockCubes.map { cubes[$0].slot }.shuffled()
        for (n, index) in blockCubes.enumerated() {
            // Loosen: drift outward, then spring into the new slot and facing.
            let outward = simd_normalize(cubes[index].pos + SIMD3<Float>.random(in: -0.3...0.3))
            cubes[index].vel += outward * Float.random(in: 3.5...6.5)
            cubes[index].delay = 0.16 + Float.random(in: 0...0.32)
            cubes[index].slot = newSlots[n]
            cubes[index].homeRot = randomHomeRotation()
            cubes[index].targetPos = slotPosition(newSlots[n])
            cubes[index].targetRot = cubes[index].homeRot
        }
        spin += [Bool.random() ? 3.2 : -3.2, Float.random(in: -0.5...0.5)]
        idleTime = 0
        pickHaptic.impactOccurred()
    }
}

import RealityKit
import SwiftUI

@main
struct HaikuCubesApp: App {
    init() { setvbuf(stdout, nil, _IONBF, 0) }

    var body: some SwiftUI.Scene {
        WindowGroup {
            ContentView()
                .preferredColorScheme(.dark)
                .statusBarHidden()
        }
    }
}

struct ContentView: View {
    @State private var model = CubeModel()
    @State private var dragging = false

    private let ivory = Color(red: 0.96, green: 0.92, blue: 0.80)

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                Color(red: 0.13, green: 0.035, blue: 0.045)

                RealityView { content in
                    content.camera = .virtual
                    if let environment = Textures.environment() {
                        content.environment = .skybox(environment)
                    }
                    content.add(model.root)
                    model.updateSubscription = content.subscribe(to: SceneEvents.Update.self) { event in
                        MainActor.assumeIsolated { model.tick(Float(event.deltaTime)) }
                    }
                }
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { value in
                            if !dragging {
                                dragging = true
                                model.touchBegan(at: value.startLocation)
                            }
                            model.touchMoved(translation: value.translation)
                        }
                        .onEnded { value in
                            dragging = false
                            model.touchEnded(at: value.location, translation: value.translation)
                        }
                )

                overlay(size: proxy.size)
            }
            .onAppear { model.setViewSize(proxy.size) }
            .onChange(of: proxy.size) { _, size in model.setViewSize(size) }
        }
        .ignoresSafeArea()
    }

    /// Sits just under the third line: first the Unfold button, then the reading.
    @ViewBuilder
    private func unfoldArea(size: CGSize) -> some View {
        // The guide line sits at the bottom of its row frame.
        let top = model.rowScreenY[2] + size.height * (0.008 + 0.0425) + 8
        ZStack(alignment: .top) {
            if !model.reading.isEmpty {
                RevealingText(text: model.reading.paragraph, color: ivory, size: 14.5, opacity: 0.88)
                .transition(.opacity)
            } else if model.isReading || model.canUnfold {
                Button {
                    model.unfold()
                } label: {
                    Label(model.isReading ? "unfolding" : "unfold", systemImage: "sparkle")
                        .symbolEffect(.pulse, options: .repeating, isActive: model.isReading)
                        .font(.system(size: 14, design: .serif).italic())
                        .tracking(1)
                        .padding(.horizontal, 16)
                        .frame(height: 34)
                }
                .foregroundStyle(ivory.opacity(0.85))
                .overlay(Capsule().stroke(ivory.opacity(0.3), lineWidth: 1))
                .disabled(model.isReading)
                .padding(.top, 6)
                .transition(.opacity)
            }
        }
        .frame(width: size.width - 44, height: 88, alignment: .top)
        .position(x: size.width / 2, y: top + 44)
        .animation(.easeInOut(duration: 0.35), value: model.reading)
        .animation(.easeInOut(duration: 0.35), value: model.canUnfold)
        .animation(.easeInOut(duration: 0.35), value: model.isReading)
    }

    @ViewBuilder
    private func overlay(size: CGSize) -> some View {
        // Row guides: one per haiku line, tap to choose where the next cube lands.
        ForEach(0..<3, id: \.self) { line in
            let active = model.activeLine == line
            let rowHeight = size.height * 0.085
            HStack(spacing: 10) {
                Rectangle()
                    .fill(ivory.opacity(active ? 0.55 : 0.14))
                    .frame(height: 1)
                Text("\(model.lineSyllables[line])/\(CubeModel.targets[line])")
                    .font(.system(size: 12, weight: .medium, design: .serif).monospacedDigit())
                    .phaseAnimator([0.0, 1.0, 0.0], trigger: model.refusals) { text, phase in
                        // A refused cube flashes the counts warm for a moment.
                        text
                            .foregroundStyle(phase == 1
                                ? Color(red: 0.94, green: 0.63, blue: 0.44)
                                : ivory.opacity(active ? 0.9 : 0.35))
                            .scaleEffect(1 + 0.18 * phase)
                    } animation: { _ in .easeOut(duration: 0.22) }
            }
            .padding(.horizontal, 18)
            .frame(width: size.width, height: rowHeight, alignment: .bottom)
            .contentShape(Rectangle())
            .allowsHitTesting(model.lineTexts[line].isEmpty)
            .onTapGesture { model.activeLine = line }
            .position(x: size.width / 2, y: model.rowScreenY[line] + size.height * 0.008)
            .animation(.easeOut(duration: 0.25), value: active)
            .accessibilityLabel("Line \(line + 1): \(model.lineTexts[line])")
        }

        if !model.hasPicked {
            Text("spin the block · tap a cube")
                .font(.system(size: 15, design: .serif).italic())
                .foregroundStyle(ivory.opacity(0.5))
                .position(x: size.width / 2, y: model.rowScreenY[0] - size.height * 0.022)
                .allowsHitTesting(false)
                .transition(.opacity)
        }

        unfoldArea(size: size)

        VStack {
            VStack(spacing: 3) {
                Text("haikai")
                    .font(.system(size: 19, weight: .regular, design: .serif).italic())
                    .tracking(2)
                    .foregroundStyle(ivory.opacity(0.75))
                Text("俳諧")
                    .font(.system(size: 12, weight: .light, design: .serif))
                    .tracking(4)
                    .foregroundStyle(ivory.opacity(0.4))
            }
            .padding(.top, 60)
            .allowsHitTesting(false)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Haikai")
            Spacer()
            HStack(spacing: 10) {
                Button {
                    model.clear()
                } label: {
                    Image(systemName: "arrow.uturn.backward")
                        .frame(width: 50, height: 50)
                }
                .foregroundStyle(ivory.opacity(model.hasPicked ? 0.9 : 0.3))
                .background(ivory.opacity(0.08), in: Circle())
                .disabled(!model.hasPicked || model.isComposing)
                .accessibilityLabel("Clear")

                Button {
                    model.shuffle()
                } label: {
                    Label("Shuffle", systemImage: "shuffle")
                        .frame(maxWidth: .infinity, minHeight: 50)
                }
                .foregroundStyle(ivory.opacity(0.92))
                .background(ivory.opacity(0.12), in: Capsule())
                .disabled(model.isComposing)

                Button {
                    model.compose()
                } label: {
                    Label(model.isComposing ? "Composing" : "Compose", systemImage: "sparkles")
                        .symbolEffect(.pulse, options: .repeating, isActive: model.isComposing)
                        .frame(maxWidth: .infinity, minHeight: 50)
                }
                .foregroundStyle(Color(red: 0.2, green: 0.05, blue: 0.06))
                .background(ivory.opacity(model.isComposing ? 0.7 : 1), in: Capsule())
                .disabled(model.isComposing)
            }
            .font(.system(size: 16, weight: .semibold, design: .serif))
            .padding(.horizontal, 18)
            .padding(.bottom, 30)
        }
    }
}

/// Shows a sentence word by word, each word fading in after the last.
struct RevealingText: View {
    let text: String
    let color: Color
    var size: CGFloat = 15
    var opacity: Double = 0.88
    var delay: Double = 0
    @State private var shown = 0

    var body: some View {
        let words = text.split(separator: " ").map(String.init)
        words.enumerated().reduce(Text("")) { partial, item in
            partial + Text(item.element + " ")
                .foregroundColor(color.opacity(item.offset < shown ? opacity : 0))
        }
        .font(.system(size: size, design: .serif).italic())
        .lineSpacing(3)
        .multilineTextAlignment(.center)
        .lineLimit(4)
        .minimumScaleFactor(0.75)
        .animation(.easeOut(duration: 0.5), value: shown)
        .accessibilityLabel(text)
        .task(id: text) {
            shown = 0
            try? await Task.sleep(for: .seconds(delay))
            for count in 1...max(words.count, 1) {
                try? await Task.sleep(for: .milliseconds(70))
                shown = count
            }
        }
    }
}

import Foundation
import FoundationModels
import NaturalLanguage

/// A haiku expressed as cube faces: three lines of (cube, face) picks,
/// never using the same cube twice.
struct HaikuPlan {
    enum Source { case appleIntelligence, rules }
    var lines: [[(cube: Int, face: Int)]]
    var source: Source
}

enum HaikuComposer {
    private static func log(_ message: String) {
        #if DEBUG
        print(message)
        #endif
    }

    static let targets = [5, 7, 5]
    static let maxWordsPerLine = 7

    private struct Candidate {
        let word: String
        let cube: Int
        let face: Int
        let syllables: Int
    }

    /// `inventory[cube][face]` is the text printed on that face.
    static func compose(inventory: [[String]]) async -> HaikuPlan {
        let all = candidates(from: inventory)
        if let plan = await composeWithAppleIntelligence(all) { return plan }
        return composeWithRules(all)
    }

    /// Plain single words only: no blanks, prompts, symbols or suffix tiles.
    private static func candidates(from inventory: [[String]]) -> [Candidate] {
        var result: [Candidate] = []
        for (cube, faces) in inventory.enumerated() {
            for (face, text) in faces.enumerated() where !WordSet.isAdded(cube: cube, face: face) {
                let isWord = !text.isEmpty && text.allSatisfy(\.isLetter)
                let isPrompt = text.count > 1 && text == text.uppercased()
                let isFragment = text.count == 1 && !["a", "i"].contains(text.lowercased())
                    || ["ly", "s"].contains(text)
                guard isWord, !isPrompt, !isFragment else { continue }
                result.append(Candidate(
                    word: text.lowercased(), cube: cube, face: face,
                    syllables: Syllables.count(text)))
            }
        }
        return result
    }

    // MARK: Apple Intelligence

    private static func composeWithAppleIntelligence(_ all: [Candidate]) async -> HaikuPlan? {
        let availability = SystemLanguageModel.default.availability
        log("[composer] availability: \(availability)")
        guard case .available = availability else { return nil }

        for _ in 0..<3 {
            // Offer three random faces of every cube: a fresh vocabulary each time.
            // Small connecting words are always offered, since poems need them.
            var byWord: [String: Candidate] = [:]
            for faces in Dictionary(grouping: all, by: \.cube).values {
                let connectors = faces.filter { functionWords[$0.word] != nil }
                for face in (connectors + faces.shuffled().prefix(3)) where byWord[face.word] == nil {
                    byWord[face.word] = face
                }
            }
            let vocabulary = byWord.keys.shuffled()

            let prompt = """
            Write lines of tender, slightly surprising love poetry, using ONLY the words below: four short lines and four long lines.
            - Short lines are 3 or 4 words. Long lines are 5 to 7 words.
            - Each line reads as a natural English phrase, with small connecting words (the, of, in, my, and) where grammar needs them.
            - Each line holds one image or feeling.
            - Avoid repeating words between lines.

            Words: \(vocabulary.joined(separator: ", "))
            """

            // Constrained decoding: every generated word must be one of the offered faces.
            let word = DynamicGenerationSchema(name: "Word", anyOf: vocabulary)
            func lines(_ name: String, _ note: String, _ range: ClosedRange<Int>) -> DynamicGenerationSchema.Property {
                .init(name: name, description: note, schema: DynamicGenerationSchema(
                    arrayOf: DynamicGenerationSchema(
                        arrayOf: DynamicGenerationSchema(referenceTo: "Word"),
                        minimumElements: range.lowerBound, maximumElements: range.upperBound),
                    minimumElements: 4, maximumElements: 4))
            }
            let root = DynamicGenerationSchema(name: "Poem", properties: [
                lines("shortLines", "Four short lines, each a list of 3 or 4 words", 3...4),
                lines("longLines", "Four long lines, each a list of 5 to 7 words", 5...7),
            ])

            let phrases: [[String]]
            do {
                let schema = try GenerationSchema(root: root, dependencies: [word])
                let session = LanguageModelSession(
                    instructions: "You are a poet composing with a fixed set of printed word cubes.")
                let content = try await session.respond(
                    to: prompt, schema: schema, options: GenerationOptions(temperature: 0.8)).content
                phrases = try content.value([[String]].self, forProperty: "shortLines")
                    + content.value([[String]].self, forProperty: "longLines")
            } catch {
                log("[composer] error: \(error)")
                continue
            }
            log("[composer] lines: \(phrases.map { $0.joined(separator: " ") }.joined(separator: " / "))")

            // The model writes the lines; the syllable counting is done here, where it is exact.
            let candidates = phrases.map { $0.compactMap { byWord[$0] } }
            // Only an exact 5-7-5 is ever shown.
            if let haiku = fit(candidates, slack: 0) {
                log("[composer] haiku: \(haiku.map { $0.map(\.word).joined(separator: " ") }.joined(separator: " / "))")
                return HaikuPlan(
                    lines: haiku.map { $0.map { ($0.cube, $0.face) } }, source: .appleIntelligence)
            }
            log("[composer] no 5-7-5 fit in these lines")
        }
        return nil
    }

    /// Trims a phrase to exactly `target` syllables, keeping word order. Prefers an
    /// unbroken run of words; otherwise drops as few words as possible.
    private static func trim(_ phrase: [Candidate], to target: Int, slack: Int) -> (words: [Candidate], cost: Int)? {
        var best: (words: [Candidate], cost: Int)?
        let n = phrase.count
        guard n >= 2, n <= 8 else { return nil }
        for mask in 1..<(1 << n) {
            let indices = (0..<n).filter { mask & (1 << $0) != 0 }
            guard indices.count >= 2 else { continue }
            let words = indices.map { phrase[$0] }
            let miss = abs(words.reduce(0, { $0 + $1.syllables }) - target)
            guard miss <= slack else { continue }
            guard Set(words.map(\.cube)).count == words.count else { continue }
            let span = indices.last! - indices.first! + 1
            let gaps = span - indices.count          // words removed from the middle
            let trimmed = n - span                    // words removed from the ends
            let cost = miss * 100 + gaps * 10 + trimmed
            if best == nil || cost < best!.cost { best = (words, cost) }
        }
        return best
    }

    /// Picks three phrases that trim to 5, 7 and 5 syllables (give or take `slack`)
    /// without sharing a cube.
    private static func fit(_ phrases: [[Candidate]], slack: Int) -> [[Candidate]]? {
        var best: (lines: [[Candidate]], cost: Int)?
        let n = phrases.count
        for a in 0..<n {
            guard let first = trim(phrases[a], to: targets[0], slack: slack) else { continue }
            for b in 0..<n where b != a {
                guard let second = trim(phrases[b], to: targets[1], slack: slack) else { continue }
                for c in 0..<n where c != a && c != b {
                    guard let third = trim(phrases[c], to: targets[2], slack: slack) else { continue }
                    let lines = [first.words, second.words, third.words]
                    let cubes = lines.flatMap { $0.map(\.cube) }
                    guard Set(cubes).count == cubes.count else { continue }
                    let cost = first.cost + second.cost + third.cost
                    if best == nil || cost < best!.cost { best = (lines, cost) }
                }
            }
        }
        return best?.lines
    }

    // MARK: Rule-based fallback

    private enum Kind: Hashable { case noun, verb, adjective, adverb, determiner, preposition, pronoun, conjunction }

    private static let functionWords: [String: Kind] = {
        var map: [String: Kind] = [:]
        for w in ["the", "a", "my", "your", "our", "any", "every", "this", "that"] { map[w] = .determiner }
        for w in ["of", "to", "in", "on", "at", "with", "from", "under", "into", "through", "by",
                  "over", "between", "without", "like", "for", "until"] { map[w] = .preposition }
        for w in ["you", "me", "we", "us", "i", "her", "him", "they", "it", "who"] { map[w] = .pronoun }
        for w in ["and", "but", "so", "if", "when", "as", "or"] { map[w] = .conjunction }
        return map
    }()

    private static func kind(of word: String) -> Kind? {
        if let known = functionWords[word] { return known }
        let tagger = NLTagger(tagSchemes: [.lexicalClass])
        tagger.string = word
        switch tagger.tag(at: word.startIndex, unit: .word, scheme: .lexicalClass).0 {
        case .noun?: return .noun
        case .verb?: return .verb
        case .adjective?: return .adjective
        case .adverb?: return .adverb
        default: return nil
        }
    }

    private static let shortTemplates: [[Kind]] = [
        [.adjective, .noun, .verb],
        [.determiner, .adjective, .noun],
        [.noun, .preposition, .determiner, .noun],
        [.adjective, .adjective, .noun],
        [.verb, .determiner, .noun],
        [.pronoun, .verb, .adverb],
    ]
    private static let longTemplates: [[Kind]] = [
        [.determiner, .adjective, .noun, .verb, .adverb],
        [.noun, .verb, .preposition, .determiner, .noun],
        [.pronoun, .verb, .determiner, .adjective, .noun],
        [.adjective, .noun, .conjunction, .adjective, .noun],
        [.determiner, .noun, .verb, .preposition, .determiner, .noun],
    ]

    private static func composeWithRules(_ all: [Candidate]) -> HaikuPlan {
        let byKind = Dictionary(grouping: all) { kind(of: $0.word) }
        var usedCubes = Set<Int>()
        var lines: [[Candidate]] = []

        for target in targets {
            let templates = target == 7 ? longTemplates : shortTemplates
            var line: [Candidate]?
            for _ in 0..<600 where line == nil {
                var attempt: [Candidate] = []
                var cubes = usedCubes
                for kind in templates.randomElement()! {
                    guard let pick = byKind[kind]?.filter({ !cubes.contains($0.cube) }).randomElement()
                    else { break }
                    attempt.append(pick)
                    cubes.insert(pick.cube)
                }
                if attempt.reduce(0, { $0 + $1.syllables }) == target, attempt.count >= 3 {
                    line = attempt
                }
            }
            // Last resort: any words that add up.
            if line == nil {
                var attempt: [Candidate] = []
                var remaining = target
                for candidate in all.shuffled()
                where remaining > 0 && candidate.syllables <= remaining
                    && !usedCubes.contains(candidate.cube)
                    && !attempt.contains(where: { $0.cube == candidate.cube }) {
                    attempt.append(candidate)
                    remaining -= candidate.syllables
                }
                line = attempt
            }
            line?.forEach { usedCubes.insert($0.cube) }
            lines.append(line ?? [])
        }
        return HaikuPlan(lines: lines.map { $0.map { ($0.cube, $0.face) } }, source: .rules)
    }
}

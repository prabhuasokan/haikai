import Foundation
import FoundationModels

/// What Unfold shows under a haiku.
struct HaikuReading: Equatable {
    /// What the poem expresses.
    var meaning: String
    /// The one word choice that makes it this person's poem.
    var spark: String

    static let empty = HaikuReading(meaning: "", spark: "")

    /// Both sentences as one paragraph.
    var paragraph: String { spark.isEmpty ? meaning : meaning + " " + spark }
    var isEmpty: Bool { meaning.isEmpty }
}

@Generable
private struct GeneratedReading {
    @Guide(description: "One sentence, at most 18 words, on what the poem expresses: the image it paints and the feeling under it.")
    var meaning: String

    @Guide(description: "One sentence, at most 16 words, that follows on from the meaning. Start with 'The pairing' or 'Your choice of', then quote one word or two neighbouring words from the poem in double quotes, then say what that choice does.")
    var spark: String
}

/// Reads a finished (or half-finished) haiku back to its maker.
enum HaikuReader {
    static func read(lines: [String]) async -> HaikuReading {
        let poem = lines.filter { !$0.isEmpty }
        if case .available = SystemLanguageModel.default.availability,
           let reading = await readWithAppleIntelligence(poem) {
            return reading
        }
        return fallback(poem)
    }

    private static func readWithAppleIntelligence(_ poem: [String]) async -> HaikuReading? {
        let instructions = """
        You are a gentle, perceptive and slightly playful reader of very short poems made from \
        printed word cubes. You always find the real feeling in a poem, and you always notice \
        the one choice of words nobody else would have made.
        """
        let prompt = """
        Here is a short poem:

        \(poem.joined(separator: "\n"))

        Give two things.
        1. meaning: what the poem expresses. Be specific to its words. Speak about the poem, \
        not the writer. Do not quote whole lines.
        2. spark: one more sentence that continues the same thought and credits the most \
        distinctive choice of words. Pick one word, or two words that sit next to each other \
        in the poem, that is the most surprising, funny, absurd or beautiful. Quote only those \
        one or two words, exactly as written, never a whole line. Begin with "The pairing" or \
        "Your choice of" and say crisply what it does, for example how it grounds, sharpens, \
        warms or upends the poem. A light touch of humour is welcome when the choice is odd.

        Never judge the poem, and never mention that it is random, unusual or made of cubes.
        """
        do {
            let session = LanguageModelSession(instructions: instructions)
            let response = try await session.respond(
                to: prompt, generating: GeneratedReading.self,
                options: GenerationOptions(temperature: 0.7))
            let meaning = tidy(response.content.meaning, sentences: 2)
            let spark = tidy(response.content.spark, sentences: 1)
            guard !meaning.isEmpty else { return nil }
            return HaikuReading(meaning: meaning, spark: spark)
        } catch {
            #if DEBUG
            print("[reader] error: \(error)")
            #endif
            return nil
        }
    }

    /// Collapses whitespace, strips wrapping quotes, and caps the sentence count.
    private static func tidy(_ raw: String, sentences limit: Int) -> String {
        var text = raw
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        while text.contains("  ") { text = text.replacingOccurrences(of: "  ", with: " ") }
        // Typographic quotes read better in the serif italic.
        var open = true
        text = String(text.map { ch -> Character in
            guard ch == "\"" else { return ch }
            defer { open.toggle() }
            return open ? "“" : "”"
        })

        var parts: [String] = []
        text.enumerateSubstrings(in: text.startIndex..., options: .bySentences) { part, _, _, _ in
            if let part { parts.append(part.trimmingCharacters(in: .whitespaces)) }
        }
        if parts.count > limit { text = parts.prefix(limit).joined(separator: " ") }
        // The model sometimes writes "The pairing: ..." or starts in lowercase.
        for lead in ["pairing", "choice of", "choice"] {
            text = text.replacingOccurrences(of: lead + ": ", with: lead + " ")
        }
        if let first = text.first, first.isLowercase {
            text = first.uppercased() + text.dropFirst()
        }
        if let last = text.last, !".!?”".contains(last) { text += "." }
        return text
    }

    /// Used when Apple Intelligence is unavailable or declines.
    private static func fallback(_ poem: [String]) -> HaikuReading {
        let words = poem.joined(separator: " ").lowercased()
            .split(separator: " ").map(String.init)
            .filter { $0.count > 3 && $0.allSatisfy(\.isLetter) }
        guard let first = words.first else {
            return HaikuReading(
                meaning: "A quiet beginning, waiting for its next word.", spark: "")
        }
        let standout = words.max { $0.count < $1.count } ?? first
        let spark = "Your choice of “\(standout)” is what makes it yours."
        guard let last = words.last, last != first else {
            return HaikuReading(
                meaning: "Everything here leans toward \(first), and lets it stand alone.",
                spark: spark)
        }
        return HaikuReading(
            meaning: "It starts with \(first) and comes to rest on \(last): a small moment, noticed before it passes.",
            spark: spark)
    }
}

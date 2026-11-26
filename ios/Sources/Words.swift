import Foundation

/// One printed face of a cube.
struct Face {
    let text: String

    /// Prompt faces ("OUR DATE", "A REQUEST FOR") are printed in red capitals.
    var isPrompt: Bool {
        text.count > 1 && text == text.uppercased() && text.contains(where: \.isLetter)
    }
}

enum WordSet {
    static let facesPerCube = 6

    /// Placeholder word list: six faces per cube, one cube per line.
    /// The first word of the early cubes comes from the photo of the real set;
    /// the rest are stand-ins until the real faces are transcribed.
    static let raw: [String] = [
        "girl", "moon", "whisper", "the", "slow", "OUR DATE",
        "sweet", "river", "dance", "a", "never", "MY LOVE",
        "#@&*#!!", "kiss", "morning", "of", "wild", "soft",
        "of", "heart", "dream", "tender", "always", "rain",
        "love", "night", "wander", "in", "golden", "A REQUEST FOR",
        "to", "boy", "sing", "bold", "tonight", "summer",
        "bold", "sky", "hold", "and", "quiet", "",
        "surprise", "light", "fall", "with", "warm", "you",
        "", "music", "laugh", "my", "deep", "again",
        "music", "eyes", "wake", "your", "blue", "AN ODE TO",
        "any", "star", "breathe", "is", "lavish", "me",
        "picture", "hands", "run", "on", "bright", "we",
        "together", "sea", "taste", "like", "red", "forever",
        "a", "window", "begin", "for", "gentle", "I",
        "looks", "garden", "stay", "at", "late", "us",
        "lavish", "wine", "remember", "but", "small", "HAPPY BIRTHDAY",
        "lots", "shadow", "burn", "so", "sudden", "her",
        "dreamed", "flower", "open", "when", "still", "him",
        "the", "kitchen", "wait", "are", "silver", "yes",
        "coffee", "city", "melt", "from", "lazy", "no",
        "letter", "street", "touch", "under", "strange", "maybe",
        "winter", "snow", "drift", "into", "pale", "WITH APOLOGIES",
        "spring", "bed", "linger", "was", "naked", "oh",
        "autumn", "fire", "tremble", "if", "drunk", "more",
        "sun", "wind", "chase", "through", "electric", "less",
        "bird", "song", "forget", "by", "hungry", "now",
        "tree", "leaf", "grow", "be", "honest", "then",
        "train", "road", "leave", "until", "lonely", "here",
        "skin", "breath", "want", "it", "secret", "there",
        "mouth", "smile", "said", "this", "crooked", "THANK YOU FOR",
        "home", "door", "come", "that", "empty", "soon",
        "sugar", "salt", "pour", "as", "bitter", "once",
        "book", "word", "read", "or", "true", "DEAR",
        "clock", "hour", "slip", "not", "early", "tomorrow",
        "dress", "shoes", "spin", "they", "velvet", "yesterday",
        "ocean", "wave", "swim", "over", "endless", "almost",
        "piano", "drum", "hum", "will", "loud", "softly",
        "cloud", "thunder", "shine", "between", "heavy", "slowly",
        "honey", "peach", "bloom", "without", "ripe", "FOREVER YOURS",
        "ghost", "mirror", "vanish", "who", "beautiful", "why",
        "dog", "cat", "sleep", "has", "happy", "s",
        "baby", "darling", "fool", "every", "perfect", "ly",
    ]

    /// Faces for `count` cubes; short lists are padded with blanks.
    static func cubes(count: Int) -> [[Face]] {
        (0..<count).map { c in
            (0..<facesPerCube).map { f in
                let i = c * facesPerCube + f
                return Face(text: i < raw.count ? raw[i] : "")
            }
        }
    }
}

enum Syllables {
    private static let overrides: [String: Int] = [
        "#@&*#!!": 2, "": 0, "s": 0, "ly": 1, "fire": 1, "hour": 1, "quiet": 2,
        "every": 2, "beautiful": 3, "ocean": 2, "piano": 3, "naked": 2, "crooked": 2,
        "forever": 3, "love": 1, "come": 1, "taste": 1, "wave": 1, "chase": 1,
        "leave": 1, "pale": 1, "late": 1, "wake": 1, "smile": 1, "more": 1,
        "here": 1, "there": 1, "true": 1, "blue": 1, "ripe": 1, "shine": 1,
        "once": 1, "breathe": 1, "dance": 1, "strange": 1, "surprise": 2,
        "picture": 2, "together": 3, "gentle": 2, "tremble": 2, "electric": 3,
        "honest": 2, "lonely": 2, "maybe": 2, "home": 1, "wine": 1, "eyes": 1,
        "dreamed": 1, "shoes": 1, "apologies": 4, "ode": 1, "like": 1, "are": 1,
        "little": 2, "yesterday": 3, "tomorrow": 3, "request": 2, "date": 1,
    ]

    static func count(_ text: String) -> Int {
        let key = text.lowercased()
        if let n = overrides[key] { return n }
        let parts = key.split(separator: " ")
        if parts.count > 1 { return parts.reduce(0) { $0 + count(String($1)) } }
        return heuristic(key)
    }

    private static func heuristic(_ word: String) -> Int {
        let vowels = Set("aeiouy")
        var n = 0
        var previousWasVowel = false
        for ch in word {
            let isVowel = vowels.contains(ch)
            if isVowel && !previousWasVowel { n += 1 }
            previousWasVowel = isVowel
        }
        // A final "e" is usually silent, but not after another vowel ("coffee").
        let beforeLast = word.dropLast().last
        let silentE = word.hasSuffix("e") && !word.hasSuffix("le")
            && !(beforeLast.map { vowels.contains($0) } ?? false)
        if silentE && n > 1 { n -= 1 }
        return max(n, word.contains(where: \.isLetter) ? 1 : 0)
    }
}

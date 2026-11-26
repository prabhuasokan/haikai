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

    /// The word list of the physical set: six faces per cube, one cube per line.
    static let raw: [String] = [
        // The real set. Word cubes carry five words and one blank face.
        // Cubes 1-21: the first layer.
        "up", "down", "around", "across", "along", "",
        "damp", "happy", "giving", "naked", "floral", "",
        "couple", "soars", "vacation", "stroll", "pretend", "",
        "care", "beauty", "space", "picture", "light", "",
        "to", "for", "before", "after", "so", "",
        "man", "woman", "boy", "girl", "lips", "",
        "our", "all", "any", "it", "they", "",
        "bold", "strong", "hard", "bright", "sweaty", "",
        "sweet", "bitter", "kind", "nocturnal", "tasty", "",
        "this", "that", "those", "a", "the", "",
        "surprise", "curve", "heat", "sun", "tongue", "",
        "etc.", "so not", "-esque", "hmmmm", "#@&*#!!", "",
        "knowing", "sees", "looks", "takes", "desires", "",
        "my", "our", "your", "her", "his", "",
        "of", "lots", "as", "for", "to", "",
        "comfort", "must", "turn", "match", "ravish", "",
        "love", "shouted", "hummed", "dreamed", "held", "",
        "A MEMORY ABOUT", "A PLAN FOR", "A THOUGHT ABOUT", "A REQUEST FOR", "A REFLECTION ON", "AN APOLOGY ABOUT",
        "warm", "full", "dreamy", "full", "icy", "",
        "music", "home", "room", "here", "there", "",
        "ROMANCE", "MY LOVE", "THAT NIGHT", "THIS WEEKEND", "OUR DATE", "OUR LIFE",
        // Cubes 22-42: the second layer.
        "finger", "spirit", "drink", "poem", "position", "",
        "cute", "thing", "ready", "free", "fleeting", "",
        "excited", "have", "tired", "hurt", "crush", "",
        "moon", "skin", "pain", "hair", "clothes", "",
        "heart", "dress", "wine", "tease", "sheets", "",
        "yearning", "sings", "caresses", "slip", "went", "",
        "us", "me", "she", "he", "my", "",
        "breakfast", "fling", "gaze", "spent", "aroma", "",
        "glistening", "edible", "open", "able", "soft", "",
        "delicious", "near", "lazy", "electric", "wise", "",
        "dinner", "dark", "lithe", "untried", "passion", "",
        "needed", "burning", "wants", "touching", "being", "",
        "explore", "enter", "waiting", "join", "holds", "",
        "ache", "affair", "flame", "chocolate", "partner", "",
        "spark", "stay", "please", "ruffle", "promise", "",
        "resting", "taste", "longing", "spanking", "senses", "",
        "between", "under", "over", "on", "in", "",
        "she", "our", "he", "her", "his", "",
        "we", "we", "we", "I", "I", "",
        "me", "its", "you", "which", "I", "",
        "into", "for", "with", "shines", "gift", "",
        // Cubes 43-63: the third layer.
        "chest", "eyes", "arms", "legs", "face", "",
        "content", "liquid", "firm", "favorite", "silky", "",
        "last", "next", "with", "behind", "inside", "",
        "head", "forgive", "air", "accept", "walk", "",
        "neat", "stare", "messy", "patient", "dear", "",
        "flower", "relationship", "groom", "truly", "beach", "",
        "starlight", "problem", "soul", "difference", "breathless", "",
        "go", "squeeze", "routine", "glance", "return", "",
        "bed", "movie", "choice", "smile", "point", "",
        "pillow", "human", "places", "humor", "sunset", "",
        "never", "no", "if", "through", "but", "",
        "shake", "bond", "ran", "kisses", "beloved", "",
        "crazy", "moist", "right", "right", "left", "",
        "erotic", "radiant", "expecting", "tempting", "playful", "",
        "a", "an", "the", "one", "any", "",
        "the", "one", "many", "a", "that", "",
        "not", "also", "to", "too", "every", "",
        "your", "my", "or", "our", "alternate", "",
        "you", "who", "I", "it’s", "what", "",
        "powerfully", "finally", "achingly", "sensitive", "quietly", "",
        "sibling", "lover", "parent", "friend", "song", "",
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
        "little": 2, "yesterday": 3, "tomorrow": 3, "request": 2, "date": 1, "tongue": 1, "etc.": 4, "-esque": 1, "hmmmm": 1,
        "poem": 2, "being": 2, "chocolate": 2, "radiant": 3, "quietly": 3,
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
        // "hummed" and "takes" keep their e silent; "shouted" and "kisses" do not.
        let third = word.dropLast(2).last
        let silentEd = word.hasSuffix("ed") && !(third.map { "tdaeiouy".contains($0) } ?? false)
        let silentEs = word.hasSuffix("es") && !(third.map { "sxzcg".contains($0) } ?? false)
            && !word.hasSuffix("shes") && !word.hasSuffix("ches")
        if (silentEd || silentEs) && n > 1 { n -= 1 }
        return max(n, word.contains(where: \.isLetter) ? 1 : 0)
    }
}

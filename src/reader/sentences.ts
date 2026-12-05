export interface TextRange {
    start: number;
    end: number;
}

const ALWAYS_ABBREVIATION = new Set([
    "mr",
    "mrs",
    "ms",
    "dr",
    "prof",
    "sr",
    "jr",
    "st",
    "mt",
    "vs",
    "v",
    "cf",
    "viz",
    "approx",
    "ca",
    "e.g",
    "i.e",
    "resp",
    "dept",
    "op",
    "w.r.t",
    "a.k.a",
    "incl",
    "esp",
    "gen",
    "gov",
    "lt",
    "capt",
    "sgt",
    "rev",
    "hon",
    "messrs",
]);

const NUMERIC_ABBREVIATION = new Set([
    "fig",
    "figs",
    "eq",
    "eqs",
    "eqn",
    "eqns",
    "sec",
    "secs",
    "sect",
    "ch",
    "chap",
    "no",
    "nos",
    "vol",
    "vols",
    "pp",
    "p",
    "ref",
    "refs",
    "tab",
    "tbl",
    "app",
    "appx",
    "thm",
    "lem",
    "def",
    "prop",
    "cor",
    "alg",
    "art",
    "col",
    "cols",
    "sq",
    "ft",
    "min",
    "max",
    "est",
    "jan",
    "feb",
    "mar",
    "apr",
    "jun",
    "jul",
    "aug",
    "sep",
    "sept",
    "oct",
    "nov",
    "dec",
    "ed",
    "eds",
    "ex",
    "nr",
]);

const LABEL_WORDS = new Set([
    "appendix",
    "section",
    "table",
    "figure",
    "part",
    "class",
    "type",
    "group",
    "phase",
    "step",
    "plan",
    "option",
    "case",
    "model",
    "condition",
    "exhibit",
    "annex",
    "chapter",
    "grade",
    "vitamin",
]);

const TERMINALS = new Set([".", "!", "?", "…", "。", "！", "？"]);
const CLOSERS = new Set(['"', "'", "”", "’", ")", "]", "»"]);
const SUPERSCRIPT = /^[⁰¹²³⁴⁵⁶⁷⁸⁹⁽⁾]+/;
const CITATION = /^\[\d+(?:\s*[,–-]\s*\d+)*\]/;
const OPENERS = new Set(['"', "'", "“", "‘", "(", "[", "«", "¿", "¡"]);
const ENUMERATOR = /^\(?(?:\d{1,3}|[ivxlc]{1,5}|[a-z])[.)]$/i;
const CAPTION_LABEL =
    /^(?:figure|fig\.|table|tab\.|algorithm|alg\.|listing|plate|chart|exhibit|box|scheme)\s+[\w.-]+\.$/i;

function isUpper(ch: string): boolean {
    return ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}

function isSpace(ch: string): boolean {
    return /\s/.test(ch);
}

function tokenBefore(
    text: string,
    dot: number
): { token: string; start: number } {
    let i = dot;
    while (
        i > 0 &&
        !isSpace(text[i - 1] ?? "") &&
        !OPENERS.has(text[i - 1] ?? "")
    ) {
        i--;
    }
    return { token: text.slice(i, dot), start: i };
}

function previousWord(text: string, before: number): string {
    const match = /(\p{L}+)[^\p{L}]*$/u.exec(
        text.slice(Math.max(0, before - 40), before)
    );
    return (match?.[1] ?? "").toLowerCase();
}

function inside(ranges: readonly TextRange[], pos: number): boolean {
    return ranges.some((range) => pos >= range.start && pos < range.end);
}

function startsSentence(text: string, pos: number): boolean {
    let i = pos;
    while (i < text.length && OPENERS.has(text[i] ?? "")) i++;
    const ch = text[i];
    if (ch === undefined) return false;
    return isUpper(ch) || /\d/.test(ch);
}

function isAbbreviation(text: string, dot: number, nextStart: number): boolean {
    const { token, start } = tokenBefore(text, dot);
    if (token.length === 0) return false;
    const lower = token.toLowerCase().replace(/^[^\p{L}\p{N}]+/u, "");
    if (ALWAYS_ABBREVIATION.has(lower)) return true;
    const numericNext = /[\d([]/.test(text[nextStart] ?? "");
    if (NUMERIC_ABBREVIATION.has(lower)) return numericNext;
    if (lower === "al" && numericNext) return true;
    if (/^\p{Lu}$/u.test(token) && token !== "I") {
        return !LABEL_WORDS.has(previousWord(text, start));
    }
    return false;
}

function skipSpace(text: string, pos: number): number {
    let i = pos;
    while (i < text.length && isSpace(text[i] ?? "")) i++;
    return i;
}

function trimEnd(text: string, start: number, end: number): number {
    let e = end;
    while (e > start && isSpace(text[e - 1] ?? "")) e--;
    return e;
}

function consumeTrailers(
    text: string,
    from: number,
    trailers: readonly TextRange[]
): number {
    let end = from;
    for (;;) {
        if (CLOSERS.has(text[end] ?? "")) {
            end++;
            continue;
        }
        const trailer = trailers.find((r) => r.start === end && r.end > end);
        if (trailer) {
            end = trailer.end;
            continue;
        }
        const rest = text.slice(end);
        const match = CITATION.exec(rest) ?? SUPERSCRIPT.exec(rest);
        if (!match) return end;
        end += match[0].length;
    }
}

export function segmentSentences(
    text: string,
    protect: readonly TextRange[] = [],
    trailers: readonly TextRange[] = []
): TextRange[] {
    const out: TextRange[] = [];
    let sentenceStart = skipSpace(text, 0);
    let i = sentenceStart;

    while (i < text.length) {
        const ch = text[i] ?? "";
        if (!TERMINALS.has(ch) || inside(protect, i)) {
            i++;
            continue;
        }
        let end = i + 1;
        while (end < text.length && TERMINALS.has(text[end] ?? "")) end++;
        end = consumeTrailers(text, end, trailers);
        let next = skipSpace(text, end);
        if (next > end && CITATION.test(text.slice(next))) {
            end = consumeTrailers(text, next, trailers);
            next = skipSpace(text, end);
        }
        if (next >= text.length) break;
        const soFar = text.slice(sentenceStart, end).trim();
        const isBoundary =
            next > end &&
            startsSentence(text, next) &&
            !(ch === "." && end === i + 1 && isAbbreviation(text, i, next)) &&
            !ENUMERATOR.test(soFar) &&
            !CAPTION_LABEL.test(soFar);
        if (isBoundary) {
            out.push({ start: sentenceStart, end });
            sentenceStart = next;
            i = next;
        } else {
            i = Math.max(end, i + 1);
        }
    }
    const tail = trimEnd(text, sentenceStart, text.length);
    if (tail > sentenceStart) out.push({ start: sentenceStart, end: tail });
    return out;
}

export function countWords(text: string): number {
    const matches = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
    return matches ? matches.length : 0;
}

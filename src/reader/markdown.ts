import { splitFrontmatter } from "src/editor/frontmatterSplit";
import {
    PROSE_KINDS,
    type FocusBlock,
    type FocusBlockKind,
    type FocusDocument,
    type FocusFigureInfo,
    type FocusInlineMark,
    type FocusListInfo,
    type FocusMarkKind,
    type FocusSentence,
} from "./types";
import { countWords, segmentSentences, type TextRange } from "./sentences";

interface RawFocusBlock {
    kind: FocusBlockKind;
    text: string;
    marks?: FocusInlineMark[];
    level?: number;
    list?: FocusListInfo;
    figure?: FocusFigureInfo;
    table?: { rows: string[][] };
    code?: { language?: string };
}

interface OpenMark {
    kind: FocusMarkKind;
    start: number | null;
    href?: string;
}

const BLOCK_SEPARATOR = "\n\n";
const IMAGE_EXTENSIONS = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const FENCE_OPEN = /^ {0,3}(?:(`{3,})([^`\n]*)|(~{3,})([^\n]*))$/;
const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const DIVIDER_RE =
    /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const LIST_ITEM_RE = /^([ \t]*)([-*+•]|(\d{1,4})[.)])[ \t]+(.*)$/;
const QUOTE_RE = /^ {0,3}>[ \t]?(.*)$/;
const CALLOUT_HEADER_RE = /^\[!([^\]\s]+)\][+-]?(?:[ \t]+(.*))?$/;
const STANDALONE_WIKI_EMBED_RE = /^!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/;
const TABLE_SEP_RE =
    /^\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)+\|?$/;
const SKIP_CODE_LANGS = new Set(["pustakam-db"]);
const ASCII_PUNCT = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/;

class InlineAccumulator {
    text = "";
    readonly marks: FocusInlineMark[] = [];
    private pendingSpace = false;
    private readonly open: OpenMark[] = [];

    append(raw: string): void {
        if (raw === "") return;
        const collapsed = raw.replace(/\s+/g, " ");
        const core = collapsed.trim();
        if (collapsed.startsWith(" ")) this.pendingSpace = true;
        if (core === "") return;
        if (this.pendingSpace && this.text.length > 0) this.text += " ";
        this.pendingSpace = collapsed.endsWith(" ");
        for (const mark of this.open) {
            if (mark.start === null) mark.start = this.text.length;
        }
        this.text += core;
    }

    appendLiteral(raw: string): void {
        if (raw === "") return;
        if (this.pendingSpace && this.text.length > 0) {
            this.text += " ";
            this.pendingSpace = false;
        }
        for (const mark of this.open) {
            if (mark.start === null) mark.start = this.text.length;
        }
        this.text += raw;
    }

    withMark(kind: FocusMarkKind, run: () => void, href?: string): void {
        const mark: OpenMark = {
            kind,
            start: null,
            ...(href !== undefined && { href }),
        };
        this.open.push(mark);
        run();
        const index = this.open.lastIndexOf(mark);
        if (index >= 0) this.open.splice(index, 1);
        if (mark.start === null || this.text.length <= mark.start) return;
        this.marks.push({
            kind: mark.kind,
            start: mark.start,
            end: this.text.length,
            ...(mark.href !== undefined && { href: mark.href }),
        });
    }
}

function isSafeHref(raw: string): string | undefined {
    const trimmed = raw.trim();
    if (trimmed === "") return undefined;
    try {
        const parsed = new URL(trimmed);
        if (
            parsed.protocol !== "http:" &&
            parsed.protocol !== "https:" &&
            parsed.protocol !== "mailto:"
        ) {
            return undefined;
        }
        return parsed.toString();
    } catch {
        return undefined;
    }
}

function isSafeImageHref(raw: string): string | undefined {
    const trimmed = raw.trim();
    if (trimmed === "") return undefined;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return undefined;
        }
        return parsed.toString();
    } catch {
        return undefined;
    }
}

function findMatchingBracket(source: string, openIndex: number): number {
    let depth = 0;
    for (let i = openIndex; i < source.length; i++) {
        const ch = source[i];
        if (ch === "\\") {
            i++;
            continue;
        }
        if (ch === "[") depth++;
        else if (ch === "]") {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function findMatchingParen(source: string, openIndex: number): number {
    let depth = 0;
    for (let i = openIndex; i < source.length; i++) {
        const ch = source[i];
        if (ch === "\\") {
            i++;
            continue;
        }
        if (ch === "(") depth++;
        else if (ch === ")") {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function findDelimiterEnd(
    source: string,
    from: number,
    delimiter: string
): number {
    for (let i = from; i <= source.length - delimiter.length; i++) {
        if (source[i] === "\\") {
            i++;
            continue;
        }
        if (source[i] === "`") {
            let ticks = 1;
            while (source[i + ticks] === "`") ticks++;
            const close = source.indexOf("`".repeat(ticks), i + ticks);
            if (close >= 0) {
                i = close + ticks - 1;
                continue;
            }
        }
        if (source.startsWith(delimiter, i)) {
            if (delimiter.length === 1 && source[i + 1] === delimiter) {
                i++;
                continue;
            }
            if (i > from && !/\s/.test(source[i - 1] ?? "")) {
                return i;
            }
        }
    }
    return -1;
}

function isWordChar(ch: string | undefined): boolean {
    return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

function parseInlineInto(source: string, out: InlineAccumulator): void {
    let i = 0;
    let plainStart = 0;

    const flushPlain = (until: number): void => {
        if (until > plainStart) {
            out.append(source.slice(plainStart, until));
        }
    };

    while (i < source.length) {
        const ch = source[i] ?? "";

        if (ch === "\\" && i + 1 < source.length) {
            const nextCh = source[i + 1] ?? "";
            if (ASCII_PUNCT.test(nextCh)) {
                flushPlain(i);
                out.appendLiteral(nextCh);
                i += 2;
                plainStart = i;
                continue;
            }
        }

        if (ch === "`") {
            let ticks = 1;
            while (source[i + ticks] === "`") ticks++;
            const close = source.indexOf("`".repeat(ticks), i + ticks);
            if (close >= 0) {
                flushPlain(i);
                const codeText = source.slice(i + ticks, close).trim();
                if (codeText.length > 0) {
                    out.withMark("code", () => out.appendLiteral(codeText));
                }
                i = close + ticks;
                plainStart = i;
                continue;
            }
        }

        if (source.startsWith("<!--", i)) {
            const close = source.indexOf("-->", i + 4);
            if (close >= 0) {
                flushPlain(i);
                i = close + 3;
                plainStart = i;
                continue;
            }
        }

        if (
            ch === "$" &&
            source[i + 1] !== "$" &&
            !/\s/.test(source[i + 1] ?? "")
        ) {
            let close = -1;
            for (let j = i + 1; j < source.length; j++) {
                if (source[j] === "\\") {
                    j++;
                    continue;
                }
                if (source[j] === "$" && source[j + 1] !== "$") {
                    if (
                        j > i + 1 &&
                        !/\s/.test(source[j - 1] ?? "") &&
                        !/\d/.test(source[j + 1] ?? "")
                    ) {
                        close = j;
                    }
                    break;
                }
            }
            if (close > i + 1) {
                flushPlain(i);
                out.appendLiteral(source.slice(i, close + 1));
                i = close + 1;
                plainStart = i;
                continue;
            }
        }

        if (source.startsWith("![[", i)) {
            const close = source.indexOf("]]", i + 3);
            if (close >= 0) {
                flushPlain(i);
                const inner = source.slice(i + 3, close);
                const [rawTarget, rawAlias] = inner.split("|");
                const target = (rawTarget ?? "").trim();
                const label = (rawAlias ?? target.split("/").pop() ?? target)
                    .replace(/\.[^.]+$/, "")
                    .trim();
                if (label.length > 0) {
                    if (IMAGE_EXTENSIONS.test(target)) {
                        out.append(label);
                    } else {
                        out.withMark(
                            "wikilink",
                            () => out.append(label),
                            target
                        );
                    }
                }
                i = close + 2;
                plainStart = i;
                continue;
            }
        }

        if (source.startsWith("[[", i)) {
            const close = source.indexOf("]]", i + 2);
            if (close >= 0) {
                flushPlain(i);
                const inner = source.slice(i + 2, close);
                const pipe = inner.indexOf("|");
                const target = (
                    pipe >= 0 ? inner.slice(0, pipe) : inner
                ).trim();
                const display = (
                    pipe >= 0
                        ? inner.slice(pipe + 1)
                        : target.replace(/^#/, "").replace(/#.*$/, "") || target
                ).trim();
                if (display.length > 0 && target.length > 0) {
                    out.withMark("wikilink", () => out.append(display), target);
                }
                i = close + 2;
                plainStart = i;
                continue;
            }
        }

        if (ch === "!" && source[i + 1] === "[") {
            const closeBracket = findMatchingBracket(source, i + 1);
            if (closeBracket >= 0 && source[closeBracket + 1] === "(") {
                const closeParen = findMatchingParen(source, closeBracket + 1);
                if (closeParen >= 0) {
                    flushPlain(i);
                    const alt = source.slice(i + 2, closeBracket).trim();
                    if (alt.length > 0) out.append(alt);
                    i = closeParen + 1;
                    plainStart = i;
                    continue;
                }
            }
        }

        if (ch === "[") {
            const closeBracket = findMatchingBracket(source, i);
            if (closeBracket >= 0 && source[closeBracket + 1] === "(") {
                const closeParen = findMatchingParen(source, closeBracket + 1);
                if (closeParen >= 0) {
                    flushPlain(i);
                    const label = source.slice(i + 1, closeBracket);
                    const rawDest =
                        source
                            .slice(closeBracket + 2, closeParen)
                            .trim()
                            .replace(/^<|>$/g, "")
                            .split(/\s+/)[0] ?? "";
                    const href = isSafeHref(rawDest);
                    if (href) {
                        out.withMark(
                            "link",
                            () => parseInlineInto(label, out),
                            href
                        );
                    } else {
                        parseInlineInto(label, out);
                    }
                    i = closeParen + 1;
                    plainStart = i;
                    continue;
                }
            }
        }

        if (source.startsWith("***", i) || source.startsWith("___", i)) {
            const delim = source.slice(i, i + 3);
            const close = findDelimiterEnd(source, i + 3, delim);
            if (close >= 0) {
                flushPlain(i);
                const inner = source.slice(i + 3, close);
                out.withMark("strong", () =>
                    out.withMark("em", () => parseInlineInto(inner, out))
                );
                i = close + 3;
                plainStart = i;
                continue;
            }
        }

        if (source.startsWith("**", i) || source.startsWith("__", i)) {
            const delim = source.slice(i, i + 2);
            const canOpen =
                delim === "**" ||
                (!isWordChar(source[i - 1]) && !/\s/.test(source[i + 2] ?? ""));
            if (canOpen) {
                const close = findDelimiterEnd(source, i + 2, delim);
                if (
                    close >= 0 &&
                    (delim === "**" || !isWordChar(source[close + 2]))
                ) {
                    flushPlain(i);
                    const inner = source.slice(i + 2, close);
                    out.withMark("strong", () => parseInlineInto(inner, out));
                    i = close + 2;
                    plainStart = i;
                    continue;
                }
            }
        }

        if (source.startsWith("~~", i)) {
            const close = findDelimiterEnd(source, i + 2, "~~");
            if (close >= 0) {
                flushPlain(i);
                const inner = source.slice(i + 2, close);
                out.withMark("del", () => parseInlineInto(inner, out));
                i = close + 2;
                plainStart = i;
                continue;
            }
        }

        if (source.startsWith("==", i)) {
            const close = findDelimiterEnd(source, i + 2, "==");
            if (close >= 0) {
                flushPlain(i);
                const inner = source.slice(i + 2, close);
                out.withMark("highlight", () => parseInlineInto(inner, out));
                i = close + 2;
                plainStart = i;
                continue;
            }
        }

        if (ch === "*" || ch === "_") {
            const canOpen =
                !/\s/.test(source[i + 1] ?? "") &&
                (ch === "*" || !isWordChar(source[i - 1]));
            if (canOpen) {
                const close = findDelimiterEnd(source, i + 1, ch);
                if (
                    close >= 0 &&
                    (ch === "*" || !isWordChar(source[close + 1]))
                ) {
                    flushPlain(i);
                    const inner = source.slice(i + 1, close);
                    out.withMark("em", () => parseInlineInto(inner, out));
                    i = close + 1;
                    plainStart = i;
                    continue;
                }
            }
        }

        if (ch === "<") {
            const tagMatch = /^<(sup|sub)>([\s\S]*?)<\/\1>/i.exec(
                source.slice(i)
            );
            if (tagMatch && tagMatch[1] && tagMatch[2] !== undefined) {
                flushPlain(i);
                const kind = tagMatch[1].toLowerCase() as "sup" | "sub";
                const inner = tagMatch[2];
                out.withMark(kind, () => parseInlineInto(inner, out));
                i += tagMatch[0].length;
                plainStart = i;
                continue;
            }
            const brMatch = /^<br\s*\/?>/i.exec(source.slice(i));
            if (brMatch) {
                flushPlain(i);
                out.append(" ");
                i += brMatch[0].length;
                plainStart = i;
                continue;
            }
        }

        i++;
    }

    flushPlain(source.length);
}

export function parseInlineMarkdown(source: string): {
    text: string;
    marks: FocusInlineMark[];
} {
    const out = new InlineAccumulator();
    parseInlineInto(source, out);
    return { text: out.text, marks: out.marks };
}

function splitTableCells(line: string): string[] {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    const cells: string[] = [];
    let current = "";
    for (let i = 0; i < trimmed.length; i++) {
        if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
            current += "|";
            i++;
            continue;
        }
        if (trimmed[i] === "|") {
            cells.push(parseInlineMarkdown(current.trim()).text);
            current = "";
            continue;
        }
        current += trimmed[i] ?? "";
    }
    cells.push(parseInlineMarkdown(current.trim()).text);
    return cells;
}

function isTableStart(lines: readonly string[], index: number): boolean {
    const header = lines[index];
    const separator = lines[index + 1];
    if (!header || !separator) return false;
    return header.includes("|") && TABLE_SEP_RE.test(separator.trim());
}

function parseStandaloneMarkdownImage(
    trimmed: string
): { alt: string; src: string } | null {
    if (!trimmed.startsWith("![")) return null;
    const closeBracket = findMatchingBracket(trimmed, 1);
    if (closeBracket < 0 || trimmed[closeBracket + 1] !== "(") return null;
    const closeParen = findMatchingParen(trimmed, closeBracket + 1);
    if (closeParen !== trimmed.length - 1) return null;
    const rawAlt = trimmed
        .slice(2, closeBracket)
        .replace(/\\([[\]\\])/g, "$1")
        .trim();
    const rawDest =
        trimmed
            .slice(closeBracket + 2, closeParen)
            .trim()
            .replace(/^<|>$/g, "")
            .split(/\s+/)[0] ?? "";
    const src = isSafeImageHref(rawDest);
    if (!src) return null;
    return { alt: rawAlt, src };
}

function isBlockStarter(lines: readonly string[], index: number): boolean {
    const line = lines[index];
    if (line === undefined) return true;
    const trimmed = line.trim();
    if (trimmed === "") return true;
    if (trimmed.startsWith("<!--")) return true;
    if (
        trimmed === "$$" ||
        (trimmed.startsWith("$$") &&
            trimmed.endsWith("$$") &&
            trimmed.length > 4)
    ) {
        return true;
    }
    if (FENCE_OPEN.test(line)) return true;
    if (HEADING_RE.test(line)) return true;
    if (DIVIDER_RE.test(line)) return true;
    if (QUOTE_RE.test(line)) return true;
    if (LIST_ITEM_RE.test(line)) return true;
    if (parseStandaloneMarkdownImage(trimmed) !== null) return true;
    if (STANDALONE_WIKI_EMBED_RE.test(trimmed)) return true;
    if (isTableStart(lines, index)) return true;
    return false;
}

function parseRawBlocks(markdown: string): RawFocusBlock[] {
    const cleaned = splitFrontmatter(markdown)
        .body.replace(/\r\n?/g, "\n")
        .replace(/\u00a0/g, " ");
    const lines = cleaned.split("\n");
    const blocks: RawFocusBlock[] = [];
    let i = 0;
    let orderedCounter = 0;

    while (i < lines.length) {
        const line = lines[i] ?? "";
        const trimmed = line.trim();
        if (trimmed === "") {
            i++;
            continue;
        }

        const fence = FENCE_OPEN.exec(line);
        const fenceMarker = fence?.[1] ?? fence?.[3];
        if (fence && fenceMarker) {
            orderedCounter = 0;
            const fenceChar = fenceMarker[0] ?? "`";
            const fenceLen = fenceMarker.length;
            const rawInfo = fence[2] ?? fence[4] ?? "";
            const lang = rawInfo.trim().split(/\s+/)[0]?.toLowerCase();
            i++;
            const codeLines: string[] = [];
            while (i < lines.length) {
                const candidate = lines[i] ?? "";
                const closeRe = new RegExp(
                    `^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`
                );
                if (closeRe.test(candidate)) {
                    i++;
                    break;
                }
                codeLines.push(candidate);
                i++;
            }
            const codeText = codeLines.join("\n").replace(/\n+$/, "");
            if (codeText.length > 0 && !(lang && SKIP_CODE_LANGS.has(lang))) {
                blocks.push({
                    kind: "code",
                    text: codeText,
                    ...(lang && { code: { language: lang } }),
                });
            }
            continue;
        }

        if (trimmed.startsWith("<!--")) {
            let ended = trimmed.includes("-->");
            i++;
            while (!ended && i < lines.length) {
                if ((lines[i] ?? "").includes("-->")) ended = true;
                i++;
            }
            continue;
        }

        if (trimmed === "$$") {
            orderedCounter = 0;
            i++;
            const mathLines: string[] = [];
            while (i < lines.length) {
                const candidate = lines[i] ?? "";
                if (candidate.trim() === "$$") {
                    i++;
                    break;
                }
                mathLines.push(candidate);
                i++;
            }
            const mathText = mathLines.join("\n").trim();
            if (mathText.length > 0) {
                blocks.push({ kind: "code", text: mathText });
            }
            continue;
        }

        if (
            trimmed.startsWith("$$") &&
            trimmed.endsWith("$$") &&
            trimmed.length > 4
        ) {
            orderedCounter = 0;
            const mathText = trimmed.slice(2, -2).trim();
            if (mathText.length > 0) {
                blocks.push({ kind: "code", text: mathText });
            }
            i++;
            continue;
        }

        if (DIVIDER_RE.test(line)) {
            orderedCounter = 0;
            blocks.push({ kind: "divider", text: "" });
            i++;
            continue;
        }

        const heading = HEADING_RE.exec(line);
        if (heading && heading[1] && heading[2] !== undefined) {
            orderedCounter = 0;
            const parsed = parseInlineMarkdown(heading[2]);
            if (parsed.text.length > 0) {
                blocks.push({
                    kind: "heading",
                    level: heading[1].length,
                    text: parsed.text,
                    marks: parsed.marks,
                });
            }
            i++;
            continue;
        }

        const mdImg = parseStandaloneMarkdownImage(trimmed);
        if (mdImg) {
            orderedCounter = 0;
            blocks.push({
                kind: "figure",
                text: mdImg.alt,
                figure: { src: mdImg.src, alt: mdImg.alt },
            });
            i++;
            continue;
        }

        const wikiEmbed = STANDALONE_WIKI_EMBED_RE.exec(trimmed);
        if (wikiEmbed && wikiEmbed[1]) {
            orderedCounter = 0;
            const target = wikiEmbed[1].trim();
            const alias = (wikiEmbed[2] ?? "").trim();
            if (IMAGE_EXTENSIONS.test(target)) {
                const caption =
                    alias && !/^\d+(?:x\d+)?$/.test(alias) ? alias : "";
                blocks.push({
                    kind: "figure",
                    text: caption,
                    figure: { embedTarget: target, alt: caption || target },
                });
            } else {
                const parsed = parseInlineMarkdown(
                    `[[${target}${alias ? `|${alias}` : ""}]]`
                );
                if (parsed.text.length > 0) {
                    blocks.push({
                        kind: "paragraph",
                        text: parsed.text,
                        marks: parsed.marks,
                    });
                }
            }
            i++;
            continue;
        }

        if (isTableStart(lines, i)) {
            orderedCounter = 0;
            const rows: string[][] = [splitTableCells(line)];
            i += 2;
            while (i < lines.length) {
                const rowLine = lines[i] ?? "";
                if (rowLine.trim() === "" || !rowLine.includes("|")) break;
                rows.push(splitTableCells(rowLine));
                i++;
            }
            blocks.push({
                kind: "table",
                text: rows.map((row) => row.join("\t")).join("\n"),
                table: { rows },
            });
            continue;
        }

        if (QUOTE_RE.test(line)) {
            orderedCounter = 0;
            const quoteParts: string[] = [];
            while (i < lines.length) {
                const match = QUOTE_RE.exec(lines[i] ?? "");
                if (!match) break;
                quoteParts.push(match[1] ?? "");
                i++;
            }
            const firstQuoteLine = quoteParts[0]?.trim() ?? "";
            const callout = CALLOUT_HEADER_RE.exec(firstQuoteLine);
            if (callout) {
                const title = (callout[2] ?? "").trim();
                quoteParts.shift();
                if (title.length > 0) {
                    quoteParts.unshift(`**${title}**`);
                }
            }
            const quoteParagraphs = quoteParts
                .join("\n")
                .split(/\n{2,}/)
                .map((part) => part.replace(/\n/g, " ").trim())
                .filter((part) => part.length > 0);
            for (const para of quoteParagraphs) {
                const parsed = parseInlineMarkdown(para);
                if (parsed.text.length > 0) {
                    blocks.push({
                        kind: "quote",
                        text: parsed.text,
                        marks: parsed.marks,
                    });
                }
            }
            continue;
        }

        const listMatch = LIST_ITEM_RE.exec(line);
        if (listMatch && listMatch[2] && listMatch[4] !== undefined) {
            const indent = (listMatch[1] ?? "").replace(/\t/g, "  ").length;
            const ordered = listMatch[3] !== undefined;
            const depth = Math.floor(indent / 2);
            orderedCounter = ordered
                ? Number(listMatch[3]) || orderedCounter + 1
                : 0;
            const itemLines = [listMatch[4]];
            i++;
            while (i < lines.length) {
                const nextLine = lines[i] ?? "";
                if (nextLine.trim() === "") break;
                if (isBlockStarter(lines, i)) break;
                itemLines.push(nextLine.trim());
                i++;
            }
            const joined = itemLines
                .join(" ")
                .replace(/^\[([ xX])\]\s+/, (_, check: string) =>
                    check.toLowerCase() === "x" ? "[x] " : "[ ] "
                );
            const parsed = parseInlineMarkdown(joined);
            if (parsed.text.length > 0) {
                blocks.push({
                    kind: "list-item",
                    list: {
                        ordered,
                        depth,
                        index: ordered ? orderedCounter : 0,
                    },
                    text: parsed.text,
                    marks: parsed.marks,
                });
            }
            continue;
        }

        orderedCounter = 0;
        const paraLines: string[] = [trimmed];
        i++;
        while (i < lines.length && !isBlockStarter(lines, i)) {
            paraLines.push((lines[i] ?? "").trim());
            i++;
        }
        const parsed = parseInlineMarkdown(paraLines.join(" "));
        if (parsed.text.length > 0) {
            blocks.push({
                kind: "paragraph",
                text: parsed.text,
                marks: parsed.marks,
            });
        }
    }

    return blocks;
}

function sentenceRangesForBlock(block: RawFocusBlock): TextRange[] {
    if (!PROSE_KINDS.has(block.kind) || block.text.trim().length === 0) {
        return [];
    }
    if (block.kind === "heading") {
        return [{ start: 0, end: block.text.length }];
    }
    const marks = block.marks ?? [];
    const protect = marks.filter((mark) => mark.kind === "code");
    const trailers = marks.filter((mark) => mark.kind === "sup");
    return segmentSentences(block.text, protect, trailers);
}

function normalizeTitle(value: string): string {
    return value
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
}

export function parseMarkdownDocument(
    markdown: string,
    fallbackTitle = "Untitled"
): FocusDocument {
    const rawBlocks = parseRawBlocks(markdown);
    const blocks: FocusBlock[] = [];
    const sentences: FocusSentence[] = [];
    const parts: string[] = [];
    let offset = 0;

    for (const raw of rawBlocks) {
        if (
            raw.text.length === 0 &&
            raw.kind !== "figure" &&
            raw.kind !== "divider"
        ) {
            continue;
        }
        if (parts.length > 0) {
            parts.push(BLOCK_SEPARATOR);
            offset += BLOCK_SEPARATOR.length;
        }
        const id = `b${blocks.length + 1}`;
        const marks: FocusInlineMark[] = (raw.marks ?? []).map((mark) => ({
            ...mark,
            start: mark.start + offset,
            end: mark.end + offset,
        }));
        const block: FocusBlock = {
            id,
            kind: raw.kind,
            start: offset,
            end: offset + raw.text.length,
            sentenceIds: [],
            marks,
            ...(raw.level !== undefined && { level: raw.level }),
            ...(raw.list && { list: raw.list }),
            ...(raw.figure && { figure: raw.figure }),
            ...(raw.table && { table: raw.table }),
            ...(raw.code && { code: raw.code }),
        };
        for (const range of sentenceRangesForBlock(raw)) {
            const sentence: FocusSentence = {
                id: `s${sentences.length + 1}`,
                index: sentences.length,
                blockId: id,
                start: offset + range.start,
                end: offset + range.end,
            };
            sentences.push(sentence);
            block.sentenceIds.push(sentence.id);
        }
        blocks.push(block);
        parts.push(raw.text);
        offset += raw.text.length;
    }

    const text = parts.join("");
    const wordCount = blocks
        .filter((block) => PROSE_KINDS.has(block.kind))
        .reduce(
            (sum, block) =>
                sum + countWords(text.slice(block.start, block.end)),
            0
        );

    const trimmedFallback = fallbackTitle.trim();
    const firstHeading = blocks.find((block) => block.kind === "heading");
    const title =
        trimmedFallback ||
        (firstHeading
            ? text.slice(firstHeading.start, firstHeading.end).trim()
            : "Untitled");
    const firstBlock = blocks[0];
    const titleBlockId =
        firstBlock?.kind === "heading" &&
        normalizeTitle(text.slice(firstBlock.start, firstBlock.end)) ===
            normalizeTitle(title)
            ? firstBlock.id
            : null;

    return {
        title,
        titleBlockId,
        text,
        blocks,
        sentences,
        wordCount,
    };
}

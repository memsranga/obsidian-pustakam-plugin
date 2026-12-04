import { FRONTMATTER_KEYS, TETHER_DEFAULT_ICON } from "src/constants";
import { splitFrontmatter } from "src/editor/frontmatterSplit";
import { stringify } from "yaml";
import { arxivUrls, parseArxivId } from "./arxiv";
import type { ImportedArticle, IngestBlock, IngestInlineMark } from "./types";

const MAX_FILENAME_CHARS = 100;

export function safeNoteTitle(rawTitle: string): string {
    const cleaned = rawTitle
        .replace(/[\r\n\t]+/g, " ")
        .replace(/[\\/:*?"<>|#^[\]]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^\.+|\.+$/g, "")
        .trim();
    if (!cleaned) return "Untitled";
    if (cleaned.length <= MAX_FILENAME_CHARS) return cleaned;
    const sliced = cleaned.slice(0, MAX_FILENAME_CHARS);
    const lastSpace = sliced.lastIndexOf(" ");
    const capped = (lastSpace >= 50 ? sliced.slice(0, lastSpace) : sliced)
        .trim()
        .replace(/\.+$/, "")
        .trim();
    return capped || "Untitled";
}

export function normalizeSourceUrl(raw: string): string {
    const paper = parseArxivId(raw);
    if (paper) return arxivUrls(paper).abs;
    try {
        const parsed = new URL(raw.trim());
        parsed.hash = "";
        const normalizedPath =
            parsed.pathname.length > 1
                ? parsed.pathname.replace(/\/+$/, "")
                : parsed.pathname;
        parsed.pathname = normalizedPath;
        return parsed.toString();
    } catch {
        return raw.trim();
    }
}

function inlineCodeFence(code: string): string {
    let maxRun = 0;
    for (const match of code.matchAll(/`+/g)) {
        if (match[0].length > maxRun) maxRun = match[0].length;
    }
    const fence = "`".repeat(maxRun + 1);
    const needsPad =
        code.startsWith("`") ||
        code.endsWith("`") ||
        (code.startsWith(" ") && code.endsWith(" ") && code.trim().length > 0);
    return needsPad ? `${fence} ${code} ${fence}` : `${fence}${code}${fence}`;
}

function escapeAlt(text: string): string {
    return text
        .replace(/[\r\n]+/g, " ")
        .replace(/([[\]])/g, "\\$1")
        .trim();
}

function escapeTableCell(cell: string): string {
    return cell
        .replace(/[\r\n]+/g, " ")
        .replace(/\|/g, "\\|")
        .trim();
}

function codeFenceFor(content: string): string {
    let maxRun = 2;
    for (const match of content.matchAll(/`+/g)) {
        if (match[0].length > maxRun) maxRun = match[0].length;
    }
    return "`".repeat(maxRun + 1);
}

function encodeMarkdownUrl(href: string): string {
    return href
        .trim()
        .replace(/\s+/g, "%20")
        .replace(/\(/g, "%28")
        .replace(/\)/g, "%29");
}

function wrapEmphasis(content: string, delimiter: string): string {
    const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(content);
    const lead = match?.[1] ?? "";
    const core = match?.[2] ?? "";
    const trail = match?.[3] ?? "";
    if (!core) return content;
    return `${lead}${delimiter}${core}${delimiter}${trail}`;
}

const MARK_PRIORITY: Record<IngestInlineMark["kind"], number> = {
    link: 0,
    strong: 1,
    em: 2,
    sup: 3,
    sub: 4,
    code: 5,
    math: 6,
};

function emitInlineRange(
    text: string,
    start: number,
    end: number,
    marks: readonly IngestInlineMark[],
    insideLink: boolean,
    insideStrong: boolean
): string {
    const eligible = marks
        .map((m) => ({
            ...m,
            start: Math.max(start, m.start),
            end: Math.min(end, m.end),
        }))
        .filter((m) => m.end > m.start)
        .sort(
            (a, b) =>
                a.start - b.start ||
                b.end - a.end ||
                MARK_PRIORITY[a.kind] - MARK_PRIORITY[b.kind]
        );

    let out = "";
    let pos = start;

    while (pos < end) {
        const next = eligible.find((m) => m.start >= pos);
        if (!next) {
            const plain = text.slice(pos, end);
            out += insideLink ? plain.replace(/([[\]])/g, "\\$1") : plain;
            break;
        }
        if (next.start > pos) {
            const plain = text.slice(pos, next.start);
            out += insideLink ? plain.replace(/([[\]])/g, "\\$1") : plain;
            pos = next.start;
        }

        const spanEnd = next.end;
        if (next.kind === "math") {
            out += next.tex ? `$${next.tex}$` : text.slice(pos, spanEnd);
            pos = spanEnd;
            continue;
        }
        if (next.kind === "code") {
            out += inlineCodeFence(text.slice(pos, spanEnd));
            pos = spanEnd;
            continue;
        }

        const innerMarks = eligible.filter(
            (m) => m !== next && m.start < spanEnd && m.end > pos
        );
        const inner = emitInlineRange(
            text,
            pos,
            spanEnd,
            innerMarks,
            insideLink || next.kind === "link",
            insideStrong || next.kind === "strong"
        );

        switch (next.kind) {
            case "link":
                out += next.href
                    ? `[${inner}](${encodeMarkdownUrl(next.href)})`
                    : inner;
                break;
            case "strong":
                out += wrapEmphasis(inner, "**");
                break;
            case "em":
                out += wrapEmphasis(inner, insideStrong ? "_" : "*");
                break;
            case "sup":
                out += `<sup>${inner}</sup>`;
                break;
            case "sub":
                out += `<sub>${inner}</sub>`;
                break;
        }
        pos = spanEnd;
    }

    return out;
}

export function serializeInline(
    text: string,
    marks: readonly IngestInlineMark[] = []
): string {
    if (marks.length === 0) return text;
    return emitInlineRange(text, 0, text.length, marks, false, false);
}

function serializeBlock(block: IngestBlock): string {
    switch (block.kind) {
        case "heading": {
            const level = Math.min(6, Math.max(1, block.level ?? 2));
            return `${"#".repeat(level)} ${serializeInline(block.text, block.marks)}`;
        }
        case "paragraph":
        case "reference":
            return serializeInline(block.text, block.marks);
        case "quote":
            return `> ${serializeInline(block.text, block.marks)}`;
        case "list-item": {
            const depth = block.list?.depth ?? 0;
            const indent = "  ".repeat(depth);
            const marker = block.list?.ordered
                ? `${(block.list.index ?? 0) + 1}. `
                : "- ";
            return `${indent}${marker}${serializeInline(block.text, block.marks)}`;
        }
        case "code": {
            const fence = codeFenceFor(block.text);
            const lang = block.code?.language ?? "";
            return `${fence}${lang}\n${block.text}\n${fence}`;
        }
        case "math": {
            if (block.math?.tex) {
                return `$$\n${block.math.tex}\n$$`;
            }
            return block.text;
        }
        case "figure": {
            const parts: string[] = [];
            if (block.figure?.src) {
                const alt = escapeAlt(block.figure.alt ?? block.text);
                parts.push(`![${alt}](${encodeMarkdownUrl(block.figure.src)})`);
            }
            if (
                block.text.trim() &&
                block.text.trim() !== (block.figure?.alt ?? "").trim()
            ) {
                parts.push(`*${serializeInline(block.text, block.marks)}*`);
            }
            return parts.join("\n\n");
        }
        case "table": {
            const rows = block.table?.rows ?? [];
            if (rows.length === 0) return "";
            const colCount = Math.max(...rows.map((r) => r.length));
            if (colCount === 0) return "";
            const padRow = (row: string[]): string[] =>
                Array.from({ length: colCount }, (_, idx) =>
                    escapeTableCell(row[idx] ?? "")
                );
            const header = padRow(rows[0] ?? []);
            const sep = Array.from({ length: colCount }, () => "---");
            const body = rows.slice(1).map(padRow);
            const lines = [
                `| ${header.join(" | ")} |`,
                `| ${sep.join(" | ")} |`,
                ...body.map((row) => `| ${row.join(" | ")} |`),
            ];
            if (block.table?.caption) {
                lines.push("", `*${block.table.caption}*`);
            }
            return lines.join("\n");
        }
    }
}

export function articleBodyToMarkdown(
    article: ImportedArticle,
    includeTitleHeading: boolean
): string {
    const bodyParts: string[] = [];

    if (includeTitleHeading && article.title.trim()) {
        bodyParts.push(`# ${article.title.trim()}`);
    }

    for (let i = 0; i < article.blocks.length; i++) {
        const block = article.blocks[i];
        if (!block) continue;
        if (block.kind === "list-item") {
            const listLines: string[] = [];
            while (
                i < article.blocks.length &&
                article.blocks[i]?.kind === "list-item"
            ) {
                const item = article.blocks[i];
                if (item) listLines.push(serializeBlock(item));
                i++;
            }
            i--;
            if (listLines.length > 0) bodyParts.push(listLines.join("\n"));
            continue;
        }
        const rendered = serializeBlock(block);
        if (rendered.trim().length > 0) {
            bodyParts.push(rendered);
        }
    }

    return bodyParts.join("\n\n");
}

export function articleToMarkdown(
    article: ImportedArticle,
    importedAt = new Date()
): string {
    const frontmatterObj: Record<string, string | boolean> = {
        [FRONTMATTER_KEYS.tether]: true,
        [FRONTMATTER_KEYS.locked]: true,
        [FRONTMATTER_KEYS.icon]: TETHER_DEFAULT_ICON,
        source: article.url,
    };
    if (article.byline) frontmatterObj.author = article.byline;
    if (article.siteName) frontmatterObj.site = article.siteName;
    frontmatterObj.imported_at = importedAt.toISOString();

    const fm = `---\n${stringify(frontmatterObj).trimEnd()}\n---`;
    const noteTitle = safeNoteTitle(article.title);
    const body = articleBodyToMarkdown(
        article,
        noteTitle !== article.title.trim()
    );

    return `${fm}\n\n${body}\n`;
}

export function appendBodyToMarkdown(
    existingContent: string,
    addition: string
): string {
    const trimmedAddition = addition.trim();
    if (!trimmedAddition) return existingContent;
    const { fm, body } = splitFrontmatter(existingContent);
    const prefix = fm ? `${fm.trimEnd()}\n\n` : "";
    const existingBody = body.trim();
    if (!existingBody) {
        return `${prefix}${trimmedAddition}\n`;
    }
    return `${prefix}${existingBody}\n\n${trimmedAddition}\n`;
}

const WIKILINK_LINE_RE = /^\s*(?:[-*]\s*)?\[\[[^\]]+\]\]\s*$/;

export function appendLinkToMarkdown(
    existingContent: string,
    linkText: string
): string {
    const trimmedLink = linkText.trim();
    if (!trimmedLink) return existingContent;
    const { fm, body } = splitFrontmatter(existingContent);
    const prefix = fm ? `${fm.trimEnd()}\n\n` : "";
    const existingBody = body.trimEnd();
    if (!existingBody.trim()) {
        return `${prefix}${trimmedLink}\n`;
    }
    const lastLine =
        existingBody
            .split("\n")
            .reverse()
            .find((line) => line.trim() !== "") ?? "";
    const separator = WIKILINK_LINE_RE.test(lastLine) ? "\n" : "\n\n";
    return `${prefix}${existingBody.replace(/^\n+/, "")}${separator}${trimmedLink}\n`;
}

const URL_FRONTMATTER_KEYS = ["url", "link", "source"];

export function extractUrlFromFrontmatter(
    fm: Record<string, unknown> | null | undefined
): string | null {
    if (!fm) return null;
    const entries = Object.entries(fm);
    for (const targetKey of URL_FRONTMATTER_KEYS) {
        for (const [key, value] of entries) {
            if (key.toLowerCase() !== targetKey) continue;
            if (typeof value !== "string") continue;
            const trimmed = value.trim();
            if (/^(?:https?:\/\/|arxiv:)/i.test(trimmed)) {
                return trimmed;
            }
        }
    }
    return null;
}

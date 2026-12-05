import type { App, TFile } from "obsidian";
import { FRONTMATTER_KEYS } from "src/constants";
import { splitFrontmatter } from "src/editor/frontmatterSplit";
import { parse } from "yaml";
import type { TextRange } from "./sentences";

export interface ReaderAnnotation extends TextRange {
    id: string;
    quote: string;
    prefix: string;
    suffix: string;
    color: "yellow";
    comment: string;
    createdAt: string;
    updatedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseAnnotations(value: unknown): ReaderAnnotation[] {
    if (value === undefined || value === null) return [];
    if (
        !isRecord(value) ||
        value.version !== 1 ||
        !Array.isArray(value.items)
    ) {
        throw new Error(
            "Unsupported Tether annotation data. No annotations were changed."
        );
    }
    const ids = new Set<string>();
    for (const item of value.items as unknown[]) {
        if (
            !isRecord(item) ||
            typeof item.id !== "string" ||
            !item.id ||
            ids.has(item.id) ||
            typeof item.quote !== "string" ||
            !item.quote ||
            typeof item.prefix !== "string" ||
            typeof item.suffix !== "string" ||
            item.color !== "yellow" ||
            typeof item.comment !== "string" ||
            typeof item.createdAt !== "string" ||
            typeof item.updatedAt !== "string" ||
            typeof item.start !== "number" ||
            !Number.isSafeInteger(item.start) ||
            item.start < 0 ||
            typeof item.end !== "number" ||
            !Number.isSafeInteger(item.end) ||
            item.end - item.start !== item.quote.length
        ) {
            throw new Error(
                "Invalid Tether annotation data. No annotations were changed."
            );
        }
        ids.add(item.id);
    }
    return value.items as ReaderAnnotation[];
}

export function annotationsFromMarkdown(content: string): ReaderAnnotation[] {
    const { fm } = splitFrontmatter(content);
    if (!fm) return [];
    const frontmatter: unknown = parse(
        fm.replace(/^---\r?\n/, "").replace(/---(?:\r?\n)?$/, "")
    );
    return parseAnnotations(
        isRecord(frontmatter)
            ? frontmatter[FRONTMATTER_KEYS.annotations]
            : undefined
    );
}

export function createAnnotation(
    text: string,
    range: TextRange
): ReaderAnnotation {
    const now = new Date().toISOString();
    return {
        id: crypto.randomUUID(),
        ...range,
        quote: text.slice(range.start, range.end),
        prefix: text.slice(Math.max(0, range.start - 32), range.start),
        suffix: text.slice(range.end, range.end + 32),
        color: "yellow",
        comment: "",
        createdAt: now,
        updatedAt: now,
    };
}

export function resolveAnnotation(
    text: string,
    annotation: ReaderAnnotation
): TextRange | null {
    const { start, end, quote, prefix, suffix } = annotation;
    if (
        text.slice(start, end) === quote &&
        text.slice(0, start).endsWith(prefix) &&
        text.slice(end).startsWith(suffix)
    ) {
        return { start, end };
    }
    const matches: { range: TextRange; score: number }[] = [];
    for (
        let at = text.indexOf(quote);
        at !== -1;
        at = text.indexOf(quote, at + 1)
    ) {
        let before = 0;
        let after = 0;
        while (
            before < prefix.length &&
            at - before > 0 &&
            text[at - before - 1] === prefix[prefix.length - before - 1]
        ) {
            before++;
        }
        while (
            after < suffix.length &&
            text[at + quote.length + after] === suffix[after]
        ) {
            after++;
        }
        matches.push({
            range: { start: at, end: at + quote.length },
            score: before + after,
        });
    }
    matches.sort((a, b) => b.score - a.score);
    const best = matches[0];
    return best &&
        best.score >= Math.min(16, prefix.length + suffix.length) &&
        (matches.length === 1 || best.score > (matches[1]?.score ?? 0))
        ? best.range
        : null;
}

export async function writeAnnotation(
    app: App,
    file: TFile,
    change: ReaderAnnotation | { id: string; delete: true }
): Promise<void> {
    await app.fileManager.processFrontMatter(
        file,
        (fm: Record<string, unknown>) => {
            const items = parseAnnotations(fm[FRONTMATTER_KEYS.annotations]);
            const next = items.filter((item) => item.id !== change.id);
            if (!("delete" in change)) {
                const index = items.findIndex((item) => item.id === change.id);
                next.splice(index < 0 ? next.length : index, 0, change);
            }
            if (next.length === 0) {
                delete fm[FRONTMATTER_KEYS.annotations];
            } else {
                fm[FRONTMATTER_KEYS.annotations] = { version: 1, items: next };
            }
        }
    );
}

export function annotationSelection(
    article: HTMLElement,
    text: string,
    selection: Selection | null
): TextRange | null {
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1)
        return null;
    const range = selection.getRangeAt(0);
    if (
        !article.contains(range.startContainer) ||
        !article.contains(range.endContainer)
    ) {
        return null;
    }
    let start: number | null = null;
    let end = 0;
    for (const leaf of Array.from(
        article.querySelectorAll<HTMLElement>("[data-o]")
    )) {
        if (!range.intersectsNode(leaf)) continue;
        const base = Number(leaf.dataset["o"]);
        const localOffset = (node: Node, offset: number): number => {
            const prefix = article.ownerDocument.createRange();
            prefix.selectNodeContents(leaf);
            prefix.setEnd(node, offset);
            return prefix.toString().length;
        };
        const from = leaf.contains(range.startContainer)
            ? localOffset(range.startContainer, range.startOffset)
            : 0;
        const to = leaf.contains(range.endContainer)
            ? localOffset(range.endContainer, range.endOffset)
            : (leaf.textContent?.length ?? 0);
        if (to <= from) continue;
        start ??= base + from;
        end = base + to;
    }
    if (start === null) return null;
    while (start < end && /\s/.test(text[start] ?? "")) start++;
    while (end > start && /\s/.test(text[end - 1] ?? "")) end--;
    return end > start ? { start, end } : null;
}

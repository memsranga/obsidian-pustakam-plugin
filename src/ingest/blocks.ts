import { JUNK_TEXT } from "./clean";
import { isDisplayMath, mathFallbackText, texOf } from "./math";
import type { IngestBlock, IngestInlineMark, IngestMarkKind } from "./types";

const BLOCK_TAGS = new Set([
    "address",
    "article",
    "aside",
    "blockquote",
    "center",
    "details",
    "dialog",
    "dd",
    "div",
    "dl",
    "dt",
    "fieldset",
    "figcaption",
    "figure",
    "footer",
    "form",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "header",
    "hgroup",
    "hr",
    "li",
    "main",
    "nav",
    "ol",
    "p",
    "pre",
    "section",
    "summary",
    "table",
    "ul",
    "img",
    "picture",
    "video",
    "audio",
]);
const BLOCK_SELECTOR = [...BLOCK_TAGS].filter((t) => t !== "img").join(",");
const MAX_TABLE_ROWS = 300;
const MAX_TABLE_COLS = 30;
const REFERENCES_HEADING =
    /^(?:\d+[.\s]*)?(?:references|bibliography|works cited|literature cited|citations|sources)$/i;

interface OpenMark {
    kind: IngestMarkKind;
    start: number | null;
    href?: string;
    tex?: string;
}

class InlineBuilder {
    text = "";
    readonly marks: IngestInlineMark[] = [];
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

    space(): void {
        this.pendingSpace = true;
    }

    openMark(
        kind: IngestMarkKind,
        extra: { href?: string; tex?: string } = {}
    ): OpenMark {
        const mark: OpenMark = { kind, start: null, ...extra };
        this.open.push(mark);
        return mark;
    }

    closeMark(mark: OpenMark): void {
        const index = this.open.lastIndexOf(mark);
        if (index >= 0) this.open.splice(index, 1);
        if (mark.start === null || this.text.length <= mark.start) return;
        this.marks.push({
            kind: mark.kind,
            start: mark.start,
            end: this.text.length,
            ...(mark.href !== undefined && { href: mark.href }),
            ...(mark.tex !== undefined && { tex: mark.tex }),
        });
    }
}

export interface BlockOptions {
    baseUrl: string;
    trimEdges?: boolean;
    postProcess?: boolean;
    preserveCodeWhitespace?: boolean;
    limitTables?: boolean;
}

interface Context {
    options: BlockOptions;
    quote: boolean;
}

export function resolveUrl(
    raw: string | null,
    base: string
): string | undefined {
    if (!raw) return undefined;
    const value = raw.trim();
    if (value === "") return undefined;
    try {
        const parsed = new URL(value, base || undefined);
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

export function firstSrcsetUrl(srcset: string | null): string | null {
    if (!srcset) return null;
    const trimmed = srcset.replace(/^[\s,]+/, "");
    if (!trimmed) return null;
    const ws = trimmed.search(/\s/);
    const token = ws >= 0 ? trimmed.slice(0, ws) : trimmed;
    const cleaned = token.replace(/,+$/, "");
    return cleaned || null;
}

export function imageSource(img: Element, base: string): string | undefined {
    const candidates = [
        img.getAttribute("data-src"),
        img.getAttribute("data-original"),
        img.getAttribute("data-lazy-src"),
        img.getAttribute("src"),
        firstSrcsetUrl(img.getAttribute("srcset")),
    ];
    for (const candidate of candidates) {
        if (!candidate) continue;
        const trimmed = candidate.trim();
        if (!trimmed) continue;
        try {
            const parsed = new URL(trimmed, base || undefined);
            if (parsed.protocol === "http:" || parsed.protocol === "https:") {
                return parsed.toString();
            }
        } catch {
            continue;
        }
    }
    return undefined;
}

export function isTinyImage(img: Element): boolean {
    const w = Number(img.getAttribute("width") ?? "0");
    const h = Number(img.getAttribute("height") ?? "0");
    return (w > 0 && w <= 32) || (h > 0 && h <= 32);
}

const tag = (el: Element): string => el.localName.toLowerCase();

function collectInline(el: Element, out: InlineBuilder, ctx: Context): void {
    for (const node of Array.from(el.childNodes)) {
        if (node.nodeType === 3) {
            out.append(node.textContent ?? "");
            continue;
        }
        if (node.nodeType !== 1) continue;
        const child = node as Element;
        const name = tag(child);
        if (name === "br") {
            out.space();
            continue;
        }
        if (name === "math") {
            const tex = texOf(child);
            const mark = out.openMark("math", tex ? { tex } : {});
            out.append(mathFallbackText(child));
            out.closeMark(mark);
            continue;
        }
        if (
            name === "img" ||
            name === "svg" ||
            name === "picture" ||
            name === "video" ||
            name === "audio"
        ) {
            continue;
        }
        let kind: IngestMarkKind | null = null;
        let href: string | undefined;
        if (name === "a") {
            href = resolveUrl(child.getAttribute("href"), ctx.options.baseUrl);
            if (href) kind = "link";
        } else if (
            name === "em" ||
            name === "i" ||
            name === "var" ||
            name === "dfn"
        ) {
            kind = "em";
        } else if (name === "strong" || name === "b") {
            kind = "strong";
        } else if (
            name === "code" ||
            name === "kbd" ||
            name === "samp" ||
            name === "tt"
        ) {
            kind = "code";
        } else if (name === "sup") {
            kind = "sup";
        } else if (name === "sub") {
            kind = "sub";
        }
        if (BLOCK_TAGS.has(name)) out.space();
        const mark = kind ? out.openMark(kind, href ? { href } : {}) : null;
        collectInline(child, out, ctx);
        if (mark) out.closeMark(mark);
        if (BLOCK_TAGS.has(name) || child.classList.contains("ltx_tag")) {
            out.space();
        }
    }
}

function inlineBlock(
    el: Element,
    ctx: Context
): { text: string; marks: IngestInlineMark[] } {
    const builder = new InlineBuilder();
    collectInline(el, builder, ctx);
    return { text: builder.text, marks: builder.marks };
}

function codeBlock(
    pre: Element,
    preserveWhitespace = false
): IngestBlock | null {
    const raw = pre.textContent ?? "";
    const text = preserveWhitespace
        ? raw.replace(/\n$/, "")
        : raw.replace(/^\n+|\s+$/g, "");
    if (text === "") return null;
    const classes = `${pre.className} ${pre.querySelector("code")?.className ?? ""}`;
    const language = /(?:language|lang)-([\w+#-]+)/.exec(classes)?.[1];
    return { kind: "code", text, ...(language && { code: { language } }) };
}

function mathBlock(container: Element): IngestBlock | null {
    const maths =
        container.localName === "math"
            ? [container]
            : Array.from(container.querySelectorAll("math"));
    if (maths.length === 0) return null;
    const tex = maths
        .map((m) => texOf(m))
        .filter((t): t is string => t !== undefined);
    const text = maths.map((m) => mathFallbackText(m)).join(" ");
    return {
        kind: "math",
        text,
        math: {
            ...(tex.length > 0 && { tex: tex.join(" \\\\ ") }),
        },
    };
}

function isLayoutTable(table: Element): boolean {
    if (table.getAttribute("role") === "presentation") return true;
    if (table.querySelector("table")) return true;
    const rows = Array.from(table.querySelectorAll("tr"));
    const maxCells = Math.max(0, ...rows.map((r) => r.children.length));
    return (
        maxCells <= 1 &&
        table.querySelector("p, div, h1, h2, h3, ul, ol") !== null
    );
}

function tableBlock(
    table: Element,
    caption?: { text: string; marks: IngestInlineMark[] },
    limitTables = true
): IngestBlock {
    const rows: string[][] = [];
    for (const tr of Array.from(table.querySelectorAll("tr")).slice(
        0,
        limitTables ? MAX_TABLE_ROWS : undefined
    )) {
        if (tr.closest("table") !== table) continue;
        const cells = Array.from(tr.children)
            .filter((c) => tag(c) === "td" || tag(c) === "th")
            .slice(0, limitTables ? MAX_TABLE_COLS : undefined)
            .map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim());
        if (cells.some((c) => c !== "")) rows.push(cells);
    }
    const ownCaption = table.querySelector("caption");
    const captionText =
        caption?.text ??
        (ownCaption
            ? inlineBlock(ownCaption, {
                  options: { baseUrl: "" },
                  quote: false,
              }).text
            : "");
    return {
        kind: "table",
        text: captionText,
        table: { rows, ...(captionText && { caption: captionText }) },
    };
}

function figureBlocks(figure: Element, ctx: Context): IngestBlock[] {
    const captionEl =
        Array.from(figure.children).find((c) => tag(c) === "figcaption") ??
        figure.querySelector("figcaption");
    const caption = captionEl
        ? inlineBlock(captionEl, ctx)
        : { text: "", marks: [] };
    const table = figure.querySelector("table");
    if (table && !isLayoutTable(table) && !/ltx_eq/.test(table.className)) {
        return [tableBlock(table, caption, ctx.options.limitTables)];
    }
    const pre = figure.querySelector("pre");
    if (pre) {
        const code = codeBlock(pre, ctx.options.preserveCodeWhitespace);
        const out: IngestBlock[] = code ? [code] : [];
        if (caption.text) {
            out.push({
                kind: "figure",
                text: caption.text,
                marks: caption.marks,
            });
        }
        return out;
    }
    const images = Array.from(figure.querySelectorAll("img")).filter(
        (img) => !isTinyImage(img)
    );
    if (images.length === 0) {
        const math = figure.querySelector("math") ? mathBlock(figure) : null;
        if (math) {
            return caption.text
                ? [
                      math,
                      {
                          kind: "figure",
                          text: caption.text,
                          marks: caption.marks,
                      },
                  ]
                : [math];
        }
        return caption.text
            ? [{ kind: "figure", text: caption.text, marks: caption.marks }]
            : [];
    }
    return images.map((img, i) => {
        const src = imageSource(img, ctx.options.baseUrl);
        const alt = img.getAttribute("alt")?.trim();
        const last = i === images.length - 1;
        return {
            kind: "figure",
            text: last ? caption.text : "",
            marks: last ? caption.marks : [],
            figure: { ...(src && { src }), ...(alt && { alt }) },
        };
    });
}

function listBlocks(
    list: Element,
    depth: number,
    ctx: Context,
    out: IngestBlock[]
): void {
    const ordered = tag(list) === "ol";
    let index = 0;
    for (const li of Array.from(list.children)) {
        if (tag(li) !== "li") {
            if (BLOCK_TAGS.has(tag(li))) walkBlock(li, ctx, out);
            continue;
        }
        const builder = new InlineBuilder();
        const deferred: Element[] = [];
        for (const node of Array.from(li.childNodes)) {
            if (node.nodeType === 1) {
                const child = node as Element;
                const name = tag(child);
                if (
                    name === "ul" ||
                    name === "ol" ||
                    name === "pre" ||
                    name === "table" ||
                    name === "figure"
                ) {
                    deferred.push(child);
                    continue;
                }
                const wrapper = li.ownerDocument.createElement("span");
                wrapper.appendChild(child.cloneNode(true));
                if (BLOCK_TAGS.has(name)) builder.space();
                collectInline(wrapper, builder, ctx);
                if (BLOCK_TAGS.has(name)) builder.space();
            } else if (node.nodeType === 3) {
                builder.append(node.textContent ?? "");
            }
        }
        if (builder.text) {
            const isReference = li.classList.contains("ltx_bibitem");
            out.push(
                isReference
                    ? {
                          kind: "reference",
                          text: builder.text,
                          marks: builder.marks,
                      }
                    : {
                          kind: "list-item",
                          text: builder.text,
                          marks: builder.marks,
                          list: { ordered, depth, index: index++ },
                      }
            );
        }
        for (const child of deferred) {
            const name = tag(child);
            if (name === "ul" || name === "ol") {
                listBlocks(child, Math.min(depth + 1, 4), ctx, out);
            } else {
                walkBlock(child, ctx, out);
            }
        }
    }
}

function walkBlock(el: Element, ctx: Context, out: IngestBlock[]): void {
    const name = tag(el);
    switch (name) {
        case "h1":
        case "h2":
        case "h3":
        case "h4":
        case "h5":
        case "h6": {
            const { text, marks } = inlineBlock(el, ctx);
            if (text) {
                const level = /^abstract$/i.test(text)
                    ? 2
                    : Number(name.slice(1));
                out.push({ kind: "heading", text, marks, level });
            }
            return;
        }
        case "p":
        case "dt":
        case "dd":
        case "summary":
        case "address":
        case "figcaption": {
            const hasImage = Array.from(el.querySelectorAll("img")).some(
                (img) => !isTinyImage(img)
            );
            if (
                el.querySelector(BLOCK_SELECTOR) ||
                (hasImage && name === "p")
            ) {
                walkChildren(el, ctx, out);
                return;
            }
            const { text, marks } = inlineBlock(el, ctx);
            const finalMarks =
                name === "dt" && text
                    ? [
                          ...marks,
                          {
                              kind: "strong" as const,
                              start: 0,
                              end: text.length,
                          },
                      ]
                    : marks;
            if (text) {
                out.push({
                    kind: ctx.quote ? "quote" : "paragraph",
                    text,
                    marks: finalMarks,
                });
            }
            return;
        }
        case "ul":
        case "ol":
            listBlocks(el, 0, ctx, out);
            return;
        case "li": {
            const { text, marks } = inlineBlock(el, ctx);
            if (text) {
                out.push({
                    kind: "list-item",
                    text,
                    marks,
                    list: { ordered: false, depth: 0, index: 0 },
                });
            }
            return;
        }
        case "blockquote":
            walkChildren(el, { ...ctx, quote: true }, out);
            return;
        case "pre": {
            const code = codeBlock(el, ctx.options.preserveCodeWhitespace);
            if (code) out.push(code);
            return;
        }
        case "figure":
            out.push(...figureBlocks(el, ctx));
            return;
        case "img":
        case "picture": {
            const img = name === "img" ? el : el.querySelector("img");
            if (!img || isTinyImage(img)) return;
            const src = imageSource(img, ctx.options.baseUrl);
            const alt = img.getAttribute("alt")?.trim();
            if (src) {
                out.push({
                    kind: "figure",
                    text: "",
                    figure: { src, ...(alt && { alt }) },
                });
            }
            return;
        }
        case "table": {
            if (/ltx_eq/.test(el.className)) {
                const math = mathBlock(el);
                if (math) out.push(math);
                return;
            }
            if (isLayoutTable(el)) walkChildren(el, ctx, out);
            else out.push(tableBlock(el, undefined, ctx.options.limitTables));
            return;
        }
        case "math": {
            const math = mathBlock(el);
            if (math) out.push(math);
            return;
        }
        case "hr":
        case "video":
        case "audio":
            return;
        default:
            walkChildren(el, ctx, out);
    }
}

function walkChildren(
    container: Element,
    ctx: Context,
    out: IngestBlock[]
): void {
    let builder = new InlineBuilder();
    const flush = (): void => {
        if (builder.text) {
            out.push({
                kind: ctx.quote ? "quote" : "paragraph",
                text: builder.text,
                marks: builder.marks,
            });
        }
        builder = new InlineBuilder();
    };
    let brRun = 0;
    for (const node of Array.from(container.childNodes)) {
        if (node.nodeType === 3) {
            if ((node.textContent ?? "").trim() !== "") brRun = 0;
            builder.append(node.textContent ?? "");
            continue;
        }
        if (node.nodeType !== 1) continue;
        const el = node as Element;
        const name = tag(el);
        if (name === "br") {
            brRun++;
            if (brRun >= 2) flush();
            else builder.space();
            continue;
        }
        brRun = 0;
        const isDisplay = name === "math" && isDisplayMath(el);
        const wrapsImage =
            el.querySelector("img") !== null &&
            (el.textContent ?? "").trim().length < 5;
        if (
            BLOCK_TAGS.has(name) ||
            isDisplay ||
            wrapsImage ||
            (el.querySelector(BLOCK_SELECTOR) !== null && name !== "a")
        ) {
            flush();
            walkBlock(el, ctx, out);
        } else {
            const wrapper = el.ownerDocument.createElement("span");
            wrapper.appendChild(el.cloneNode(true));
            collectInline(wrapper, builder, ctx);
        }
    }
    flush();
}

function linkShare(block: IngestBlock): number {
    if (block.text.length === 0) return 0;
    const linked = (block.marks ?? [])
        .filter((m) => m.kind === "link")
        .reduce((n, m) => n + (m.end - m.start), 0);
    return Math.min(1, linked / block.text.length);
}

const META_LINE =
    /\b\d+\s*(?:min|minute)s?\s+read\b|^(?:by|posted by|written by)\s+\p{Lu}[\p{L}.'-]+(?:\s+\p{Lu}[\p{L}.'-]+){0,3}\b|^(?:updated|published|posted)\s+(?:on\s+)?\w+\s+\d/iu;

function isEdgeJunk(block: IngestBlock): boolean {
    if (
        block.kind === "heading" ||
        block.kind === "figure" ||
        block.kind === "code" ||
        block.kind === "math"
    ) {
        return false;
    }
    if (block.text.length < 200 && JUNK_TEXT.test(block.text)) return true;
    if (block.text.length < 120 && META_LINE.test(block.text)) return true;
    return block.text.length < 160 && linkShare(block) > 0.6;
}

const CAPTION_START =
    /^(?:figure|fig\.|table|chart|diagram|image)\s*\d+[a-z]?\s*[:.]/i;
const LONE_MARKER =
    /^(?:\[\d+(?:\s*[,–-]\s*\d+)*\]|\(\d{1,3}\)|\d{1,3}|[*†‡§¶]{1,3})$/;
const JOINABLE = new Set<IngestBlock["kind"]>([
    "paragraph",
    "list-item",
    "quote",
]);

function appendMarker(previous: IngestBlock, marker: IngestBlock): IngestBlock {
    const offset = previous.text.length + 1;
    return {
        ...previous,
        text: `${previous.text} ${marker.text}`,
        marks: [
            ...(previous.marks ?? []),
            ...(marker.marks ?? []).map((m) => ({
                ...m,
                start: m.start + offset,
                end: m.end + offset,
            })),
        ],
    };
}

export function postProcessBlocks(
    blocks: IngestBlock[],
    trimEdges = true
): IngestBlock[] {
    const out: IngestBlock[] = [];
    let referencesLevel: number | null = null;
    for (const block of blocks) {
        const previous = out[out.length - 1];
        if (
            block.kind === "paragraph" &&
            previous &&
            JOINABLE.has(previous.kind) &&
            LONE_MARKER.test(block.text.trim())
        ) {
            out[out.length - 1] = appendMarker(previous, block);
            continue;
        }
        if (
            block.kind === "paragraph" &&
            previous?.kind === "figure" &&
            previous.text === "" &&
            CAPTION_START.test(block.text) &&
            block.text.length < 600
        ) {
            out[out.length - 1] = {
                ...previous,
                text: block.text,
                marks: block.marks ?? [],
            };
            continue;
        }
        if (block.kind === "heading") {
            const level = block.level ?? 2;
            if (REFERENCES_HEADING.test(block.text.trim())) {
                referencesLevel = level;
            } else if (referencesLevel !== null && level <= referencesLevel) {
                referencesLevel = null;
            }
            out.push(block);
            continue;
        }
        if (
            referencesLevel !== null &&
            (block.kind === "paragraph" || block.kind === "list-item")
        ) {
            out.push({
                kind: "reference",
                text: block.text,
                ...(block.marks && { marks: block.marks }),
            });
        } else {
            out.push(block);
        }
    }
    if (!trimEdges) return out;
    while (out.length > 0 && out[0] && isEdgeJunk(out[0])) out.shift();
    while (out.length > 0) {
        const last = out[out.length - 1];
        if (!last || !isEdgeJunk(last)) break;
        out.pop();
    }
    return out;
}

export function htmlToBlocks(
    root: Element,
    options: BlockOptions
): IngestBlock[] {
    const out: IngestBlock[] = [];
    walkChildren(root, { options, quote: false }, out);
    return options.postProcess === false
        ? out
        : postProcessBlocks(out, options.trimEdges ?? true);
}

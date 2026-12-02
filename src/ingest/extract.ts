import { Readability } from "@mozilla/readability";
import { htmlToBlocks, imageSource, isTinyImage } from "./blocks";
import { cleanDocument, linkDensity, proseScore, textLength } from "./clean";
import { mathFallbackText, normalizeMath } from "./math";
import { resolveStreamedContent } from "./streaming";
import type { IngestBlock } from "./types";
import { extractXPost } from "./x";

export interface ReadabilityResult {
    title?: string | null;
    byline?: string | null;
    siteName?: string | null;
    content: Element | null;
}

export type ReadabilityRunner = (doc: Document) => ReadabilityResult | null;

export interface ExtractOptions {
    url: string;
    parse?: (html: string) => Document;
    readability?: ReadabilityRunner;
}

export interface ExtractResult {
    title: string;
    canonicalUrl?: string;
    importWarning?: string;
    byline?: string;
    siteName?: string;
    blocks: IngestBlock[];
    method: "arxiv" | "x" | "readability" | "candidate";
}

const CANDIDATE_SELECTORS = [
    "article",
    "main",
    "[role='main']",
    "[itemprop='articleBody']",
    ".post-content",
    ".entry-content",
    ".article-body",
    ".article-content",
    ".post-body",
    ".story-body",
    "#content",
    ".content",
];

export const defaultReadability: ReadabilityRunner = (doc) => {
    const result = new Readability<Node>(doc, {
        charThreshold: 400,
        keepClasses: true,
        serializer: (n) => n,
    }).parse();
    if (!result) return null;
    const content = result.content;
    return {
        title: result.title,
        byline: result.byline,
        siteName: result.siteName,
        content:
            content && content.nodeType === 1 ? (content as Element) : null,
    };
};

function defaultParse(html: string): Document {
    if (typeof DOMParser === "undefined") {
        throw new Error("No DOMParser available.");
    }
    return new DOMParser().parseFromString(html, "text/html");
}

function meta(doc: Document, selector: string): string | undefined {
    const value = doc.querySelector(selector)?.getAttribute("content")?.trim();
    return value || undefined;
}

function effectiveBase(doc: Document, url: string): string {
    const baseHref = doc.querySelector("base[href]")?.getAttribute("href");
    if (baseHref) {
        try {
            const resolved = new URL(baseHref, url);
            if (
                resolved.protocol === "http:" ||
                resolved.protocol === "https:"
            ) {
                return resolved.toString();
            }
        } catch {
            return url;
        }
    }
    const canonical = doc
        .querySelector("link[rel='canonical'][href]")
        ?.getAttribute("href");
    if (canonical) {
        try {
            const resolved = new URL(canonical, url);
            if (
                resolved.protocol === "http:" ||
                resolved.protocol === "https:"
            ) {
                return resolved.toString();
            }
        } catch {
            return url;
        }
    }
    return url;
}

function densestContainer(root: Element): Element | null {
    const scores = new Map<Element, number>();
    for (const p of Array.from(root.querySelectorAll("p, pre, li, td, div"))) {
        if (p.localName === "div" && p.querySelector("p, div, li")) continue;
        let linkText = 0;
        for (const a of Array.from(p.querySelectorAll("a"))) {
            linkText += textLength(a);
        }
        const value = Math.max(0, textLength(p) - linkText * 2);
        if (value < 25) continue;
        const parent = p.parentElement;
        if (parent) scores.set(parent, (scores.get(parent) ?? 0) + value);
        const grand = parent?.parentElement;
        if (grand) scores.set(grand, (scores.get(grand) ?? 0) + value / 2);
    }
    let best: Element | null = null;
    let bestScore = 0;
    for (const [el, score] of scores) {
        if (score > bestScore) {
            best = el;
            bestScore = score;
        }
    }
    return best;
}

function bestCandidate(doc: Document): { el: Element; score: number } | null {
    const seen = new Set<Element>();
    const candidates: Element[] = [];
    for (const selector of CANDIDATE_SELECTORS) {
        for (const el of Array.from(doc.querySelectorAll(selector))) {
            if (!seen.has(el)) {
                seen.add(el);
                candidates.push(el);
            }
        }
    }
    const dense = densestContainer(doc.body);
    if (dense && !seen.has(dense)) candidates.push(dense);
    let best: { el: Element; score: number } | null = null;
    for (const el of candidates) {
        const score = proseScore(el);
        if (!best || score > best.score) best = { el, score };
    }
    for (const el of candidates) {
        if (!best || !el.matches("article, [itemprop='articleBody']")) continue;
        const score = proseScore(el);
        if (
            el.contains(best.el) ||
            (best.el.contains(el) && score >= best.score * 0.95)
        ) {
            best = { el, score };
        }
    }
    return best;
}

const normalize = (s: string): string =>
    s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();

function missingCount(expected: string[], actual: string[]): number {
    const remaining = new Map<string, number>();
    for (const value of actual) {
        remaining.set(value, (remaining.get(value) ?? 0) + 1);
    }
    let missing = 0;
    for (const value of expected) {
        const count = remaining.get(value) ?? 0;
        if (count > 0) remaining.set(value, count - 1);
        else missing++;
    }
    return missing;
}

function missingStructure(
    root: Element,
    blocks: IngestBlock[],
    baseUrl: string,
    title: string
): number {
    const headings = Array.from(root.querySelectorAll("h1, h2, h3, h4, h5, h6"))
        .map((el) => {
            const clone = el.cloneNode(true) as Element;
            for (const math of Array.from(clone.querySelectorAll("math"))) {
                math.replaceWith(mathFallbackText(math));
            }
            return normalize(clone.textContent ?? "");
        })
        .filter((text) => text !== "" && text !== normalize(title));
    const images = Array.from(root.querySelectorAll("img"))
        .filter((img) => !isTinyImage(img))
        .flatMap((img) => {
            const src = imageSource(img, baseUrl);
            return src ? [src] : [];
        });
    return (
        missingCount(
            headings,
            blocks
                .filter((b) => b.kind === "heading")
                .map((b) => normalize(b.text))
        ) +
        missingCount(
            images,
            blocks.flatMap((b) => (b.figure?.src ? [b.figure.src] : []))
        )
    );
}

function cleanTitle(raw: string, siteName: string | undefined): string {
    let title = raw.replace(/\s+/g, " ").trim();
    if (siteName) {
        for (const sep of [" | ", " – ", " — ", " - ", " · ", " :: "]) {
            const parts = title.split(sep);
            if (parts.length > 1) {
                const kept = parts.filter(
                    (p) => normalize(p) !== normalize(siteName)
                );
                if (kept.length < parts.length && kept.length > 0) {
                    title = kept.join(sep);
                }
            }
        }
    }
    return title;
}

function arxivMetadata(doc: Document): { title?: string; byline?: string } {
    const title = doc
        .querySelector(".ltx_title_document")
        ?.textContent?.replace(/\s+/g, " ")
        .trim();
    const names = Array.from(
        doc.querySelectorAll(".ltx_authors .ltx_personname")
    ).flatMap((el) => {
        const clone = el.cloneNode(true) as Element;
        for (const x of Array.from(
            clone.querySelectorAll("sup, .ltx_note, .ltx_role_footnote")
        )) {
            x.remove();
        }
        for (const br of Array.from(clone.querySelectorAll("br"))) {
            br.replaceWith(doc.createTextNode("\n"));
        }
        const firstLine = (clone.textContent ?? "").split("\n")[0] ?? "";
        return firstLine
            .replace(/footnotemark:?\s*\d*/gi, "  ")
            .split(/\s{2,}|,\s*|\s+and\s+/)
            .map((n) => n.replace(/[\d*†‡§¶]+$/u, "").trim())
            .filter((n) => n.length > 1 && n.length < 80);
    });
    return {
        ...(title && { title }),
        ...(names.length > 0 && { byline: names.join(", ") }),
    };
}

function finish(result: ExtractResult): ExtractResult {
    const first = result.blocks[0];
    if (
        first?.kind === "heading" &&
        normalize(first.text) === normalize(result.title)
    ) {
        return { ...result, blocks: result.blocks.slice(1) };
    }
    return result;
}

export function extractArticle(
    html: string,
    options: ExtractOptions
): ExtractResult {
    const parse = options.parse ?? defaultParse;
    const doc = parse(html);
    resolveStreamedContent(doc);
    const baseUrl = effectiveBase(doc, options.url);
    for (const el of Array.from(doc.querySelectorAll("base"))) el.remove();
    const base = doc.createElementNS("http://www.w3.org/1999/xhtml", "base");
    base.setAttribute("href", baseUrl);
    doc.head.prepend(base);
    normalizeMath(doc);

    const siteName = meta(doc, "meta[property='og:site_name']");
    const metaTitle =
        meta(doc, "meta[property='og:title']") ??
        meta(doc, "meta[name='twitter:title']") ??
        ((doc.querySelector("title")?.textContent ?? "").trim() || undefined);
    const metaAuthor = meta(doc, "meta[name='author']");

    const ltx = doc.querySelector("article.ltx_document");
    if (ltx) {
        const info = arxivMetadata(doc);
        for (const el of Array.from(
            ltx.querySelectorAll(
                ".ltx_authors, .ltx_title_document, .ltx_pagination"
            )
        )) {
            el.remove();
        }
        cleanDocument(ltx);
        const blocks = htmlToBlocks(ltx, { baseUrl });
        return finish({
            title: info.title ?? metaTitle ?? "Untitled",
            canonicalUrl: baseUrl,
            ...((info.byline ?? metaAuthor) && {
                byline: info.byline ?? metaAuthor,
            }),
            siteName: "arXiv",
            blocks,
            method: "arxiv",
        });
    }

    const xPost = extractXPost(doc, options.url, baseUrl);
    if (xPost) {
        return finish({
            title: xPost.title,
            byline: xPost.byline,
            siteName: "X",
            blocks: xPost.blocks,
            method: "x",
        });
    }

    const readabilityDoc = doc.cloneNode(true) as Document;
    cleanDocument(readabilityDoc.body);
    const runner = options.readability ?? defaultReadability;
    let readability: ReadabilityResult | null;
    try {
        readability = runner(readabilityDoc);
    } catch {
        readability = null;
    }

    const candidateDoc = doc.cloneNode(true) as Document;
    cleanDocument(candidateDoc.body);
    const candidate = bestCandidate(candidateDoc);

    const readable = readability?.content ?? null;
    const readableScore = readable ? proseScore(readable) : 0;
    const readableBlocks = readable ? htmlToBlocks(readable, { baseUrl }) : [];
    const candidateRoot = candidate?.el ?? candidateDoc.body;
    const candidateBlocks = htmlToBlocks(candidateRoot, { baseUrl });
    const singleArticleRoot =
        candidateRoot.querySelectorAll("article").length > 1
            ? null
            : candidateRoot;
    const h1 = candidateBlocks.find(
        (b) => b.kind === "heading" && b.level === 1
    )?.text;
    const rawTitle = h1 ?? metaTitle ?? readability?.title ?? "Untitled";
    const useReadability =
        readable !== null &&
        linkDensity(readable) < 0.5 &&
        readableScore >= 0.6 * (candidate?.score ?? 0) &&
        readableScore > 0 &&
        (!singleArticleRoot ||
            missingStructure(
                singleArticleRoot,
                readableBlocks,
                baseUrl,
                rawTitle
            ) === 0);
    const blocks = useReadability ? readableBlocks : candidateBlocks;

    const byline = readability?.byline?.trim() || metaAuthor;
    const site = readability?.siteName?.trim() || siteName;
    const result = finish({
        title: cleanTitle(rawTitle, site),
        canonicalUrl: baseUrl,
        ...(byline && { byline }),
        ...(site && { siteName: site }),
        blocks,
        method: useReadability ? "readability" : "candidate",
    });
    if (
        singleArticleRoot &&
        missingStructure(singleArticleRoot, result.blocks, baseUrl, rawTitle) >
            0
    ) {
        return {
            ...result,
            importWarning:
                "Some headings or images may be missing or formatted differently.",
        };
    }
    return result;
}

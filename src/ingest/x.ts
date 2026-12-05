import { htmlToBlocks, resolveUrl } from "./blocks";
import { cleanDocument } from "./clean";
import type { IngestBlock, IngestInlineMark } from "./types";

export interface XPost {
    title: string;
    byline: string;
    blocks: IngestBlock[];
}

const X_HOSTS = new Set([
    "x.com",
    "twitter.com",
    "mobile.twitter.com",
    "mobile.x.com",
]);

export function parseXStatusUrl(
    url: string
): { handle: string; id: string } | null {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    if (!X_HOSTS.has(parsed.hostname.replace(/^www\./, ""))) return null;
    const match = /^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d+)/.exec(
        parsed.pathname
    );
    return match?.[1] && match[2] ? { handle: match[1], id: match[2] } : null;
}

const squash = (s: string): string => s.replace(/\s+/g, " ").trim();

function authorName(doc: Document): string | undefined {
    const title =
        doc
            .querySelector("meta[property='og:title']")
            ?.getAttribute("content") ??
        doc.querySelector("title")?.textContent ??
        "";
    return /^(.+?) on (?:X|Twitter)\b/
        .exec(squash(title))?.[1]
        ?.replace(/\s*\(@\w+\)$/, "");
}

function authorOf(post: Element): string | undefined {
    for (const a of Array.from(post.querySelectorAll("a[href^='/']"))) {
        const handle = /^\/([A-Za-z0-9_]{1,15})$/.exec(
            a.getAttribute("href") ?? ""
        )?.[1];
        if (handle) return handle.toLowerCase();
    }
    return undefined;
}

function postBlocks(text: Element, baseUrl: string): IngestBlock[] {
    const blocks: IngestBlock[] = [];
    let currentText = "";
    let currentMarks: IngestInlineMark[] = [];

    const appendText = (raw: string, href?: string): void => {
        let normalized = raw.replace(/\s+/g, " ");
        if (currentText === "" || currentText.endsWith(" ")) {
            normalized = normalized.replace(/^ +/, "");
        }
        if (!normalized) return;
        const start = currentText.length;
        currentText += normalized;
        if (href) {
            const end = currentText.trimEnd().length;
            if (end > start) {
                currentMarks.push({ kind: "link", start, end, href });
            }
        }
    };

    const flush = (): void => {
        const trimmed = currentText.trim();
        if (trimmed) {
            const marks = currentMarks
                .map((m) => ({
                    ...m,
                    end: Math.min(m.end, trimmed.length),
                }))
                .filter((m) => m.end > m.start);
            blocks.push({ kind: "paragraph", text: trimmed, marks });
        }
        currentText = "";
        currentMarks = [];
    };

    const walk = (node: Node): void => {
        if (node.nodeType === 3) {
            const lines = (node.textContent ?? "").split("\n");
            lines.forEach((line, i) => {
                if (i > 0) flush();
                if (line) appendText(line);
            });
            return;
        }
        if (node.nodeType !== 1) return;
        const el = node as Element;
        if (el.localName === "a") {
            const href = resolveUrl(el.getAttribute("href"), baseUrl);
            appendText(el.textContent ?? "", href);
        } else if (el.localName === "img") {
            const alt = el.getAttribute("alt");
            if (alt) appendText(alt);
        } else {
            Array.from(el.childNodes).forEach(walk);
        }
    };

    Array.from(text.childNodes).forEach(walk);
    flush();
    return blocks;
}

function titleFrom(blocks: IngestBlock[], fallback: string): string {
    const first = blocks.find((b) => b.kind === "paragraph")?.text ?? "";
    if (!first) return fallback;
    if (first.length <= 80) return first;
    const cut = first.slice(0, 80);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).trimEnd()}…`;
}

export function extractXPost(
    doc: Document,
    url: string,
    baseUrl: string
): XPost | null {
    const status = parseXStatusUrl(url);
    if (!status) return null;
    const handle = status.handle.toLowerCase();
    const name = authorName(doc);
    const byline = name ? `${name} (@${status.handle})` : `@${status.handle}`;

    const articleBody = doc.querySelector("[data-article-part='body']");
    if (articleBody) {
        const body = articleBody.cloneNode(true) as Element;
        cleanDocument(body);
        const title = squash(
            doc.querySelector("[data-article-part='title']")?.textContent ?? ""
        );
        return {
            title: title || `${name ?? `@${status.handle}`} on X`,
            byline,
            blocks: htmlToBlocks(body, { baseUrl }),
        };
    }

    const posts = Array.from(doc.querySelectorAll("article")).filter(
        (a) => !a.parentElement?.closest("article")
    );
    const start = posts.findIndex(
        (a) => authorOf(a) === handle && a.querySelector("[lang]")
    );
    const blocks: IngestBlock[] = [];
    if (start >= 0) {
        for (const post of posts.slice(start)) {
            if (authorOf(post) !== handle) break;
            const text = post.querySelector("div[lang], span[lang]");
            if (!text) break;
            blocks.push(...postBlocks(text, baseUrl));
        }
    }
    return {
        title: titleFrom(blocks, `${name ?? `@${status.handle}`} on X`),
        byline,
        blocks,
    };
}

import { requestUrl } from "obsidian";
import { arxivUrls, isArxivHtmlRendering, parseArxivId } from "./arxiv";
import { decodeHtml, isPdf } from "./decode";
import {
    extractArticle,
    type ExtractOptions,
    type ExtractResult,
} from "./extract";
import type { ImportedArticle, IngestFetchResult } from "./types";

export interface UrlIngestDeps {
    fetch?: (url: string) => Promise<IngestFetchResult>;
    parse?: ExtractOptions["parse"];
    extract?: (html: string, options: ExtractOptions) => ExtractResult;
    onStatus?: (message: string) => void;
}

export class IngestError extends Error {
    override name = "IngestError";
}

const NO_ARTICLE = "Could not find readable article text on that page.";

function headerValue(headers: Record<string, string>, name: string): string {
    const needle = name.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() === needle) return value;
    }
    return "";
}

export async function fetchWithObsidian(
    url: string
): Promise<IngestFetchResult> {
    const response = await requestUrl({
        url,
        method: "GET",
        headers: {
            Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
        throw: false,
    });
    return {
        status: response.status,
        finalUrl: url,
        contentType: headerValue(response.headers, "content-type"),
        body: new Uint8Array(response.arrayBuffer),
    };
}

async function fetchOk(
    fetchFn: (url: string) => Promise<IngestFetchResult>,
    url: string
): Promise<IngestFetchResult> {
    const result = await fetchFn(url);
    if (result.status >= 400) {
        throw new IngestError(
            `${new URL(url).hostname} returned HTTP ${result.status}.`
        );
    }
    return result;
}

function ensureContent(
    article: ImportedArticle,
    minWords = 20,
    message = NO_ARTICLE
): ImportedArticle {
    const words = article.blocks.reduce(
        (n, b) => n + b.text.split(/\s+/).filter(Boolean).length,
        0
    );
    if (words < minWords) throw new IngestError(message);
    return article;
}

export async function ingestUrl(
    rawUrl: string,
    deps: UrlIngestDeps = {}
): Promise<ImportedArticle> {
    const fetchFn = deps.fetch ?? fetchWithObsidian;
    const extractFn = deps.extract ?? extractArticle;
    const url = rawUrl.trim();
    const paper = parseArxivId(url);
    if (paper) {
        const urls = arxivUrls(paper);
        deps.onStatus?.("Looking for the arXiv HTML version…");
        const html = await fetchFn(urls.html).catch(() => null);
        if (html && html.status < 400) {
            const text = decodeHtml(html.body, html.contentType);
            if (isArxivHtmlRendering(text)) {
                const article = extractFn(text, {
                    url: html.finalUrl || urls.html,
                    ...(deps.parse && { parse: deps.parse }),
                });
                return ensureContent({
                    title: article.title,
                    url: urls.abs,
                    ...(article.importWarning && {
                        importWarning: article.importWarning,
                    }),
                    ...(article.byline && { byline: article.byline }),
                    siteName: "arXiv",
                    blocks: article.blocks,
                    method: "arxiv",
                });
            }
        }
        throw new IngestError(
            "arXiv has no HTML version for this paper, and PDF import is not supported yet."
        );
    }

    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        throw new IngestError("That does not look like a web address.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new IngestError("Only http and https links can be imported.");
    }

    deps.onStatus?.("Downloading…");
    const page = await fetchOk(fetchFn, url);
    if (isPdf(page.body, page.contentType)) {
        throw new IngestError(
            "That link is a PDF, and PDF import is not supported yet."
        );
    }

    deps.onStatus?.("Extracting article…");
    const article = extractFn(decodeHtml(page.body, page.contentType), {
        url: page.finalUrl || url,
        ...(deps.parse && { parse: deps.parse }),
    });
    const [minWords, message] =
        article.method === "x"
            ? [
                  1,
                  "Could not read that post. It may be deleted, protected, or require signing in.",
              ]
            : [20, NO_ARTICLE];

    return ensureContent(
        {
            title: article.title,
            url: page.finalUrl || url,
            ...(article.importWarning && {
                importWarning: article.importWarning,
            }),
            ...(article.byline && { byline: article.byline }),
            ...(article.siteName && { siteName: article.siteName }),
            blocks: article.blocks,
            method: article.method,
        },
        minWords,
        message
    );
}

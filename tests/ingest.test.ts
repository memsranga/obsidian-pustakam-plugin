import { describe, expect, it } from "vitest";
import {
    arxivUrls,
    isArxivHtmlRendering,
    parseArxivId,
} from "src/ingest/arxiv";
import { firstSrcsetUrl, resolveUrl } from "src/ingest/blocks";
import { decodeHtml, isPdf } from "src/ingest/decode";
import {
    appendBodyToMarkdown,
    appendLinkToMarkdown,
    articleToMarkdown,
    extractUrlFromFrontmatter,
    manualNoteToMarkdown,
    normalizeSourceUrl,
    safeNoteTitle,
    serializeInline,
} from "src/ingest/toMarkdown";
import type { ImportedArticle } from "src/ingest/types";
import { IngestError, ingestUrl } from "src/ingest/url";
import { parseMarkdownDocument } from "src/reader/markdown";

describe("arxiv and decoding helpers", () => {
    it("parses new, versioned, old, and bare arxiv identifiers", () => {
        expect(parseArxivId("https://arxiv.org/abs/1706.03762")).toEqual({
            id: "1706.03762",
        });
        expect(parseArxivId("https://arxiv.org/pdf/2401.00001v2.pdf")).toEqual({
            id: "2401.00001",
            version: "v2",
        });
        expect(parseArxivId("arXiv:hep-th/9901001")).toEqual({
            id: "hep-th/9901001",
        });
        expect(parseArxivId("https://example.com/1706.03762")).toBeNull();
        expect(arxivUrls({ id: "1706.03762", version: "v1" })).toEqual({
            abs: "https://arxiv.org/abs/1706.03762v1",
            html: "https://arxiv.org/html/1706.03762v1",
            pdf: "https://arxiv.org/pdf/1706.03762v1",
        });
        expect(
            isArxivHtmlRendering("<article class='ltx_document'></article>")
        ).toBe(true);
        expect(isArxivHtmlRendering("No HTML for this paper")).toBe(false);
    });

    it("detects PDF bytes and decodes UTF-8 HTML", () => {
        const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
        expect(isPdf(pdfBytes, "application/octet-stream")).toBe(true);
        expect(
            isPdf(new Uint8Array([60, 104, 116, 109, 108]), "application/pdf")
        ).toBe(true);
        expect(
            isPdf(new Uint8Array([60, 104, 116, 109, 108]), "text/html")
        ).toBe(false);

        const bytes = new TextEncoder().encode("<p>Café</p>");
        expect(decodeHtml(bytes, "text/html; charset=utf-8")).toBe(
            "<p>Café</p>"
        );
    });
});

describe("markdown serialization and note titles", () => {
    it("sanitizes wikilink-breaking characters, trailing dots, and caps long titles", () => {
        expect(safeNoteTitle("A: B / C? *D* #1 [v2]^3...")).toBe(
            "A B C D 1 v2 3"
        );
        expect(safeNoteTitle("Be brief. Be brilliant. Be gone.")).toBe(
            "Be brief. Be brilliant. Be gone"
        );
        expect(safeNoteTitle("   \n  ")).toBe("Untitled");
        const longTitle =
            "A Very Long Research Paper Title About Reading Comprehension And Attention Mechanisms Across Many Different Languages And Domains";
        const safe = safeNoteTitle(longTitle);
        expect(safe.length).toBeLessThanOrEqual(100);
        expect(safe.endsWith(" ")).toBe(false);
        expect(safe.endsWith(".")).toBe(false);
    });

    it("normalizes source URLs including arXiv variants for duplicate matching", () => {
        expect(normalizeSourceUrl("https://example.com/post/#top")).toBe(
            "https://example.com/post"
        );
        expect(normalizeSourceUrl("https://example.com/post")).toBe(
            "https://example.com/post"
        );
        expect(normalizeSourceUrl("https://arxiv.org/pdf/2401.00001.pdf")).toBe(
            "https://arxiv.org/abs/2401.00001"
        );
        expect(normalizeSourceUrl("https://arxiv.org/html/2401.00001")).toBe(
            "https://arxiv.org/abs/2401.00001"
        );
        expect(normalizeSourceUrl("arXiv:2401.00001")).toBe(
            "https://arxiv.org/abs/2401.00001"
        );
    });

    it("blocks unsafe link protocols and parses CDN srcset URLs with commas", () => {
        expect(
            resolveUrl("java\tscript:alert(1)", "https://example.com")
        ).toBeUndefined();
        expect(
            resolveUrl("obsidian://open?vault=x", "https://example.com")
        ).toBeUndefined();
        expect(
            resolveUrl("file:///etc/passwd", "https://example.com")
        ).toBeUndefined();
        expect(
            resolveUrl("data:image/svg+xml,<svg/>", "https://example.com")
        ).toBeUndefined();
        expect(resolveUrl("/docs/guide", "https://example.com/blog/")).toBe(
            "https://example.com/docs/guide"
        );
        expect(resolveUrl("mailto:a@example.com", "https://example.com")).toBe(
            "mailto:a@example.com"
        );

        expect(
            firstSrcsetUrl(
                "https://substackcdn.com/image/fetch/w_424,c_limit,f_auto/pic.png 424w, https://substackcdn.com/image/fetch/w_848,c_limit,f_auto/pic.png 848w"
            )
        ).toBe(
            "https://substackcdn.com/image/fetch/w_424,c_limit,f_auto/pic.png"
        );
        expect(firstSrcsetUrl("img1.png, img2.png")).toBe("img1.png");
    });

    it("serializes nested inline marks into valid CommonMark", () => {
        const text = "See bold link and code.";
        const md = serializeInline(text, [
            {
                kind: "link",
                start: 4,
                end: 13,
                href: "https://example.com/a(1)",
            },
            { kind: "strong", start: 4, end: 8 },
            { kind: "code", start: 18, end: 22 },
        ]);
        expect(md).toBe(
            "See [**bold** link](https://example.com/a%281%29) and `code`."
        );

        expect(
            serializeInline("Hello world", [
                { kind: "strong", start: 0, end: 11 },
                { kind: "em", start: 6, end: 11 },
            ])
        ).toBe("**Hello _world_**");

        expect(
            serializeInline("See this link here", [
                { kind: "strong", start: 0, end: 18 },
                {
                    kind: "link",
                    start: 4,
                    end: 13,
                    href: "https://example.com",
                },
            ])
        ).toBe("**See [this link](https://example.com) here**");
    });

    it("round-trips imported figures with parentheses in URLs and brackets in alt text", () => {
        const article: ImportedArticle = {
            title: "Figures",
            url: "https://example.com/figs",
            method: "readability",
            blocks: [
                {
                    kind: "figure",
                    text: "",
                    figure: {
                        src: "https://example.com/a(1).png",
                        alt: "Fig [1]",
                    },
                },
            ],
        };
        const md = articleToMarkdown(article, new Date("2026-12-02T10:00:00Z"));
        const parsed = parseMarkdownDocument(md, "Figures");
        expect(parsed.blocks).toHaveLength(1);
        expect(parsed.blocks[0]?.kind).toBe("figure");
        expect(parsed.blocks[0]?.figure).toEqual({
            src: "https://example.com/a%281%29.png",
            alt: "Fig [1]",
        });
    });

    it("serializes full articles with YAML frontmatter, images, tables, lists, and code", () => {
        const article: ImportedArticle = {
            title: "Focus: A Guide",
            url: "https://example.com/focus",
            byline: "Jane Doe",
            siteName: "Example",
            method: "readability",
            blocks: [
                { kind: "heading", level: 2, text: "Why focus" },
                { kind: "paragraph", text: "Reading slowly helps." },
                {
                    kind: "figure",
                    text: "Figure 1: Attention curve",
                    figure: {
                        src: "https://example.com/chart.png",
                        alt: "Chart",
                    },
                },
                {
                    kind: "list-item",
                    text: "First point",
                    list: { ordered: false, depth: 0, index: 0 },
                },
                {
                    kind: "list-item",
                    text: "Nested point",
                    list: { ordered: false, depth: 1, index: 0 },
                },
                {
                    kind: "code",
                    text: "const s = ```nested```;",
                    code: { language: "ts" },
                },
                {
                    kind: "table",
                    text: "",
                    table: {
                        rows: [
                            ["Col A", "Col | B"],
                            ["1", "2"],
                        ],
                    },
                },
            ],
        };

        const md = articleToMarkdown(
            article,
            new Date("2026-12-02T10:00:00.000Z")
        );
        expect(md).toContain("tether: true");
        expect(md).toContain("pustakam-locked: true");
        expect(md).toContain("pustakam-icon: lucide:scan-text");
        expect(md).toContain("source: https://example.com/focus");
        expect(md).toContain("author: Jane Doe");
        expect(md).toContain("site: Example");
        expect(md).toContain("# Focus: A Guide");
        expect(md).toContain("## Why focus");
        expect(md).toContain("![Chart](https://example.com/chart.png)");
        expect(md).toContain("*Figure 1: Attention curve*");
        expect(md).toContain("- First point\n  - Nested point");
        expect(md).toContain("````ts\nconst s = ```nested```;\n````");
        expect(md).toContain("| Col A | Col \\| B |\n| --- | --- |\n| 1 | 2 |");
    });

    it("appends article body and subpage links while preserving frontmatter", () => {
        const entry =
            '---\nbase: "[[Bookmarks.base]]"\nurl: https://example.com/a\n---\n\nMy notes.';
        expect(appendBodyToMarkdown(entry, "## Heading\n\nBody text.")).toBe(
            '---\nbase: "[[Bookmarks.base]]"\nurl: https://example.com/a\n---\n\nMy notes.\n\n## Heading\n\nBody text.\n'
        );

        const emptyEntry = '---\nbase: "[[Bookmarks.base]]"\n---\n';
        const withFirstLink = appendLinkToMarkdown(
            emptyEntry,
            "[[First Article]]"
        );
        expect(withFirstLink).toBe(
            '---\nbase: "[[Bookmarks.base]]"\n---\n\n[[First Article]]\n'
        );
        expect(appendLinkToMarkdown(withFirstLink, "[[Second Article]]")).toBe(
            '---\nbase: "[[Bookmarks.base]]"\n---\n\n[[First Article]]\n[[Second Article]]\n'
        );

        expect(
            extractUrlFromFrontmatter({
                Link: "https://example.com/from-link",
                source: "https://example.com/from-source",
            })
        ).toBe("https://example.com/from-link");
        expect(
            extractUrlFromFrontmatter({
                URL: "https://arxiv.org/abs/1706.03762",
                link: "https://example.com/other",
            })
        ).toBe("https://arxiv.org/abs/1706.03762");
        expect(extractUrlFromFrontmatter({ title: "No url" })).toBeNull();
    });

    it("serializes manual notes with Tether frontmatter, derived titles, and frontmatter stripping", () => {
        const fromHeading = manualNoteToMarkdown(
            {
                content: "# Notes: Part 1\n\nPlain paragraph.",
            },
            new Date("2026-12-02T10:00:00.000Z")
        );
        expect(fromHeading.fileTitle).toBe("Notes Part 1");
        expect(fromHeading.markdown).toContain("tether: true");
        expect(fromHeading.markdown).toContain("pustakam-locked: true");
        expect(fromHeading.markdown).toContain(
            "pustakam-icon: lucide:scan-text"
        );
        expect(fromHeading.markdown).toContain(
            "# Notes: Part 1\n\nPlain paragraph.\n"
        );

        const withPastedFm = manualNoteToMarkdown(
            {
                content:
                    "---\ntitle: Pasted Title\ntags: [draft]\n---\n\nBody text.",
            },
            new Date("2026-12-02T10:00:00.000Z")
        );
        expect(withPastedFm.fileTitle).toBe("Pasted Title");
        expect(withPastedFm.markdown.match(/^---$/gm)).toHaveLength(2);
        expect(withPastedFm.markdown).toContain("Body text.\n");

        const withRules = manualNoteToMarkdown(
            {
                title: "Rules: Test",
                content: "---\nBetween rules\n---",
            },
            new Date("2026-12-02T10:00:00.000Z")
        );
        expect(withRules.fileTitle).toBe("Rules Test");
        expect(withRules.markdown).toContain("# Rules: Test");
        expect(withRules.markdown).toContain("---\nBetween rules\n---");
    });
});

describe("url ingestion", () => {
    it("rejects invalid URLs, PDFs, and arXiv papers without HTML", async () => {
        await expect(ingestUrl("not a url")).rejects.toThrow(IngestError);
        await expect(ingestUrl("ftp://example.com/a")).rejects.toThrow(
            IngestError
        );

        await expect(
            ingestUrl("https://example.com/paper.pdf", {
                fetch: async () => ({
                    status: 200,
                    finalUrl: "https://example.com/paper.pdf",
                    contentType: "application/pdf",
                    body: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
                }),
            })
        ).rejects.toThrow(/PDF import is not supported/);

        await expect(
            ingestUrl("https://arxiv.org/abs/1706.03762", {
                fetch: async () => ({
                    status: 404,
                    finalUrl: "https://arxiv.org/html/1706.03762",
                    contentType: "text/html",
                    body: new Uint8Array(),
                }),
            })
        ).rejects.toThrow(/no HTML version/);
    });

    it("extracts arXiv HTML and standard articles", async () => {
        const words = Array.from({ length: 25 }, (_, i) => `word${i}`).join(
            " "
        );
        const arxiv = await ingestUrl("https://arxiv.org/abs/2401.00001", {
            fetch: async (url) => ({
                status: 200,
                finalUrl: url,
                contentType: "text/html; charset=utf-8",
                body: new TextEncoder().encode(
                    "<article class='ltx_document'></article>"
                ),
            }),
            extract: () => ({
                title: "Paper Title",
                byline: "A. Researcher",
                siteName: "arXiv",
                blocks: [{ kind: "paragraph", text: words }],
                method: "arxiv",
            }),
        });
        expect(arxiv.title).toBe("Paper Title");
        expect(arxiv.url).toBe("https://arxiv.org/abs/2401.00001");
        expect(arxiv.method).toBe("arxiv");

        const xPost = await ingestUrl("https://x.com/alice/status/123456", {
            fetch: async (url) => ({
                status: 200,
                finalUrl: url,
                contentType: "text/html",
                body: new TextEncoder().encode("<html></html>"),
            }),
            extract: () => ({
                title: "Short post",
                byline: "Alice (@alice)",
                siteName: "X",
                blocks: [{ kind: "paragraph", text: "Short post" }],
                method: "x",
            }),
        });
        expect(xPost.method).toBe("x");
        expect(xPost.blocks).toHaveLength(1);
    });
});

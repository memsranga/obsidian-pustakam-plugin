// @vitest-environment happy-dom

import type { App, TFile } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { FRONTMATTER_KEYS } from "src/constants";
import {
    annotationSelection,
    annotationsFromMarkdown,
    createAnnotation,
    parseAnnotations,
    resolveAnnotation,
    writeAnnotation,
} from "src/reader/annotations";
import { blockSegments } from "src/reader/inline";
import { parseMarkdownDocument } from "src/reader/markdown";
import { stringify } from "yaml";

describe("reader annotations", () => {
    it("round-trips annotations without adding them to the article text", () => {
        const body = "A **useful** passage.";
        const doc = parseMarkdownDocument(body, "Article");
        const annotation = {
            ...createAnnotation(doc.text, { start: 2, end: 8 }),
            comment: "A comment with : YAML\nand another line.",
        };
        const markdown = `---\n${stringify({
            tether_annotations: { version: 1, items: [annotation] },
        })}---\n\n${body}`;

        expect(annotationsFromMarkdown(markdown)).toEqual([annotation]);
        expect(parseMarkdownDocument(markdown, "Article").text).toBe(doc.text);
        const block = doc.blocks[0]!;
        const segments = blockSegments(block, doc.sentences, [annotation]);
        expect(
            segments
                .filter((segment) => segment.start >= 2 && segment.end <= 8)
                .map((segment) => doc.text.slice(segment.start, segment.end))
                .join("")
        ).toBe("useful");
    });

    it("reanchors repeated quotes using their context after earlier text changes", () => {
        const text =
            "First target in the introduction. Second target in the conclusion.";
        const start = text.lastIndexOf("target");
        const annotation = createAnnotation(text, { start, end: start + 6 });
        const changed = `An inserted paragraph.\n\n${text}`;
        const resolved = resolveAnnotation(changed, annotation);
        expect(resolved).toEqual({
            start: changed.lastIndexOf("target"),
            end: changed.lastIndexOf("target") + 6,
        });
        expect(
            resolveAnnotation(
                changed.replace("Second target", "Second idea"),
                annotation
            )
        ).toBeNull();
    });

    it("keeps missing and ambiguous quotes unresolved instead of guessing", () => {
        const annotation = {
            ...createAnnotation("target", { start: 0, end: 6 }),
            start: 50,
            end: 56,
        };
        expect(resolveAnnotation("target and target", annotation)).toBeNull();
        expect(
            resolveAnnotation("The quote was deleted.", annotation)
        ).toBeNull();
    });

    it("merges writes into the latest frontmatter and deletes only the selected annotation", async () => {
        const first = createAnnotation("First", { start: 0, end: 5 });
        const second = createAnnotation("Second", { start: 0, end: 6 });
        const fm: Record<string, unknown> = {
            source: "https://example.com",
            "pustakam-locked": true,
            [FRONTMATTER_KEYS.annotations]: { version: 1, items: [first] },
        };
        const app = {
            fileManager: {
                processFrontMatter: vi.fn(
                    async (
                        _file: TFile,
                        update: (data: Record<string, unknown>) => void
                    ) => update(fm)
                ),
            },
        } as unknown as App;
        const file = {} as TFile;
        await writeAnnotation(app, file, second);
        await writeAnnotation(app, file, { ...first, comment: "Updated" });
        expect(parseAnnotations(fm[FRONTMATTER_KEYS.annotations])).toEqual([
            { ...first, comment: "Updated" },
            second,
        ]);
        await writeAnnotation(app, file, { id: first.id, delete: true });
        expect(parseAnnotations(fm[FRONTMATTER_KEYS.annotations])).toEqual([
            second,
        ]);
        await writeAnnotation(app, file, { id: second.id, delete: true });
        expect(fm[FRONTMATTER_KEYS.annotations]).toBeUndefined();
        expect(parseAnnotations(null)).toEqual([]);
        expect(fm["pustakam-locked"]).toBe(true);
        expect(fm.source).toBe("https://example.com");

        const unsupported = { version: 2, items: [second] };
        fm[FRONTMATTER_KEYS.annotations] = unsupported;
        await expect(writeAnnotation(app, file, first)).rejects.toThrow(
            "Unsupported"
        );
        expect(fm[FRONTMATTER_KEYS.annotations]).toBe(unsupported);
    });

    it("rejects malformed or duplicate annotation records without discarding them", () => {
        const annotation = createAnnotation("Quote", { start: 0, end: 5 });
        expect(() =>
            parseAnnotations({ version: 1, items: [annotation, annotation] })
        ).toThrow("Invalid");
        expect(() =>
            parseAnnotations({
                version: 1,
                items: [{ ...annotation, start: -1 }],
            })
        ).toThrow("Invalid");
        expect(() => parseAnnotations({ version: 1, items: [null] })).toThrow(
            "Invalid"
        );
    });

    it("maps backward and cross-block selections across formatted text to canonical offsets", () => {
        const article = document.createElement("article");
        const first = document.createElement("p");
        const second = document.createElement("p");
        const strong = document.createElement("strong");
        for (const [offset, text, parent] of [
            [0, "First ", first],
            [6, "passage.", strong],
            [16, "Second passage.", second],
        ] as const) {
            const span = document.createElement("span");
            span.dataset["o"] = String(offset);
            span.textContent = text;
            parent.appendChild(span);
        }
        first.appendChild(strong);
        article.append(first, second);
        document.body.appendChild(article);
        const leaves = article.querySelectorAll("[data-o]");
        const selection = document.getSelection()!;
        const range = document.createRange();
        range.setStart(leaves[0]!.firstChild!, 3);
        range.setEnd(leaves[2]!.firstChild!, 6);
        selection.removeAllRanges();
        selection.addRange(range);
        const text = "First passage.\n\nSecond passage.";
        expect(annotationSelection(article, text, selection)).toEqual({
            start: 3,
            end: 22,
        });
        selection.setBaseAndExtent(
            leaves[2]!.firstChild!,
            6,
            leaves[0]!.firstChild!,
            3
        );
        expect(annotationSelection(article, text, selection)).toEqual({
            start: 3,
            end: 22,
        });
        selection.removeAllRanges();
        article.remove();
    });
});

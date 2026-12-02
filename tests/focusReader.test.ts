import { describe, expect, it } from "vitest";
import {
    blockSegments,
    groupBySentence,
    splitWordTokens,
} from "src/reader/inline";
import {
    parseInlineMarkdown,
    parseMarkdownDocument,
} from "src/reader/markdown";
import { segmentSentences } from "src/reader/sentences";
import { indexFocusDocument } from "src/reader/types";

describe("focus reader markdown parsing", () => {
    it("strips frontmatter and deduplicates a leading title heading", () => {
        const md = [
            "---",
            "title: Deep Reading",
            "tags: [reading]",
            "---",
            "",
            "# Deep Reading",
            "",
            "First sentence. Second sentence.",
        ].join("\n");

        const doc = parseMarkdownDocument(md, "Deep Reading");
        expect(doc.title).toBe("Deep Reading");
        expect(doc.titleBlockId).toBe("b1");
        expect(doc.blocks).toHaveLength(2);
        expect(doc.blocks[0]?.kind).toBe("heading");
        expect(doc.blocks[1]?.kind).toBe("paragraph");
        expect(doc.sentences).toHaveLength(3);
        expect(
            doc.sentences.map((s) => doc.text.slice(s.start, s.end))
        ).toEqual(["Deep Reading", "First sentence.", "Second sentence."]);
    });

    it("parses Obsidian wikilinks, embeds, callouts, and skips pustakam-db fences", () => {
        const md = [
            "Read [[Atomic Habits|Habits]] and see [[Focus Notes]] plus [web](https://example.com).",
            "",
            "![[diagram.png|System sketch]]",
            "",
            "> [!tip] Quiet room",
            "> Keep `config.json` nearby.",
            "",
            "```pustakam-db",
            "Reading.base",
            "```",
            "",
            "```ts",
            "const x = 1;",
            "```",
        ].join("\n");

        const doc = parseMarkdownDocument(md, "Notes");
        expect(doc.titleBlockId).toBeNull();
        expect(doc.blocks.map((b) => b.kind)).toEqual([
            "paragraph",
            "figure",
            "quote",
            "code",
        ]);

        const firstMarks = doc.blocks[0]?.marks ?? [];
        expect(
            firstMarks.map((m) => ({
                kind: m.kind,
                href: m.href,
                text: doc.text.slice(m.start, m.end),
            }))
        ).toEqual([
            { kind: "wikilink", href: "Atomic Habits", text: "Habits" },
            { kind: "wikilink", href: "Focus Notes", text: "Focus Notes" },
            { kind: "link", href: "https://example.com/", text: "web" },
        ]);

        expect(doc.blocks[1]?.figure).toEqual({
            embedTarget: "diagram.png",
            alt: "System sketch",
        });

        const quoteBlock = doc.blocks[2];
        expect(quoteBlock).toBeDefined();
        expect(doc.text.slice(quoteBlock!.start, quoteBlock!.end)).toBe(
            "Quiet room Keep config.json nearby."
        );
        expect(doc.blocks[3]?.code?.language).toBe("ts");
        expect(doc.text.slice(doc.blocks[3]!.start, doc.blocks[3]!.end)).toBe(
            "const x = 1;"
        );
    });

    it("preserves intraword underscores and inline code delimiters", () => {
        const parsed = parseInlineMarkdown(
            "Use `snake_case.ts` with my_var_name and **bold _nested_** plus ==mark==."
        );
        expect(parsed.text).toBe(
            "Use snake_case.ts with my_var_name and bold nested plus mark."
        );
        expect(
            parsed.marks.map((m) => ({
                kind: m.kind,
                text: parsed.text.slice(m.start, m.end),
            }))
        ).toEqual([
            { kind: "code", text: "snake_case.ts" },
            { kind: "em", text: "nested" },
            { kind: "strong", text: "bold nested" },
            { kind: "highlight", text: "mark" },
        ]);
    });

    it("parses lists, checkboxes, and GFM tables", () => {
        const md = [
            "- [x] Done item",
            "  - Nested bullet",
            "- [ ] Pending item",
            "",
            "| Name | Role |",
            "| --- | --- |",
            "| **Ada** | Reader |",
        ].join("\n");

        const doc = parseMarkdownDocument(md, "Lists");
        expect(doc.blocks.map((b) => b.kind)).toEqual([
            "list-item",
            "list-item",
            "list-item",
            "table",
        ]);
        expect(doc.blocks[0]?.list).toEqual({
            ordered: false,
            depth: 0,
            index: 0,
        });
        expect(doc.blocks[1]?.list?.depth).toBe(1);
        expect(doc.blocks[3]?.table?.rows).toEqual([
            ["Name", "Role"],
            ["Ada", "Reader"],
        ]);
    });

    it("parses tab-indented nested lists, C# headings, LaTeX backslashes, and comments inside code", () => {
        const md = [
            "## Intro to C#",
            "",
            "- Parent",
            "\t- Child 1",
            "\t- Child 2",
            "",
            "Use `<!--` to start.",
            "",
            "Middle paragraph with $\\alpha_i + \\beta_j$ and path C:\\Users\\name.",
            "",
            "Use `-->` to end.",
            "",
            "```foo``` is inline code.",
            "",
            "Following paragraph.",
        ].join("\n");

        const doc = parseMarkdownDocument(md, "Edge Cases");
        expect(doc.text.slice(doc.blocks[0]!.start, doc.blocks[0]!.end)).toBe(
            "Intro to C#"
        );
        expect(doc.blocks[1]?.list?.depth).toBe(0);
        expect(doc.blocks[2]?.list?.depth).toBe(1);
        expect(doc.blocks[3]?.list?.depth).toBe(1);

        const texts = doc.blocks.map((b) => doc.text.slice(b.start, b.end));
        expect(texts).toContain("Use <!-- to start.");
        expect(texts).toContain(
            "Middle paragraph with $\\alpha_i + \\beta_j$ and path C:\\Users\\name."
        );
        expect(texts).toContain("Use --> to end.");
        expect(texts).toContain("foo is inline code.");
        expect(texts).toContain("Following paragraph.");
    });
});

describe("sentence segmentation and inline segmenting", () => {
    it("does not split abbreviations or dots inside inline code", () => {
        const text =
            "See Fig. 3 and e.g. Dr. Smith in v1.2. Next sentence starts here.[1] Third!";
        const ranges = segmentSentences(text);
        expect(ranges.map((r) => text.slice(r.start, r.end))).toEqual([
            "See Fig. 3 and e.g. Dr. Smith in v1.2.",
            "Next sentence starts here.[1]",
            "Third!",
        ]);
    });

    it("splits block segments cleanly across sentence and mark boundaries", () => {
        const doc = parseMarkdownDocument(
            "Hello **world**. Second _line_ here.",
            "Doc"
        );
        const index = indexFocusDocument(doc);
        const block = doc.blocks[0]!;
        const sentences = block.sentenceIds
            .map((id) => index.sentenceById.get(id))
            .filter((s) => s !== undefined);
        const groups = groupBySentence(blockSegments(block, sentences));

        expect(groups.map((g) => g.sentenceId)).toEqual(["s1", null, "s2"]);
        const reconstructed = groups
            .flatMap((g) => g.segments)
            .map((seg) => doc.text.slice(seg.start, seg.end))
            .join("");
        expect(reconstructed).toBe("Hello world. Second line here.");

        const tokens = splitWordTokens("Hello world.", 10);
        expect(tokens).toEqual([
            { text: "Hello", start: 10, end: 15, isWord: true },
            { text: " ", start: 15, end: 16, isWord: false },
            { text: "world.", start: 16, end: 22, isWord: true },
        ]);
    });
});

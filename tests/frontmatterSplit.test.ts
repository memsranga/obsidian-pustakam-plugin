import { describe, expect, it } from "vitest";
import { splitFrontmatter } from "src/editor/frontmatterSplit";

describe("splitFrontmatter", () => {
    it("preserves the first italic line and subsequent horizontal rule dividers", () => {
        const doc = `---
Stage: Exploring
Format: Blog
---
*Original thoughts, exactly as written.*

---

Thought (29 Nov): First paragraph
`;
        const { fm, body } = splitFrontmatter(doc);
        expect(fm).toBe("---\nStage: Exploring\nFormat: Blog\n---\n");
        expect(body).toBe(
            "*Original thoughts, exactly as written.*\n\n---\n\nThought (29 Nov): First paragraph\n"
        );
    });

    it("handles empty frontmatter and notes without frontmatter", () => {
        expect(splitFrontmatter("---\n---\nHello")).toEqual({
            fm: "---\n---\n",
            body: "Hello",
        });
        expect(splitFrontmatter("Just body\n---\nMore")).toEqual({
            fm: "",
            body: "Just body\n---\nMore",
        });
    });
});

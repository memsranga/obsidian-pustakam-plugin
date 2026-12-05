import { describe, expect, it } from "vitest";
import {
    applyFrontmatterChanges,
    diffFrontmatter,
    FrontmatterHistory,
    snapshotFrontmatter,
} from "src/page/frontmatterHistory";

describe("frontmatterHistory", () => {
    it("restores deleted properties on undo and removes them again on redo", () => {
        const history = new FrontmatterHistory();
        const fm: Record<string, unknown> = {
            Topics: ["AI", "Rust"],
            Status: "Reading",
        };
        const before = snapshotFrontmatter(fm);
        delete fm.Topics;
        const after = snapshotFrontmatter(fm);

        history.push(
            "note.md",
            diffFrontmatter(before, after),
            "remove Topics"
        );

        expect(history.canUndo("note.md", false)).toBe(true);
        expect(history.canUndo("note.md", true)).toBe(true);

        const undoEntry = history.popUndo("note.md");
        expect(undoEntry).not.toBeNull();
        applyFrontmatterChanges(fm, undoEntry!.changes, "undo");
        expect(fm.Topics).toEqual(["AI", "Rust"]);
        expect(fm.Status).toBe("Reading");

        const redoEntry = history.popRedo("note.md");
        expect(redoEntry).not.toBeNull();
        applyFrontmatterChanges(fm, redoEntry!.changes, "redo");
        expect("Topics" in fm).toBe(false);
        expect(fm.Status).toBe("Reading");
    });

    it("defers Cmd+Z to editor body when body edits occurred after property change", () => {
        const history = new FrontmatterHistory();
        history.push(
            "note.md",
            [
                {
                    key: "Tags",
                    hadBefore: true,
                    beforeValue: ["dev"],
                    hasAfter: false,
                    afterValue: undefined,
                },
            ],
            "remove Tags"
        );

        expect(history.canUndo("note.md", true)).toBe(true);
        history.recordBodyEdit("note.md");
        expect(history.canUndo("note.md", true)).toBe(false);
        expect(history.canUndo("note.md", false)).toBe(true);
    });

    it("preserves unrelated frontmatter keys modified between delete and undo", () => {
        const history = new FrontmatterHistory();
        const fm: Record<string, unknown> = {
            Source: "Blog",
            Status: "Unread",
        };
        const before = snapshotFrontmatter(fm);
        delete fm.Source;
        const after = snapshotFrontmatter(fm);
        history.push(
            "note.md",
            diffFrontmatter(before, after),
            "remove Source"
        );

        fm.Status = "Done";

        const undoEntry = history.popUndo("note.md");
        applyFrontmatterChanges(fm, undoEntry!.changes, "undo");
        expect(fm.Source).toBe("Blog");
        expect(fm.Status).toBe("Done");
    });

    it("migrates history when a file is renamed", () => {
        const history = new FrontmatterHistory();
        history.push(
            "old.md",
            [
                {
                    key: "Type",
                    hadBefore: true,
                    beforeValue: "Tool",
                    hasAfter: false,
                    afterValue: undefined,
                },
            ],
            "remove Type"
        );
        history.migratePath("old.md", "new.md");
        expect(history.canUndo("old.md", false)).toBe(false);
        expect(history.canUndo("new.md", false)).toBe(true);
    });

    it("restores popped entry when frontmatter write fails", () => {
        const history = new FrontmatterHistory();
        history.push(
            "note.md",
            [
                {
                    key: "Topics",
                    hadBefore: true,
                    beforeValue: ["AI"],
                    hasAfter: false,
                    afterValue: undefined,
                },
            ],
            "remove Topics"
        );
        const popped = history.popUndo("note.md");
        expect(popped).not.toBeNull();
        expect(history.canUndo("note.md", false)).toBe(false);

        history.restorePopped("note.md", "undo", popped!);
        expect(history.canUndo("note.md", false)).toBe(true);
        expect(history.canRedo("note.md", false)).toBe(false);
    });
});

import { describe, expect, it } from "vitest";
import {
    buildBreadcrumbsForPath,
    buildPageTree,
    collectFavoriteNodes,
    findNodeById,
} from "src/nesting/treeBuilder";
import type { TreeSourceFile, TreeSourceFolder } from "src/types";

const FOLDERS: TreeSourceFolder[] = [
    { path: "PrintMate", name: "PrintMate" },
    { path: "Daily Log", name: "Daily Log" },
    { path: "Daily Log/November 2026", name: "November 2026" },
    { path: "💭 Thoughts", name: "💭 Thoughts" },
    { path: "💭 Thoughts/TikLoom", name: "TikLoom" },
    { path: "attachments", name: "attachments" },
];

const FILES: TreeSourceFile[] = [
    { path: "Welcome.md", basename: "Welcome", extension: "md" },
    { path: "PrintMate/PrintMate.md", basename: "PrintMate", extension: "md" },
    {
        path: "PrintMate/Change log.md",
        basename: "Change log",
        extension: "md",
    },
    { path: "Daily Log/Daily Log.md", basename: "Daily Log", extension: "md" },
    {
        path: "Daily Log/November 2026/November 2026.md",
        basename: "November 2026",
        extension: "md",
    },
    {
        path: "Daily Log/November 2026/Nov 30 - Mon.md",
        basename: "Nov 30 - Mon",
        extension: "md",
    },
    {
        path: "💭 Thoughts/💭 Thoughts.base",
        basename: "💭 Thoughts",
        extension: "base",
    },
    {
        path: "💭 Thoughts/Building voice agents.md",
        basename: "Building voice agents",
        extension: "md",
        isDatabaseRow: true,
    },
    {
        path: "💭 Thoughts/TikLoom/TikLoom.md",
        basename: "TikLoom",
        extension: "md",
        isDatabaseRow: true,
    },
    {
        path: "💭 Thoughts/TikLoom/Plan.md",
        basename: "Plan",
        extension: "md",
    },
    { path: "attachments/image.png", basename: "image", extension: "png" },
];

describe("treeBuilder", () => {
    it("collapses folder-notes and folder-bases into nested page nodes and hides ignored folders", () => {
        const tree = buildPageTree(FOLDERS, FILES, {
            collapseFolderNotes: true,
            showDatabaseRowsInSidebar: false,
            favorites: new Set(["PrintMate/PrintMate.md"]),
            hiddenFolders: new Set(["attachments"]),
        });

        expect(tree.map((n) => n.title)).toEqual([
            "Thoughts",
            "Daily Log",
            "PrintMate",
            "Welcome",
        ]);

        const thoughts = tree.find((n) => n.title === "Thoughts");
        expect(thoughts?.kind).toBe("database");
        expect(thoughts?.icon).toEqual({ kind: "emoji", value: "💭" });
        expect(thoughts?.filePath).toBe("💭 Thoughts/💭 Thoughts.base");
        expect(thoughts?.children).toHaveLength(0);

        const dailyLog = tree.find((n) => n.title === "Daily Log");
        expect(dailyLog?.kind).toBe("page");
        expect(dailyLog?.filePath).toBe("Daily Log/Daily Log.md");
        expect(dailyLog?.children.map((c) => c.title)).toEqual([
            "November 2026",
        ]);
        expect(dailyLog?.children[0]?.children.map((c) => c.title)).toEqual([
            "Nov 30 - Mon",
        ]);

        const favorites = collectFavoriteNodes(tree);
        expect(favorites.map((n) => n.title)).toEqual(["PrintMate"]);
        expect(
            findNodeById(tree, "Daily Log/November 2026/Nov 30 - Mon.md")?.title
        ).toBe("Nov 30 - Mon");
        expect(findNodeById(tree, "nonexistent.md")).toBeNull();
    });

    it("includes database rows as expandable children when showDatabaseRowsInSidebar is enabled", () => {
        const tree = buildPageTree(FOLDERS, FILES, {
            collapseFolderNotes: true,
            showDatabaseRowsInSidebar: true,
            favorites: new Set(),
            hiddenFolders: new Set(["attachments"]),
        });

        const thoughts = tree.find((n) => n.title === "Thoughts");
        expect(thoughts?.children.map((c) => c.title)).toEqual([
            "Building voice agents",
            "TikLoom",
        ]);
        const tikLoom = thoughts?.children.find((c) => c.title === "TikLoom");
        expect(tikLoom?.children.map((c) => c.title)).toEqual(["Plan"]);
    });

    it("builds collapsed breadcrumbs for nested folder-notes and leaf pages", () => {
        const lookup = new Map(FILES.map((f) => [f.path, f]));

        const crumbs = buildBreadcrumbsForPath(
            "Daily Log/November 2026/Nov 30 - Mon.md",
            lookup,
            true
        );
        expect(crumbs.map((c) => [c.title, c.filePath])).toEqual([
            ["Daily Log", "Daily Log/Daily Log.md"],
            ["November 2026", "Daily Log/November 2026/November 2026.md"],
            ["Nov 30 - Mon", "Daily Log/November 2026/Nov 30 - Mon.md"],
        ]);

        const folderNoteCrumbs = buildBreadcrumbsForPath(
            "💭 Thoughts/TikLoom/TikLoom.md",
            lookup,
            true
        );
        expect(folderNoteCrumbs.map((c) => [c.title, c.filePath])).toEqual([
            ["Thoughts", "💭 Thoughts/💭 Thoughts.base"],
            ["TikLoom", "💭 Thoughts/TikLoom/TikLoom.md"],
        ]);
    });
});

import { describe, expect, it } from "vitest";
import { filterAndSortRows } from "src/database/filterEngine";
import type { DatabaseRow, FilterGroup, SortRule } from "src/types";

const ROWS: DatabaseRow[] = [
    {
        filePath: "💭 Thoughts/Building voice agents.md",
        basename: "Building voice agents",
        title: "Building voice agents",
        properties: {
            Stage: "Raw",
            Tags: ["AI", "Engineering"],
            Captured: "2026-11-15T00:52:00",
            Priority: 2,
            Done: false,
        },
        excerpt: "",
        mtime: 100,
        ctime: 100,
        hasChildren: false,
    },
    {
        filePath: "💭 Thoughts/TikLoom/TikLoom.md",
        basename: "TikLoom",
        title: "TikLoom",
        properties: {
            Stage: "Exploring",
            Tags: ["AI", "Video"],
            Captured: "2026-11-25T10:56:00",
            Priority: 1,
            Done: true,
        },
        excerpt: "",
        mtime: 200,
        ctime: 200,
        hasChildren: true,
    },
    {
        filePath: "💭 Thoughts/Empty note.md",
        basename: "Empty note",
        title: "Empty note",
        properties: {
            Stage: "",
            Tags: [],
            Captured: "2026-11-10T09:00:00",
            Priority: 3,
            Done: false,
        },
        excerpt: "",
        mtime: 50,
        ctime: 50,
        hasChildren: false,
    },
];

describe("filterEngine", () => {
    it("filters by AND rules across select, multi-select, and checkbox", () => {
        const filter: FilterGroup = {
            conjunction: "and",
            rules: [
                { id: "1", property: "Tags", operator: "is", value: "AI" },
                {
                    id: "2",
                    property: "Done",
                    operator: "is_checked",
                    value: "",
                },
            ],
        };
        const result = filterAndSortRows(ROWS, filter, [], "");
        expect(result.map((r) => r.title)).toEqual(["TikLoom"]);
    });

    it("supports OR conjunction and empty/not-empty operators", () => {
        const filter: FilterGroup = {
            conjunction: "or",
            rules: [
                { id: "1", property: "Stage", operator: "is_empty", value: "" },
                { id: "2", property: "Stage", operator: "is", value: "Raw" },
            ],
        };
        const result = filterAndSortRows(ROWS, filter, [], "");
        expect(result.map((r) => r.title)).toEqual([
            "Building voice agents",
            "Empty note",
        ]);
    });

    it("filters by date before/after and numeric comparison", () => {
        const dateFilter: FilterGroup = {
            conjunction: "and",
            rules: [
                {
                    id: "1",
                    property: "Captured",
                    operator: "after",
                    value: "2026-11-20",
                },
            ],
        };
        expect(
            filterAndSortRows(ROWS, dateFilter, [], "").map((r) => r.title)
        ).toEqual(["TikLoom"]);

        const numFilter: FilterGroup = {
            conjunction: "and",
            rules: [
                { id: "1", property: "Priority", operator: "lte", value: "2" },
            ],
        };
        expect(
            filterAndSortRows(ROWS, numFilter, [], "").map((r) => r.title)
        ).toEqual(["Building voice agents", "TikLoom"]);
    });

    it("sorts by ISO date descending and filters by inline search", () => {
        const sorts: SortRule[] = [{ property: "Captured", direction: "DESC" }];
        const sorted = filterAndSortRows(
            ROWS,
            { conjunction: "and", rules: [] },
            sorts,
            ""
        );
        expect(sorted.map((r) => r.title)).toEqual([
            "TikLoom",
            "Building voice agents",
            "Empty note",
        ]);

        const searched = filterAndSortRows(
            ROWS,
            { conjunction: "and", rules: [] },
            sorts,
            "engineering"
        );
        expect(searched.map((r) => r.title)).toEqual(["Building voice agents"]);
    });
});

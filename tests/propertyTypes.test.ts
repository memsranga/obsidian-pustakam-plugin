import { describe, expect, it } from "vitest";
import {
    formatDateDisplay,
    formatDateLong,
    formatUrlShort,
    inferPropertyType,
    inferStandalonePropertyType,
    isStatusPropertyName,
    orderOptions,
    pickOptionColor,
    resolveColumns,
} from "src/database/propertyTypes";
import type { DatabaseRow } from "src/types";

const SAMPLE_ROWS: DatabaseRow[] = [
    {
        filePath: "A.md",
        basename: "A",
        title: "A",
        properties: {
            Stage: "Raw",
            Tags: ["AI", "Dev"],
            URL: "https://example.com/a",
            Bought: true,
            Captured: "2026-11-15T00:52:00",
            Summary: "A longer freeform summary text describing the item.",
        },
        excerpt: "",
        mtime: 1,
        ctime: 1,
        hasChildren: false,
    },
    {
        filePath: "B.md",
        basename: "B",
        title: "B",
        properties: {
            Stage: "Exploring",
            Tags: ["Dev"],
            URL: "https://example.com/b",
            Bought: false,
            Captured: "2026-11-25T10:56:00",
            Summary: "Another detailed freeform description.",
        },
        excerpt: "",
        mtime: 2,
        ctime: 2,
        hasChildren: false,
    },
];

describe("propertyTypes", () => {
    it("infers database property types from frontmatter values and vault type hints", () => {
        expect(
            inferPropertyType("file.name", undefined, undefined, SAMPLE_ROWS)
        ).toBe("title");
        expect(inferPropertyType("Stage", undefined, "text", SAMPLE_ROWS)).toBe(
            "select"
        );
        expect(
            inferPropertyType("Tags", undefined, "multitext", SAMPLE_ROWS)
        ).toBe("multi_select");
        expect(inferPropertyType("URL", undefined, "text", SAMPLE_ROWS)).toBe(
            "url"
        );
        expect(
            inferPropertyType("Bought", undefined, "checkbox", SAMPLE_ROWS)
        ).toBe("checkbox");
        expect(
            inferPropertyType("Captured", undefined, "datetime", SAMPLE_ROWS)
        ).toBe("date");
        expect(
            inferPropertyType("Summary", undefined, "text", SAMPLE_ROWS)
        ).toBe("text");
    });

    it("resolves columns with deterministic semantic option colors and visibility", () => {
        const cols = resolveColumns(
            {
                "file.name": {
                    key: "file.name",
                    displayName: "Name",
                    optionColors: {},
                },
                Stage: {
                    key: "Stage",
                    displayName: "Stage",
                    optionColors: {},
                },
                Summary: {
                    key: "Summary",
                    displayName: "Summary",
                    optionColors: {},
                },
            },
            ["file.name", "Stage", "Summary"],
            ["Summary"],
            { "file.name": 380 },
            {},
            SAMPLE_ROWS
        );

        expect(cols[0]?.width).toBe(380);
        expect(cols[1]?.type).toBe("select");
        expect(cols[1]?.options).toEqual(["Exploring", "Raw"]);
        expect(cols[1]?.optionColors["Raw"]).toBe("yellow");
        expect(cols[1]?.optionColors["Exploring"]).toBe("blue");
        expect(cols[2]?.visible).toBe(false);
    });

    it("formats ISO dates cleanly, detects status properties, shortens URLs, and honors color overrides", () => {
        expect(formatDateDisplay("2026-11-15")).toBe("Nov 15, 2026");
        expect(formatDateLong("2026-11-29T18:52:00")).toBe(
            "November 29, 2026 6:52 PM"
        );
        expect(isStatusPropertyName("Status")).toBe(true);
        expect(isStatusPropertyName("Stage")).toBe(true);
        expect(isStatusPropertyName("Summary")).toBe(false);
        expect(
            formatUrlShort(
                "https://x.com/iambriccardo/status/2126998056457458038"
            )
        ).toBe("x.com/iambriccardo/status/...6457458038");
        expect(pickOptionColor("Raw", { Raw: "pink" })).toBe("pink");
    });

    it("infers multi_select and select types for empty Topics, Tags, Type, and Source fields", () => {
        expect(inferPropertyType("Topics", undefined, undefined, [])).toBe(
            "multi_select"
        );
        expect(inferPropertyType("Tags", undefined, undefined, [])).toBe(
            "multi_select"
        );
        expect(inferStandalonePropertyType("Topics", "")).toBe("multi_select");
        expect(inferStandalonePropertyType("Tags", null)).toBe("multi_select");
        expect(inferStandalonePropertyType("Type", "")).toBe("select");
        expect(inferStandalonePropertyType("Source", "")).toBe("select");
    });

    it("preserves custom optionOrder ahead of newly discovered options", () => {
        expect(
            orderOptions(
                ["Course", "Article", "Post", "Video", "Tool"],
                ["Article", "Post", "Video"]
            )
        ).toEqual(["Article", "Post", "Video", "Course", "Tool"]);
    });
});

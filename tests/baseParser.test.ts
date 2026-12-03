import { describe, expect, it } from "vitest";
import {
    parseBaseContent,
    rewriteBaseReferences,
    serializeBaseContent,
} from "src/database/baseParser";
import {
    DATABASE_VIEW_REGISTRY,
    getViewDescriptor,
} from "src/database/viewRegistry";

const THOUGHTS_BASE = `filters:
  and:
    - note["base"] == link("💭 Thoughts.base")
properties:
  file.name:
    displayName: Name
  Stage:
    displayName: Stage
  Tags:
    displayName: Tags
  Captured:
    displayName: Captured
  Format:
    displayName: Format
views:
  - type: table
    name: Table View
    order:
      - file.name
      - Stage
      - Tags
      - Captured
      - Format
    sort:
      - property: Captured
        direction: DESC
      - property: Format
        direction: DESC
    columnSize:
      file.name: 398
`;

describe("baseParser", () => {
    it("parses real Obsidian .base YAML including link filters, sorts, and column sizes", () => {
        const parsed = parseBaseContent(
            THOUGHTS_BASE,
            "💭 Thoughts/💭 Thoughts.base"
        );

        expect(parsed.sourceRule).toEqual({
            kind: "base-link",
            target: "💭 Thoughts.base",
        });
        expect(Object.keys(parsed.properties)).toEqual([
            "file.name",
            "Stage",
            "Tags",
            "Captured",
            "Format",
        ]);
        expect(parsed.views).toHaveLength(1);
        expect(parsed.views[0]?.type).toBe("table");
        expect(parsed.views[0]?.sort).toEqual([
            { property: "Captured", direction: "DESC" },
            { property: "Format", direction: "DESC" },
        ]);
        expect(parsed.views[0]?.columnSize["file.name"]).toBe(398);
    });

    it("handles empty .base files with sensible defaults and folder source fallback", () => {
        const parsed = parseBaseContent("", "Projects/Roadmap.base");

        expect(parsed.sourceRule).toEqual({
            kind: "folder",
            folderPath: "Projects",
        });
        expect(parsed.properties["file.name"]?.displayName).toBe("Name");
        expect(parsed.views).toHaveLength(1);
        expect(parsed.views[0]?.type).toBe("table");
    });

    it("round-trips Pustakam views, filters, board groupBy, and optionColors while keeping Bases YAML valid", () => {
        const parsed = parseBaseContent(
            THOUGHTS_BASE,
            "💭 Thoughts/💭 Thoughts.base"
        );
        parsed.properties.Stage!.type = "select";
        parsed.properties.Stage!.optionColors = {
            Raw: "yellow",
            Exploring: "blue",
        };
        parsed.properties.Stage!.optionOrder = ["Exploring", "Raw"];
        parsed.views.push({
            id: "view-board",
            type: "board",
            name: "By Stage",
            order: ["file.name", "Stage", "Tags"],
            hiddenProperties: ["Format"],
            sort: [{ property: "Captured", direction: "DESC" }],
            columnSize: {},
            groupBy: "Stage",
            cardSize: "medium",
            cardPreview: "content",
            filter: {
                conjunction: "and",
                rules: [
                    {
                        id: "r1",
                        property: "Stage",
                        operator: "is_not",
                        value: "Archived",
                    },
                ],
            },
        });

        const yaml = serializeBaseContent(parsed);
        const reparsed = parseBaseContent(yaml, "💭 Thoughts/💭 Thoughts.base");

        expect(reparsed.sourceRule).toEqual({
            kind: "base-link",
            target: "💭 Thoughts.base",
        });
        expect(reparsed.properties.Stage?.type).toBe("select");
        expect(reparsed.properties.Stage?.optionColors).toEqual({
            Raw: "yellow",
            Exploring: "blue",
        });
        expect(reparsed.properties.Stage?.optionOrder).toEqual([
            "Exploring",
            "Raw",
        ]);
        expect(reparsed.views).toHaveLength(2);
        expect(reparsed.views[1]?.type).toBe("board");
        expect(reparsed.views[1]?.groupBy).toBe("Stage");
        expect(reparsed.views[1]?.hiddenProperties).toEqual(["Format"]);
        expect(reparsed.views[1]?.filter.rules).toHaveLength(1);
        expect(reparsed.views[1]?.filter.rules[0]?.value).toBe("Archived");
    });

    it("rewrites link() and file.inFolder() references when renaming a database", () => {
        const updated = rewriteBaseReferences(
            THOUGHTS_BASE,
            "💭 Thoughts.base",
            "💭 Thoughts",
            "💡 Ideas.base",
            "💭 Thoughts",
            "💡 Ideas"
        );
        expect(updated).toContain('link("💡 Ideas.base")');
        expect(updated).not.toContain('link("💭 Thoughts.base")');

        const folderYaml = 'filters:\n  and:\n    - file.inFolder("OldDir")\n';
        expect(
            rewriteBaseReferences(
                folderYaml,
                "OldDir.base",
                "OldDir",
                "NewDir.base",
                "OldDir",
                "NewDir"
            )
        ).toContain('file.inFolder("NewDir")');
    });

    it("exposes all registered database view types through viewRegistry", () => {
        expect(DATABASE_VIEW_REGISTRY.map((d) => d.type)).toEqual([
            "table",
            "board",
            "gallery",
            "list",
        ]);
        expect(getViewDescriptor("board").supportsGrouping).toBe(true);
        expect(getViewDescriptor("gallery").supportsCardSettings).toBe(true);
    });
});

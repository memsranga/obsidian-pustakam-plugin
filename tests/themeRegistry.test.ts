import { describe, expect, it } from "vitest";
import {
    getAllThemeBodyClasses,
    getThemeDescriptor,
    getThemeDropdownOptions,
    WORKSPACE_THEMES,
} from "src/themes/themeRegistry";

describe("themeRegistry", () => {
    it("registers the Notion preset as the default selectable workspace theme", () => {
        expect(WORKSPACE_THEMES.map((t) => t.id)).toContain("notion");
        expect(getThemeDescriptor("notion")).toEqual({
            id: "notion",
            label: "Notion",
            bodyClass: "pustakam-theme-notion",
        });
        expect(getAllThemeBodyClasses()).toContain("pustakam-theme-notion");
        expect(getThemeDropdownOptions()).toEqual({ notion: "Notion" });
    });
});

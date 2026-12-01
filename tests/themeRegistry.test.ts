import { describe, expect, it } from "vitest";
import {
    getAllThemeBodyClasses,
    getThemeDescriptor,
    getThemeDropdownOptions,
    WORKSPACE_THEMES,
} from "src/themes/themeRegistry";

describe("themeRegistry", () => {
    it("registers Notion and VS Code presets with their chrome capabilities", () => {
        expect(WORKSPACE_THEMES.map((t) => t.id)).toEqual(["notion", "vscode"]);
        expect(getThemeDescriptor("notion")).toEqual({
            id: "notion",
            label: "Notion",
            bodyClass: "pustakam-theme-notion",
            alwaysShowRibbon: false,
            hidePageHeader: false,
            supportsPeekDrawers: true,
        });
        expect(getThemeDescriptor("vscode")).toEqual({
            id: "vscode",
            label: "VS Code",
            bodyClass: "pustakam-theme-vscode",
            alwaysShowRibbon: true,
            hidePageHeader: true,
            supportsPeekDrawers: false,
        });
        expect(getAllThemeBodyClasses()).toEqual([
            "pustakam-theme-notion",
            "pustakam-theme-vscode",
        ]);
        expect(getThemeDropdownOptions()).toEqual({
            notion: "Notion",
            vscode: "VS Code",
        });
    });
});

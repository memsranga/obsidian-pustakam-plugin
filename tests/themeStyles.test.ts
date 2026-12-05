// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";
import { compile } from "sass";

const vscodeStyles = compile("src/styles/themes/_vscode.scss").css;

afterEach(() => {
    document.body.className = "";
    document.body.innerHTML = "";
});

describe("VS Code Activity Bar", () => {
    it.each(["mod-left", "mod-primary"])(
        "shows the %s ribbon without changing native visibility",
        (ribbonClass) => {
            const style = document.createElement("style");
            style.textContent = `.workspace-ribbon { display: none; }\n${vscodeStyles}`;
            const ribbon = document.createElement("div");
            ribbon.className = `workspace-ribbon side-dock-ribbon ${ribbonClass}`;
            document.body.append(style, ribbon);

            document.body.className = "pustakam-theme pustakam-theme-vscode";
            expect(getComputedStyle(ribbon).display).toBe("flex");
            expect(getComputedStyle(ribbon).width).toBe("48px");

            document.body.className = "pustakam-theme pustakam-theme-notion";
            expect(getComputedStyle(ribbon).display).toBe("none");
            document.body.className = "";
            expect(getComputedStyle(ribbon).display).toBe("none");
        }
    );
});

// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";
import { compile } from "sass";

const vscodeStyles = compile("src/styles/themes/_vscode.scss").css;
const editorStyles = compile("src/styles/_editor.scss").css;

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

describe("Native properties metadata filtering", () => {
    it("hides internal Pustakam and Tether frontmatter rows while keeping user properties visible", () => {
        const style = document.createElement("style");
        style.textContent = editorStyles;
        const leaf = document.createElement("div");
        leaf.className = "pustakam-page-leaf";

        const makeProp = (key: string) => {
            const el = document.createElement("div");
            el.className = "metadata-property";
            el.setAttribute("data-property-key", key);
            leaf.appendChild(el);
            return el;
        };

        const hiddenProps = [
            makeProp("pustakam-icon"),
            makeProp("pustakam-cover"),
            makeProp("pustakam-locked"),
            makeProp("tether"),
            makeProp("tether_annotations"),
        ];
        const visibleProps = [makeProp("version"), makeProp("tags")];

        document.body.append(style, leaf);

        for (const el of hiddenProps) {
            expect(getComputedStyle(el).display).toBe("none");
        }
        for (const el of visibleProps) {
            expect(getComputedStyle(el).display).not.toBe("none");
        }
    });
});

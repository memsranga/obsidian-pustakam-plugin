import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

export type ThemeId = "notion" | "vscode";
export type ColorScheme = "light" | "dark";

interface PustakamRuntimePlugin {
    manifest: { version: string };
    settings: {
        theme: ThemeId;
        enablePustakamTheme: boolean;
        enableTether: boolean;
        slashCommandsByTheme: Partial<Record<ThemeId, boolean>>;
        enableSlashCommands: boolean;
        showPageHeader: boolean;
        showPageProperties: boolean;
    };
    saveSettings: (notifyUi?: boolean) => Promise<void>;
    applyThemeSettings: () => void;
    supportsPeekDrawers: () => boolean;
    isSlashCommandsEnabled: () => boolean;
}

const FEATURE_ARTIFACTS_ROOT = path.resolve(
    import.meta.dirname,
    "../../../artifacts/vscode-theme"
);

const LOCAL_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <title>Pustakam Workspace Architecture</title>
</head>
<body>
    <article>
        <h1>Pustakam Workspace Architecture</h1>
        <p>Pustakam turns Obsidian into a structured workspace with Notion and VS Code themes while keeping every note as plain local Markdown and every database as a standard base file on disk.</p>
        <p>Nested folder notes organize pages into a clean tree with breadcrumbs, favorites, and recents. Databases support table, board, gallery, and list views with filters, multi-column sorting, and inline cell editing.</p>
        <p>Tether reading mode adds Focus Read with a five-line lightbox ruler, sentence and word hover highlights, and frontmatter annotations that leave the article body unchanged.</p>
    </article>
</body>
</html>`;

async function startArticleServer(): Promise<{
    url: string;
    close: () => Promise<void>;
}> {
    const server = http.createServer((_req, res) => {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(LOCAL_ARTICLE_HTML);
    });
    await new Promise<void>((resolve) => {
        server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") {
        throw new Error("Could not determine local article server address");
    }
    return {
        url: `http://127.0.0.1:${addr.port}/pustakam-workspace-architecture`,
        close: () =>
            new Promise<void>((resolve, reject) => {
                server.close((err) => (err ? reject(err) : resolve()));
            }),
    };
}

async function capture(modeDir: string, name: string): Promise<string> {
    await browser.execute(
        () =>
            new Promise<void>((resolve) =>
                requestAnimationFrame(() =>
                    requestAnimationFrame(() => resolve())
                )
            )
    );
    fs.mkdirSync(modeDir, { recursive: true });
    const filePath = path.join(modeDir, `${name}.png`);
    await browser.saveScreenshot(filePath);
    expect(fs.statSync(filePath).size).toBeGreaterThan(0);
    return filePath;
}

async function installErrorTracker(): Promise<void> {
    await browser.execute(() => {
        const win = window as unknown as {
            __pustakamE2eErrors?: string[];
            __pustakamErrorTrackerInstalled?: boolean;
        };
        win.__pustakamE2eErrors = [];
        if (win.__pustakamErrorTrackerInstalled) return;
        win.__pustakamErrorTrackerInstalled = true;
        window.addEventListener("error", (event) => {
            win.__pustakamE2eErrors?.push(`error: ${event.message}`);
        });
        window.addEventListener("unhandledrejection", (event) => {
            const reason =
                event.reason instanceof Error
                    ? event.reason.message
                    : String(event.reason);
            win.__pustakamE2eErrors?.push(`unhandledrejection: ${reason}`);
        });
    });
}

async function readTrackedErrors(): Promise<string[]> {
    return browser.execute(() => {
        const win = window as unknown as { __pustakamE2eErrors?: string[] };
        return [...(win.__pustakamE2eErrors ?? [])];
    });
}

async function configureViewportAndTheme(
    theme: ThemeId,
    scheme: ColorScheme
): Promise<void> {
    await browser.execute(
        async (w: number, h: number) => {
            const win = (
                window as unknown as {
                    electron?: {
                        remote?: {
                            getCurrentWindow: () => {
                                setSize: (
                                    width: number,
                                    height: number
                                ) => Promise<void> | void;
                            };
                        };
                    };
                }
            ).electron?.remote?.getCurrentWindow();
            if (win) {
                await win.setSize(w, h);
            }
        },
        1280,
        820
    );
    await browser.waitUntil(
        async () =>
            browser.executeObsidian(
                ({ app, plugins }) =>
                    Boolean(plugins.pustakam) &&
                    app.workspace.getLeavesOfType("pustakam-sidebar-view")
                        .length === 1
            ),
        {
            timeout: 15000,
            timeoutMsg: "Expected Pustakam plugin and sidebar to mount",
        }
    );

    await browser.executeObsidian(
        async (
            { app, plugins },
            targetTheme: ThemeId,
            targetScheme: ColorScheme
        ) => {
            const internalApp = app as unknown as {
                changeTheme?: (mode: "moonstone" | "obsidian") => void;
                setTheme?: (
                    mode: "moonstone" | "obsidian",
                    save: boolean
                ) => void;
            };
            const mode = targetScheme === "light" ? "moonstone" : "obsidian";
            if (typeof internalApp.changeTheme === "function") {
                internalApp.changeTheme(mode);
            } else if (typeof internalApp.setTheme === "function") {
                internalApp.setTheme(mode, true);
            }
            const plugin = plugins.pustakam as unknown as PustakamRuntimePlugin;
            plugin.settings.enablePustakamTheme = true;
            plugin.settings.theme = targetTheme;
            plugin.settings.slashCommandsByTheme = {};
            plugin.settings.enableSlashCommands = true;
            plugin.settings.enableTether = false;
            await plugin.saveSettings(true);
            plugin.applyThemeSettings();
        },
        theme,
        scheme
    );

    await browser.waitUntil(
        async () =>
            browser.execute(
                (t: ThemeId, s: ColorScheme) =>
                    document.body.classList.contains("pustakam-theme") &&
                    document.body.classList.contains(`pustakam-theme-${t}`) &&
                    document.body.classList.contains(`theme-${s}`),
                theme,
                scheme
            ),
        {
            timeout: 10000,
            timeoutMsg: `Expected body classes for ${theme} ${scheme}`,
        }
    );
}

async function setTetherEnabled(enabled: boolean): Promise<void> {
    await browser.executeObsidian(async ({ plugins }, next: boolean) => {
        const plugin = plugins.pustakam as unknown as PustakamRuntimePlugin;
        plugin.settings.enableTether = next;
        await plugin.saveSettings(true);
    }, enabled);
}

async function getActiveFilePath(): Promise<string | null> {
    return browser.executeObsidian(
        ({ app }) => app.workspace.getActiveFile()?.path ?? null
    );
}

async function getFrontmatter(
    filePath: string
): Promise<Record<string, unknown>> {
    return browser.executeObsidian(({ app, obsidian }, p: string) => {
        const file = app.vault.getAbstractFileByPath(p);
        if (!(file instanceof obsidian.TFile)) return {};
        const fm = app.metadataCache.getFileCache(file)?.frontmatter;
        return fm ? { ...fm } : {};
    }, filePath);
}

async function waitForFrontmatterValue(
    filePath: string,
    key: string,
    predicate: (val: unknown) => boolean,
    timeoutMsg: string
): Promise<void> {
    let lastVal: unknown = undefined;
    try {
        await browser.waitUntil(
            async () => {
                const fm = await getFrontmatter(filePath);
                lastVal = fm[key];
                return predicate(lastVal);
            },
            { timeout: 10000, timeoutMsg }
        );
    } catch {
        throw new Error(
            `${timeoutMsg} (last value for ${filePath}#${key}: ${JSON.stringify(lastVal)})`
        );
    }
}

async function setActiveMarkdownMode(
    mode: "source" | "preview"
): Promise<void> {
    await browser.executeObsidian(async ({ app }, nextMode: string) => {
        const leaf = app.workspace.getMostRecentLeaf();
        if (!leaf) return;
        const state = leaf.getViewState();
        await leaf.setViewState({
            ...state,
            state: {
                ...(state.state ?? {}),
                mode: nextMode,
                source: false,
            },
        });
    }, mode);
}

async function moveCursorToEndAndNewLine(): Promise<void> {
    await browser.execute(() => {
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== document.body) {
            active.blur();
        }
    });
    await browser.executeObsidian(({ app, obsidian }) => {
        const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
        if (!view) return;
        const editor = view.editor;
        const content = editor.getValue();
        if (content.length > 0) {
            const suffix = content.endsWith("\n\n")
                ? ""
                : content.endsWith("\n")
                  ? "\n"
                  : "\n\n";
            if (suffix) {
                const lastLine = editor.lastLine();
                const lastCh = editor.getLine(lastLine).length;
                editor.replaceRange(suffix, { line: lastLine, ch: lastCh });
            }
        }
        const nextLine = editor.lastLine();
        const nextCh = editor.getLine(nextLine).length;
        editor.setCursor({ line: nextLine, ch: nextCh });
    });
    const lastOuterLine = browser.$(
        ".workspace-leaf.mod-active .markdown-source-view .cm-scroller > .cm-sizer > .cm-contentContainer > .cm-content > .cm-line:last-child"
    );
    if (await lastOuterLine.isExisting()) {
        await lastOuterLine.scrollIntoView();
        await lastOuterLine.click();
    }
    await browser.executeObsidian(({ app, obsidian }) => {
        const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView);
        if (!view) return;
        const editor = view.editor;
        const nextLine = editor.lastLine();
        const nextCh = editor.getLine(nextLine).length;
        editor.setCursor({ line: nextLine, ch: nextCh });
        editor.focus();
    });
}

async function runSlashCommand(
    query: string,
    expectedTitle: string
): Promise<void> {
    await moveCursorToEndAndNewLine();
    await browser.keys(`/${query}`);
    await browser
        .waitUntil(
            async () => {
                const titles = await browser
                    .$$(".pustakam-slash-menu .pustakam-slash-title")
                    .getElements();
                for (const el of titles) {
                    if ((await el.getText()).trim() === expectedTitle)
                        return true;
                }
                return false;
            },
            {
                timeout: 8000,
                timeoutMsg: `Expected slash command "${expectedTitle}" for query "/${query}"`,
            }
        )
        .catch(async (err) => {
            const diag = await browser.executeObsidian(({ app, obsidian }) => {
                const view = app.workspace.getActiveViewOfType(
                    obsidian.MarkdownView
                );
                return view
                    ? {
                          cursor: view.editor.getCursor(),
                          tail: view.editor.getValue().slice(-160),
                      }
                    : null;
            });
            throw new Error(`${String(err)} | editor=${JSON.stringify(diag)}`);
        });

    const options = await browser
        .$$(".pustakam-slash-menu .pustakam-slash-option")
        .getElements();
    let clicked = false;
    for (const opt of options) {
        const titleEl = opt.$(".pustakam-slash-title");
        if (
            (await titleEl.isExisting()) &&
            (await titleEl.getText()).trim() === expectedTitle
        ) {
            await opt.click();
            clicked = true;
            break;
        }
    }
    expect(clicked).toBe(true);
    await browser.waitUntil(
        async () => !(await browser.$(".pustakam-slash-menu").isDisplayed()),
        {
            timeout: 5000,
            timeoutMsg: `Expected slash menu to close after selecting "${expectedTitle}"`,
        }
    );
}

async function focusLeafForPath(filePath: string): Promise<void> {
    await browser.executeObsidian(({ app }, targetPath: string) => {
        app.workspace.iterateRootLeaves((leaf) => {
            const file = (leaf.view as { file?: { path: string } }).file;
            if (file?.path === targetPath) {
                app.workspace.setActiveLeaf(leaf, { focus: true });
            }
        });
    }, filePath);
}

async function dismissOpenedRow(
    basePath: string,
    isNotion: boolean
): Promise<void> {
    if (isNotion) {
        const peekHost = browser.$(".pustakam-peek-host");
        await peekHost.waitForDisplayed({
            timeout: 10000,
            timeoutMsg: "Expected new row to open in Side Peek",
        });
        await browser.$('button[title="Close peek (Esc)"]').click();
        await browser.waitUntil(async () => !(await peekHost.isExisting()), {
            timeout: 5000,
            timeoutMsg: "Expected peek drawer to close",
        });
    } else {
        await browser.waitUntil(
            async () =>
                browser.executeObsidian(({ app }, keepPath: string) => {
                    let other = false;
                    app.workspace.iterateRootLeaves((leaf) => {
                        const file = (leaf.view as { file?: { path: string } })
                            .file;
                        if (file && file.path !== keepPath) {
                            other = true;
                        }
                    });
                    return other;
                }, basePath),
            {
                timeout: 10000,
                timeoutMsg: "Expected new row to open in split tab",
            }
        );
        await browser.executeObsidian(({ app }, keepPath: string) => {
            const toDetach: unknown[] = [];
            app.workspace.iterateRootLeaves((leaf) => {
                const file = (leaf.view as { file?: { path: string } }).file;
                if (file?.path !== keepPath) {
                    toDetach.push(leaf);
                }
            });
            for (const leaf of toDetach) {
                (leaf as { detach: () => void }).detach();
            }
        }, basePath);
        await focusLeafForPath(basePath);
    }
}

async function closeAllRootLeaves(): Promise<void> {
    await browser.executeObsidian(({ app }) => {
        const leaves: unknown[] = [];
        app.workspace.iterateRootLeaves((leaf) => leaves.push(leaf));
        for (const leaf of leaves) {
            (leaf as { detach: () => void }).detach();
        }
    });
}

async function clickByText(
    selector: string,
    text: string,
    timeout = 8000
): Promise<void> {
    let targetIndex = -1;
    await browser.waitUntil(
        async () => {
            const els = await browser.$$(selector).getElements();
            for (let i = 0; i < els.length; i++) {
                const el = els[i]!;
                if (!(await el.isDisplayed())) continue;
                const raw = (await el.getText()).trim();
                const lines = raw
                    .split(/\n+/)
                    .map((line) => line.trim())
                    .filter(Boolean);
                if (raw === text || lines.includes(text)) {
                    targetIndex = i;
                    return true;
                }
            }
            return false;
        },
        {
            timeout,
            timeoutMsg: `Expected visible "${selector}" with text "${text}"`,
        }
    );
    const els = await browser.$$(selector).getElements();
    await els[targetIndex]!.click();
}

export function registerThemeSuite(theme: ThemeId, scheme: ColorScheme): void {
    const modeLabel = `${theme}-${scheme}`;
    const modeDir = path.join(FEATURE_ARTIFACTS_ROOT, modeLabel);
    const isNotion = theme === "notion";

    describe(`Pustakam theme suite (${theme} ${scheme})`, function () {
        let articleServer: { url: string; close: () => Promise<void> } | null =
            null;
        let createdPagePath = "";
        let createdBasePath = "";

        before(async function () {
            fs.rmSync(modeDir, { recursive: true, force: true });
            fs.mkdirSync(modeDir, { recursive: true });
            articleServer = await startArticleServer();
            await installErrorTracker();
            await configureViewportAndTheme(theme, scheme);
        });

        after(async function () {
            if (articleServer) {
                await articleServer.close();
                articleServer = null;
            }
            const errors = await readTrackedErrors();
            expect(errors).toEqual([]);
        });

        it("applies workspace theme, color scheme, sidebar, and page layout rules", async function () {
            await obsidianPage.openFile("Pustakam/Pustakam.md");
            await browser.waitUntil(
                async () =>
                    (await getActiveFilePath()) === "Pustakam/Pustakam.md",
                {
                    timeout: 15000,
                    timeoutMsg: "Expected Pustakam/Pustakam.md to open",
                }
            );

            const ui = await browser.executeObsidian(({ app, plugins }) => {
                const plugin =
                    plugins.pustakam as unknown as PustakamRuntimePlugin;
                const header = document.querySelector(
                    ".workspace-leaf.mod-active .n-page-header"
                );
                const headerVisible = Boolean(
                    header && getComputedStyle(header).display !== "none"
                );
                return {
                    sidebarCount: app.workspace.getLeavesOfType(
                        "pustakam-sidebar-view"
                    ).length,
                    supportsPeek: plugin.supportsPeekDrawers(),
                    slashEnabled: plugin.isSlashCommandsEnabled(),
                    ribbonHidden: document.body.classList.contains(
                        "pustakam-hide-ribbon"
                    ),
                    headerVisible,
                };
            });

            expect(ui.sidebarCount).toBe(1);
            expect(await browser.$(".n-sidebar").isDisplayed()).toBe(true);
            if (isNotion) {
                expect(ui.supportsPeek).toBe(true);
                expect(ui.slashEnabled).toBe(true);
                expect(ui.headerVisible).toBe(true);
            } else {
                expect(ui.supportsPeek).toBe(false);
                expect(ui.slashEnabled).toBe(false);
                expect(ui.ribbonHidden).toBe(false);
                expect(ui.headerVisible).toBe(false);

                const nativeProps = await browser.execute(() => {
                    const visible = (key: string) => {
                        const el = document.querySelector(
                            `.workspace-leaf.mod-active .metadata-property[data-property-key="${key}"]`
                        );
                        return Boolean(
                            el && getComputedStyle(el).display !== "none"
                        );
                    };
                    return {
                        pustakamIcon: visible("pustakam-icon"),
                        pustakamCover: visible("pustakam-cover"),
                        version: visible("version"),
                    };
                });
                expect(nativeProps.pustakamIcon).toBe(false);
                expect(nativeProps.pustakamCover).toBe(false);
                expect(nativeProps.version).toBe(true);
            }

            await capture(modeDir, "01-theme-and-home-page");
        });

        it("creates a new page from the sidebar and updates style, cover, icon, and properties", async function () {
            const prevPath = await getActiveFilePath();
            await clickByText(".n-sidebar .n-nav-item", "New page");

            await browser.waitUntil(
                async () => {
                    const active = await getActiveFilePath();
                    return Boolean(
                        active && active !== prevPath && active.endsWith(".md")
                    );
                },
                {
                    timeout: 10000,
                    timeoutMsg: "Expected New page button to create a note",
                }
            );
            createdPagePath = (await getActiveFilePath())!;

            const editor = browser.$(".workspace-leaf.mod-active .cm-content");
            await editor.waitForDisplayed({ timeout: 10000 });
            await editor.click();
            await browser.keys(`Created in ${modeLabel} E2E run.`);
            await browser.waitUntil(
                async () =>
                    (await obsidianPage.read(createdPagePath)).includes(
                        `Created in ${modeLabel} E2E run.`
                    ),
                {
                    timeout: 10000,
                    timeoutMsg: "Expected typed page body to persist on disk",
                }
            );

            await capture(modeDir, "02-new-page-created");

            if (isNotion) {
                const header = browser.$(
                    ".workspace-leaf.mod-active .n-page-header"
                );
                await header.moveTo();
                await clickByText(
                    ".workspace-leaf.mod-active .n-hover-chip",
                    "Add icon"
                );
                await clickByText(".n-icon-picker .n-picker-tab", "Icons");
                await browser
                    .$('.n-icon-picker button.n-lucide-btn[title="rocket"]')
                    .click();
                await waitForFrontmatterValue(
                    createdPagePath,
                    "pustakam-icon",
                    (v) => v === "lucide:rocket",
                    "Expected Lucide rocket icon to persist"
                );

                await header.moveTo();
                await clickByText(
                    ".workspace-leaf.mod-active .n-hover-chip",
                    "Add cover"
                );
                await browser
                    .$('.n-cover-picker button.n-swatch[title="Aurora"]')
                    .click();
                await waitForFrontmatterValue(
                    createdPagePath,
                    "pustakam-cover",
                    (v) => typeof v === "string" && v.includes("#4facfe"),
                    "Expected Aurora gradient cover to persist"
                );

                const coverBanner = browser.$(
                    ".workspace-leaf.mod-active .n-cover-banner"
                );
                await coverBanner.moveTo();
                await clickByText(
                    ".workspace-leaf.mod-active .n-cover-btn",
                    "Change cover"
                );
                await browser
                    .$('.n-cover-picker button.n-swatch[title="Coral"]')
                    .click();
                await waitForFrontmatterValue(
                    createdPagePath,
                    "pustakam-cover",
                    (v) => v === "#E16F64",
                    "Expected cover change to Coral solid color"
                );

                await header.moveTo();
                await clickByText(
                    ".workspace-leaf.mod-active .n-hover-chip",
                    "Add property"
                );
                const addRow = browser.$(
                    ".workspace-leaf.mod-active .n-prop-add-row"
                );
                await addRow
                    .$('input[placeholder="Property name"]')
                    .setValue("Stage");
                await addRow
                    .$("select.n-prop-type-select")
                    .selectByAttribute("value", "select");
                await addRow
                    .$('input[placeholder="Value (optional)"]')
                    .setValue("Draft");
                await addRow.$(".n-prop-save-btn").click();
                await waitForFrontmatterValue(
                    createdPagePath,
                    "Stage",
                    (v) => v === "Draft",
                    "Expected Stage select property to persist"
                );

                const propTrigger = browser.$(
                    ".workspace-leaf.mod-active .n-prop-row .n-cell-trigger"
                );
                await propTrigger.click();
                await browser
                    .$('.n-opt-popover button[aria-label="Edit Draft"]')
                    .click();
                await clickByText(".n-opt-color-row", "Purple");
                await browser.keys("Escape");
                await browser.waitUntil(
                    async () =>
                        browser
                            .$(
                                ".workspace-leaf.mod-active .n-prop-row .pustakam-pill-purple"
                            )
                            .isDisplayed(),
                    {
                        timeout: 8000,
                        timeoutMsg:
                            "Expected Stage pill color to update to purple",
                    }
                );

                await browser
                    .$(
                        '.workspace-leaf.mod-active button[title="Page style & options"]'
                    )
                    .click();
                await clickByText(".n-style-popover .n-font-card", "Serif");
                await waitForFrontmatterValue(
                    createdPagePath,
                    "pustakam-font",
                    (v) => v === "serif",
                    "Expected Serif page font to persist"
                );
                await capture(modeDir, "03-page-style-cover-icon-properties");
                await browser.keys("Escape");
            } else {
                await browser
                    .$(
                        '.workspace-leaf.mod-active button[title="Page style & options"]'
                    )
                    .click();
                const popover = browser.$(".n-style-popover");
                await expect(popover).toBeDisplayed();
                const text = await popover.getText();
                expect(text).toContain("Small text");
                expect(text).toContain("Lock page");
                expect(text).not.toContain("Full width");
                expect(text).not.toContain("Show properties");
                await capture(modeDir, "03-page-style-menu-vscode");
                await browser.keys("Escape");
            }
        });

        it("creates a new database, edits properties and colors, switches views, and opens rows", async function () {
            await clickByText(".n-sidebar .n-nav-item", "New database");

            await browser.waitUntil(
                async () => {
                    const active = await getActiveFilePath();
                    return Boolean(active && active.endsWith(".base"));
                },
                {
                    timeout: 15000,
                    timeoutMsg:
                        "Expected New database button to open a .base file",
                }
            );
            createdBasePath = (await getActiveFilePath())!;
            await browser
                .$(".workspace-leaf.mod-active .n-db-shell")
                .waitForDisplayed({ timeout: 15000 });
            await browser.waitUntil(
                async () => {
                    const activeRow = browser.$(
                        ".n-sidebar .n-tree-row.is-active"
                    );
                    if (!(await activeRow.isExisting())) return false;
                    return (
                        (
                            await activeRow.$(".n-tree-label").getText()
                        ).trim() === "Untitled Database"
                    );
                },
                {
                    timeout: 8000,
                    timeoutMsg:
                        "Expected sidebar to highlight newly created Untitled Database",
                }
            );
            const activeDbRow = browser.$(".n-sidebar .n-tree-row.is-active");
            expect(await activeDbRow.getAttribute("aria-expanded")).toBeNull();
            await capture(modeDir, "04-new-database-table");

            await clickByText(
                ".workspace-leaf.mod-active .n-db-actions button",
                "Properties"
            );
            const propsPop = browser.$(".n-props-pop");
            await propsPop.waitForDisplayed({ timeout: 8000 });

            await propsPop.$(".n-new-prop-input").setValue("Score");
            await propsPop
                .$(".n-add-prop-bar select.n-type-select")
                .selectByAttribute("value", "number");
            await clickByText(".n-props-pop .n-add-prop-bar button", "Add");

            await propsPop.$(".n-new-prop-input").setValue("Verified");
            await propsPop
                .$(".n-add-prop-bar select.n-type-select")
                .selectByAttribute("value", "checkbox");
            await clickByText(".n-props-pop .n-add-prop-bar button", "Add");
            await browser.keys("Escape");

            await browser.waitUntil(
                async () => {
                    const headerText = await browser
                        .$(".workspace-leaf.mod-active .n-table thead")
                        .getText();
                    return (
                        headerText.includes("Score") &&
                        headerText.includes("Verified")
                    );
                },
                {
                    timeout: 10000,
                    timeoutMsg: "Expected Score and Verified columns in table",
                }
            );

            const newRowBtn = browser.$(
                ".workspace-leaf.mod-active .n-new-btn"
            );
            await browser.waitUntil(
                async () =>
                    (await browser.$$(".workspace-leaf.mod-active .n-tr")
                        .length) === 1,
                {
                    timeout: 10000,
                    timeoutMsg: "Expected starter First item row to render",
                }
            );
            await newRowBtn.click();
            await dismissOpenedRow(createdBasePath, isNotion);
            await browser.waitUntil(
                async () =>
                    (await browser.$$(".workspace-leaf.mod-active .n-tr")
                        .length) === 2,
                { timeout: 10000, timeoutMsg: "Expected second row to render" }
            );

            const rowPaths = await browser.executeObsidian(
                ({ app }, basePath: string) => {
                    const folder = basePath.slice(0, basePath.lastIndexOf("/"));
                    return app.vault
                        .getMarkdownFiles()
                        .filter((f) => f.path.startsWith(`${folder}/`))
                        .map((f) => f.path)
                        .sort();
                },
                createdBasePath
            );
            expect(rowPaths.length).toBe(2);

            const colHeaders = await browser
                .$$(".workspace-leaf.mod-active .n-table thead th")
                .getElements();
            const headerNames: string[] = [];
            for (const th of colHeaders) {
                headerNames.push((await th.getText()).trim());
            }
            const statusColIdx = headerNames.findIndex((h) =>
                h.includes("Status")
            );
            const scoreColIdx = headerNames.findIndex((h) =>
                h.includes("Score")
            );
            const verifiedColIdx = headerNames.findIndex((h) =>
                h.includes("Verified")
            );
            expect(statusColIdx).toBeGreaterThan(0);
            expect(scoreColIdx).toBeGreaterThan(0);
            expect(verifiedColIdx).toBeGreaterThan(0);

            const firstRow = browser.$$(".workspace-leaf.mod-active .n-tr")[0]!;
            const secondRow = browser.$$(
                ".workspace-leaf.mod-active .n-tr"
            )[1]!;

            const firstRowTitle = (
                await firstRow.$(".n-row-title-text").getText()
            ).trim();
            const secondRowTitle = (
                await secondRow.$(".n-row-title-text").getText()
            ).trim();
            const firstRowPath = rowPaths.find((p) =>
                p.endsWith(`/${firstRowTitle}.md`)
            )!;
            const secondRowPath = rowPaths.find((p) =>
                p.endsWith(`/${secondRowTitle}.md`)
            )!;

            async function getCellByRowTitle(rowTitle: string, colIdx: number) {
                let foundCell: WebdriverIO.Element | undefined;
                await browser.waitUntil(
                    async () => {
                        const rows = await browser
                            .$$(".workspace-leaf.mod-active .n-tr")
                            .getElements();
                        for (const row of rows) {
                            const titleEl = row.$(".n-row-title-text");
                            if (!(await titleEl.isExisting())) continue;
                            const title = (await titleEl.getText()).trim();
                            if (title === rowTitle) {
                                const cells = await row.$$("td").getElements();
                                if (cells[colIdx]) {
                                    foundCell = cells[colIdx];
                                    return true;
                                }
                            }
                        }
                        return false;
                    },
                    {
                        timeout: 8000,
                        timeoutMsg: `Row "${rowTitle}" not found in table`,
                    }
                );
                return foundCell!;
            }

            const statusCell = await getCellByRowTitle(
                firstRowTitle,
                statusColIdx
            );
            await statusCell.$(".n-cell-trigger").click();
            await clickByText(".n-opt-popover .n-opt-btn", "In progress");
            await waitForFrontmatterValue(
                firstRowPath,
                "Status",
                (v) => v === "In progress",
                "Expected Status select value to persist"
            );
            await (
                await getCellByRowTitle(firstRowTitle, statusColIdx)
            )
                .$(".n-cell-trigger")
                .click();
            await browser
                .$('.n-opt-popover button[aria-label="Edit In progress"]')
                .click();
            await clickByText(".n-opt-color-row", "Purple");
            await browser.keys("Escape");
            await browser.waitUntil(
                async () =>
                    (await getCellByRowTitle(firstRowTitle, statusColIdx))
                        .$(".pustakam-pill-purple")
                        .isDisplayed(),
                {
                    timeout: 8000,
                    timeoutMsg: "Expected In progress pill color to be purple",
                }
            );

            const firstScoreCell = await getCellByRowTitle(
                firstRowTitle,
                scoreColIdx
            );
            await firstScoreCell.$(".n-cell-trigger").click();
            const numInput1 = firstScoreCell.$(
                'input.n-cell-input[type="number"]'
            );
            await numInput1.waitForDisplayed({ timeout: 5000 });
            await numInput1.setValue("0");
            await browser.keys("Enter");
            await waitForFrontmatterValue(
                firstRowPath,
                "Score",
                (v) => v === 0,
                "Expected numeric value 0 to persist"
            );

            const secondScoreCell = await getCellByRowTitle(
                secondRowTitle,
                scoreColIdx
            );
            await secondScoreCell.$(".n-cell-trigger").click();
            const numInput2 = secondScoreCell.$(
                'input.n-cell-input[type="number"]'
            );
            await numInput2.waitForDisplayed({ timeout: 5000 });
            await numInput2.setValue("4.5");
            await browser.keys("Enter");
            await waitForFrontmatterValue(
                secondRowPath,
                "Score",
                (v) => v === 4.5,
                "Expected decimal numeric value 4.5 to persist"
            );

            const firstScoreCellAgain = await getCellByRowTitle(
                firstRowTitle,
                scoreColIdx
            );
            await firstScoreCellAgain.$(".n-cell-trigger").click();
            const numInputClear = firstScoreCellAgain.$(
                'input.n-cell-input[type="number"]'
            );
            await numInputClear.waitForDisplayed({ timeout: 5000 });
            await numInputClear.click();
            await browser.keys(["ArrowRight", "Backspace", "Delete", "Enter"]);
            await waitForFrontmatterValue(
                firstRowPath,
                "Score",
                (v) => v === "" || v === null || v === undefined,
                "Expected cleared numeric cell to persist as empty"
            );

            const verifiedCell = await getCellByRowTitle(
                secondRowTitle,
                verifiedColIdx
            );
            await verifiedCell.$('input[type="checkbox"]').click();
            await waitForFrontmatterValue(
                secondRowPath,
                "Verified",
                (v) => v === true,
                "Expected Verified checkbox to persist as true"
            );

            await capture(modeDir, "05-database-properties-and-colors");

            await clickByText(
                ".workspace-leaf.mod-active .n-view-tab",
                "Board"
            );
            await browser
                .$(".workspace-leaf.mod-active .n-board-wrap")
                .waitForDisplayed({ timeout: 8000 });
            await capture(modeDir, "06-database-board-view");

            await browser
                .$('.workspace-leaf.mod-active button[title="Add view"]')
                .click();
            await clickByText(".n-add-view-pop .n-add-view-opt", "Gallery");
            await browser
                .$(".workspace-leaf.mod-active .n-gallery-wrap")
                .waitForDisplayed({ timeout: 8000 });
            await capture(modeDir, "07-database-gallery-view");

            await browser
                .$('.workspace-leaf.mod-active button[title="Add view"]')
                .click();
            await clickByText(".n-add-view-pop .n-add-view-opt", "List");
            await browser
                .$(".workspace-leaf.mod-active .n-list-view")
                .waitForDisplayed({ timeout: 8000 });
            await capture(modeDir, "08-database-list-view");

            await clickByText(
                ".workspace-leaf.mod-active .n-view-tab",
                "Table View"
            );
            await browser
                .$(".workspace-leaf.mod-active .n-table")
                .waitForDisplayed({ timeout: 8000 });

            await browser
                .$$(".workspace-leaf.mod-active .n-tr .n-title-link")[0]!
                .click();

            if (isNotion) {
                const peekHost = browser.$(".pustakam-peek-host");
                await peekHost.waitForDisplayed({ timeout: 10000 });
                await browser.waitUntil(
                    async () =>
                        browser.execute(() => {
                            const panel = document.querySelector(
                                ".pustakam-peek-host .n-peek-panel.is-side"
                            );
                            return (
                                Boolean(panel) &&
                                getComputedStyle(panel!).opacity === "1"
                            );
                        }),
                    {
                        timeout: 5000,
                        timeoutMsg: "Expected Side peek animation to finish",
                    }
                );
                await capture(modeDir, "09-database-side-peek");

                await browser.$('button[title="Center peek"]').click();
                await browser.waitUntil(
                    async () =>
                        browser.execute(() => {
                            const panel = document.querySelector(
                                ".pustakam-peek-host .n-peek-panel.is-center"
                            );
                            return (
                                Boolean(panel) &&
                                getComputedStyle(panel!).opacity === "1"
                            );
                        }),
                    {
                        timeout: 5000,
                        timeoutMsg:
                            "Expected Center peek modal animation to finish",
                    }
                );
                const scoreJustify = await browser.execute(() => {
                    const rows = Array.from(
                        document.querySelectorAll<HTMLElement>(
                            ".pustakam-peek-host .n-prop-row"
                        )
                    );
                    for (const row of rows) {
                        const label = row
                            .querySelector<HTMLElement>(".n-prop-key-label")
                            ?.textContent?.trim();
                        if (label === "Score") {
                            const trigger =
                                row.querySelector<HTMLElement>(
                                    ".n-cell-trigger"
                                );
                            return trigger
                                ? getComputedStyle(trigger).justifyContent
                                : null;
                        }
                    }
                    return null;
                });
                expect(scoreJustify).not.toBe("flex-end");
                await capture(modeDir, "10-database-center-peek");

                await browser.$('button[title="Close peek (Esc)"]').click();
                await browser.waitUntil(
                    async () => !(await peekHost.isExisting()),
                    {
                        timeout: 5000,
                        timeoutMsg: "Expected peek drawer to close",
                    }
                );
            } else {
                await browser.waitUntil(
                    async () =>
                        browser.executeObsidian(({ app }) => {
                            let count = 0;
                            app.workspace.iterateRootLeaves(() => count++);
                            return count >= 2;
                        }),
                    {
                        timeout: 10000,
                        timeoutMsg:
                            "Expected VS Code row click to open a split tab",
                    }
                );
                expect(
                    await browser.$(".pustakam-peek-host").isExisting()
                ).toBe(false);
                await capture(modeDir, "09-database-split-tab");

                const rootCountAfterFirst = await browser.executeObsidian(
                    ({ app }) => {
                        let count = 0;
                        app.workspace.iterateRootLeaves(() => count++);
                        return count;
                    }
                );

                await browser.executeObsidian(({ app }, basePath: string) => {
                    app.workspace.iterateRootLeaves((leaf) => {
                        const file = (leaf.view as { file?: { path: string } })
                            .file;
                        if (file?.path === basePath) {
                            app.workspace.setActiveLeaf(leaf, { focus: true });
                        }
                    });
                }, createdBasePath);

                await browser
                    .$$(".workspace-leaf.mod-active .n-tr .n-title-link")[1]!
                    .click();
                await browser.waitUntil(
                    async () => (await getActiveFilePath()) === secondRowPath,
                    {
                        timeout: 8000,
                        timeoutMsg:
                            "Expected second row click to open second row in reused split",
                    }
                );
                const rootCountAfterSecond = await browser.executeObsidian(
                    ({ app }) => {
                        let count = 0;
                        app.workspace.iterateRootLeaves(() => count++);
                        return count;
                    }
                );
                expect(rootCountAfterSecond).toBe(rootCountAfterFirst);
            }
        });

        it(
            isNotion
                ? "inserts every slash command component and renders them cleanly"
                : "keeps slash commands disabled by default in VS Code theme",
            async function () {
                await closeAllRootLeaves();
                await clickByText(".n-sidebar .n-nav-item", "New page");
                await browser.waitUntil(
                    async () => Boolean(await getActiveFilePath()),
                    {
                        timeout: 10000,
                        timeoutMsg: "Expected new slash test page to open",
                    }
                );
                const slashPagePath = (await getActiveFilePath())!;
                const editor = browser.$(
                    ".workspace-leaf.mod-active .cm-content"
                );
                await editor.waitForDisplayed({ timeout: 10000 });
                await editor.click();

                if (!isNotion) {
                    await browser.keys("/h1");
                    await browser.pause(500);
                    expect(
                        await browser.$(".pustakam-slash-menu").isExisting()
                    ).toBe(false);
                    await capture(modeDir, "10-slash-disabled-default");
                    return;
                }

                await browser.keys("/");
                await browser
                    .$(".pustakam-slash-menu")
                    .waitForDisplayed({ timeout: 8000 });
                await capture(modeDir, "11-slash-menu-open");
                await browser.keys(["Escape", "Backspace"]);

                const commands: [string, string, string][] = [
                    ["h1", "Heading 1", "Slash Showcase"],
                    ["h2", "Heading 2", "Section Heading"],
                    ["h3", "Heading 3", "Subheading"],
                    ["h4", "Heading 4", "Minor Heading"],
                    ["bullet", "Bulleted list", "Bullet item"],
                    ["numbered", "Numbered list", "Numbered item"],
                    ["todo", "To-do list", "Checklist task"],
                    ["toggle", "Toggle list", ""],
                    ["quote", "Quote", "Quoted insight"],
                    ["divider", "Divider", ""],
                    ["code", "Code", "const pustakam = true;"],
                    ["table", "Table", ""],
                    ["callout", "Callout", "Note callout text"],
                    ["callout-tip", "Tip callout", "Tip callout text"],
                    [
                        "callout-warning",
                        "Warning callout",
                        "Warning callout text",
                    ],
                    ["callout-danger", "Danger callout", "Danger callout text"],
                    ["highlight", "Yellow highlight", "Highlighted phrase"],
                    ["date-today", "Today's date", ""],
                ];

                for (const [query, title, followUp] of commands) {
                    await runSlashCommand(query, title);
                    if (followUp) {
                        await browser.keys(followUp);
                    }
                }

                const todayIso = new Date().toISOString().slice(0, 10);
                await browser.waitUntil(
                    async () => {
                        const raw = await obsidianPage.read(slashPagePath);
                        return (
                            raw.includes("# Slash Showcase") &&
                            raw.includes("- [ ] Checklist task") &&
                            raw.includes("> [!toggle]-") &&
                            raw.includes("> [!danger]") &&
                            raw.includes("==Highlighted phrase==") &&
                            raw.includes(todayIso)
                        );
                    },
                    {
                        timeout: 12000,
                        timeoutMsg:
                            "Expected all slash-inserted Markdown blocks to persist",
                    }
                );

                await setActiveMarkdownMode("preview");
                await browser
                    .$(".workspace-leaf.mod-active .markdown-preview-view")
                    .waitForDisplayed({ timeout: 8000 });
                await browser.execute(() => {
                    const preview = document.querySelector(
                        ".workspace-leaf.mod-active .markdown-preview-view"
                    );
                    if (preview) {
                        preview.scrollTop = 0;
                    }
                });
                await capture(modeDir, "12-slash-components-top");

                await browser.execute(() => {
                    const preview = document.querySelector(
                        ".workspace-leaf.mod-active .markdown-preview-view"
                    );
                    if (preview) {
                        preview.scrollTop = preview.scrollHeight;
                    }
                });
                await capture(modeDir, "13-slash-components-bottom");

                await setActiveMarkdownMode("source");
                await editor.waitForDisplayed({ timeout: 8000 });

                await runSlashCommand("embed-database", "Linked database view");
                const promptInput = browser.$(".prompt input.prompt-input");
                await promptInput.waitForDisplayed({ timeout: 8000 });
                await promptInput.setValue("Roadmap");
                await browser.keys("Enter");
                await browser.waitUntil(
                    async () =>
                        (await obsidianPage.read(slashPagePath)).includes(
                            "```pustakam-db\nRoadmap/Roadmap.base\n```"
                        ),
                    {
                        timeout: 10000,
                        timeoutMsg:
                            "Expected linked Roadmap.base block to be inserted",
                    }
                );

                await runSlashCommand("subpage", "Page");
                const promotedFolder = slashPagePath.replace(/\.md$/, "");
                await browser.waitUntil(
                    async () => {
                        const files = await browser.executeObsidian(({ app }) =>
                            app.vault.getMarkdownFiles().map((f) => f.path)
                        );
                        return files.some(
                            (p) =>
                                p.startsWith(`${promotedFolder}/`) &&
                                p !== `${promotedFolder}/${promotedFolder}.md`
                        );
                    },
                    {
                        timeout: 10000,
                        timeoutMsg:
                            "Expected /subpage to promote note and create child page",
                    }
                );

                const promotedPath = `${promotedFolder}/${promotedFolder}.md`;
                await obsidianPage.openFile(promotedPath);
                await browser.waitUntil(
                    async () => (await getActiveFilePath()) === promotedPath,
                    {
                        timeout: 8000,
                        timeoutMsg: "Expected promoted parent page to open",
                    }
                );
                await setActiveMarkdownMode("preview");
                await browser
                    .$(".workspace-leaf.mod-active .markdown-preview-view")
                    .waitForDisplayed({ timeout: 8000 });
                await browser.waitUntil(
                    async () =>
                        browser
                            .$(
                                ".workspace-leaf.mod-active .pustakam-inline-db .n-tr"
                            )
                            .isExisting(),
                    {
                        timeout: 10000,
                        timeoutMsg:
                            "Expected embedded Roadmap.base rows to mount in preview",
                    }
                );
                await browser
                    .$(".workspace-leaf.mod-active .pustakam-inline-db")
                    .scrollIntoView();
                await capture(modeDir, "14-slash-subpage-and-embed");
            }
        );

        it("runs Tether Focus Read, ruler, annotations, page unlock, and local article import", async function () {
            const shotPrefix = isNotion ? 15 : 11;
            await closeAllRootLeaves();
            await setTetherEnabled(true);

            await obsidianPage.openFile("Pustakam/Tether Reading Guide.md");
            await browser.waitUntil(
                async () =>
                    (await getActiveFilePath()) ===
                    "Pustakam/Tether Reading Guide.md",
                {
                    timeout: 10000,
                    timeoutMsg: "Expected Tether Reading Guide.md to open",
                }
            );

            await browser
                .$(".workspace-leaf.mod-active .n-tether-badge")
                .waitForDisplayed({ timeout: 8000 });
            await browser
                .$(".workspace-leaf.mod-active .n-locked-badge")
                .waitForDisplayed({ timeout: 8000 });

            await browser
                .$(".workspace-leaf.mod-active .n-tether-badge")
                .click();
            await browser
                .$(".pustakam-focus-reader")
                .waitForDisplayed({ timeout: 10000 });
            await browser
                .$(".pustakam-focus-reader .fr-ruler-layer")
                .waitForDisplayed({ timeout: 8000 });
            await browser
                .$(".pustakam-focus-reader .fr-annotation")
                .waitForDisplayed({ timeout: 8000 });
            await capture(modeDir, `${shotPrefix}-tether-focus-read-ruler`);

            const rulerBtn = browser.$(
                '.pustakam-focus-reader button[aria-label="Toggle reading ruler"]'
            );
            await rulerBtn.click();
            await browser.waitUntil(
                async () =>
                    !(await browser
                        .$(".pustakam-focus-reader .fr-ruler-layer")
                        .isExisting()),
                {
                    timeout: 5000,
                    timeoutMsg: "Expected reading ruler to turn off",
                }
            );
            await rulerBtn.click();
            await browser
                .$(".pustakam-focus-reader .fr-ruler-layer")
                .waitForDisplayed({ timeout: 5000 });

            const selectedOk = await browser.execute(() => {
                const target = document.querySelector(
                    ".pustakam-focus-reader .fr-article p:nth-of-type(2)"
                );
                if (!target) return false;
                const walker = document.createTreeWalker(
                    target,
                    NodeFilter.SHOW_TEXT
                );
                const node = walker.nextNode();
                if (!node || !node.textContent || node.textContent.length < 24)
                    return false;
                const range = document.createRange();
                range.setStart(node, 0);
                range.setEnd(node, 24);
                const sel = window.getSelection();
                if (!sel) return false;
                sel.removeAllRanges();
                sel.addRange(range);
                document.dispatchEvent(new Event("selectionchange"));
                return true;
            });
            expect(selectedOk).toBe(true);

            await clickByText(
                ".fr-selection-toolbar .fr-selection-btn",
                "Comment"
            );

            const commentBox = browser.$("#fr-annotation-comment");
            await commentBox.waitForDisplayed({ timeout: 8000 });
            await commentBox.setValue(`Verified in ${modeLabel}`);
            await clickByText(".fr-annotation-actions button", "Save comment");

            await browser.waitUntil(
                async () =>
                    (await browser.$$(".fr-annotations .fr-annotation-item")
                        .length) === 2,
                {
                    timeout: 10000,
                    timeoutMsg: "Expected new Tether comment to save",
                }
            );
            await capture(
                modeDir,
                `${shotPrefix + 1}-tether-annotations-panel`
            );

            const items = await browser
                .$$(".fr-annotations .fr-annotation-item")
                .getElements();
            let clickedNew = false;
            for (const item of items) {
                if (
                    (await item.getText()).includes(`Verified in ${modeLabel}`)
                ) {
                    await item.click();
                    clickedNew = true;
                    break;
                }
            }
            expect(clickedNew).toBe(true);
            await clickByText(
                ".fr-annotation-actions button",
                "Delete annotation"
            );
            await browser.waitUntil(
                async () =>
                    (await browser.$$(".fr-annotations .fr-annotation-item")
                        .length) === 1,
                {
                    timeout: 10000,
                    timeoutMsg: "Expected created Tether annotation to delete",
                }
            );

            await browser
                .$(
                    '.pustakam-focus-reader button[aria-label="Close focus read"]'
                )
                .click();
            await browser.waitUntil(
                async () =>
                    !(await browser.$(".pustakam-focus-reader").isExisting()),
                {
                    timeout: 5000,
                    timeoutMsg: "Expected Focus Read overlay to close",
                }
            );

            await browser
                .$(".workspace-leaf.mod-active .n-locked-badge")
                .click();
            await waitForFrontmatterValue(
                "Pustakam/Tether Reading Guide.md",
                "pustakam-locked",
                (v) => v === false,
                "Expected clicking Locked badge to unlock Tether page"
            );
            if (!isNotion) {
                const tetherProps = await browser.execute(() => {
                    const visible = (key: string) => {
                        const el = document.querySelector(
                            `.workspace-leaf.mod-active .metadata-property[data-property-key="${key}"]`
                        );
                        return Boolean(
                            el && getComputedStyle(el).display !== "none"
                        );
                    };
                    return {
                        annotations: visible("tether_annotations"),
                        tether: visible("tether"),
                        locked: visible("pustakam-locked"),
                        tags: visible("tags"),
                    };
                });
                expect(tetherProps.annotations).toBe(false);
                expect(tetherProps.tether).toBe(false);
                expect(tetherProps.locked).toBe(false);
                expect(tetherProps.tags).toBe(true);
            }
            await capture(modeDir, `${shotPrefix + 2}-tether-page-unlocked`);

            await browser
                .$('.workspace-leaf.mod-active button[title="Import article"]')
                .click();
            const urlInput = browser.$("#pustakam-import-url");
            await urlInput.waitForDisplayed({ timeout: 8000 });
            await urlInput.setValue(articleServer!.url);
            await clickByText(".n-import-actions button", "Import");

            await browser
                .$(".pustakam-focus-reader")
                .waitForDisplayed({ timeout: 15000 });
            await browser.waitUntil(
                async () =>
                    (
                        await browser
                            .$(".pustakam-focus-reader .fr-title")
                            .getText()
                    ).includes("Pustakam Workspace Architecture"),
                {
                    timeout: 15000,
                    timeoutMsg:
                        "Expected imported local article to open in Focus Read",
                }
            );

            const importedPath = await browser.executeObsidian(({ app }) => {
                const file = app.vault
                    .getMarkdownFiles()
                    .find((f) =>
                        f.basename.includes("Pustakam Workspace Architecture")
                    );
                return file?.path ?? null;
            });
            expect(importedPath).toBeTruthy();
            const importedFm = await getFrontmatter(importedPath!);
            expect(importedFm.tether).toBe(true);
            expect(importedFm["pustakam-locked"]).toBe(true);

            await capture(modeDir, `${shotPrefix + 3}-tether-imported-article`);
            await browser
                .$(
                    '.pustakam-focus-reader button[aria-label="Close focus read"]'
                )
                .click();
            await browser.waitUntil(
                async () =>
                    !(await browser.$(".pustakam-focus-reader").isExisting()),
                {
                    timeout: 5000,
                    timeoutMsg:
                        "Expected Focus Read overlay to close after URL import",
                }
            );

            const guidePath = await browser.executeObsidian(({ app }) => {
                const file = app.vault
                    .getMarkdownFiles()
                    .find((f) => f.basename === "Tether Reading Guide");
                return file?.path ?? null;
            });
            expect(guidePath).toBeTruthy();
            await obsidianPage.openFile(guidePath!);
            await browser.waitUntil(
                async () => (await getActiveFilePath()) === guidePath,
                {
                    timeout: 10000,
                    timeoutMsg: "Expected Tether Reading Guide to reopen",
                }
            );

            await browser
                .$('.workspace-leaf.mod-active button[title="Import article"]')
                .click();
            await browser
                .$("#pustakam-import-url")
                .waitForDisplayed({ timeout: 8000 });
            const visibleCloseButtons = await browser.execute(() => {
                const modal = document.querySelector(
                    ".modal.pustakam-import-modal"
                );
                if (!modal) return -1;
                return Array.from(
                    modal.querySelectorAll(
                        ".modal-close-button, .modal-header-button, .n-import-close"
                    )
                ).filter((el) => getComputedStyle(el).display !== "none")
                    .length;
            });
            expect(visibleCloseButtons).toBe(1);
            await capture(modeDir, `${shotPrefix + 4}-tether-import-url-modal`);

            await clickByText(
                '.n-import-modal button[role="tab"]',
                "Manual note"
            );
            const manualTitleInput = browser.$("#pustakam-import-title");
            const manualContentInput = browser.$("#pustakam-import-content");
            await manualTitleInput.waitForDisplayed({ timeout: 8000 });
            await manualContentInput.waitForDisplayed({ timeout: 8000 });
            await manualTitleInput.setValue("Manual Field Notes");
            await manualContentInput.setValue(
                "## Key idea\n\nManual notes support **Markdown** and plain text.\n\nSecond paragraph for Focus Read."
            );
            await capture(
                modeDir,
                `${shotPrefix + 5}-tether-manual-note-modal`
            );

            await clickByText(".n-import-actions button", "Add note");
            await browser
                .$(".pustakam-focus-reader")
                .waitForDisplayed({ timeout: 15000 });
            await browser.waitUntil(
                async () =>
                    (
                        await browser
                            .$(".pustakam-focus-reader .fr-title")
                            .getText()
                    ).includes("Manual Field Notes"),
                {
                    timeout: 15000,
                    timeoutMsg:
                        "Expected created manual note to open in Focus Read",
                }
            );
            await browser.waitUntil(
                async () =>
                    (
                        await browser
                            .$(".pustakam-focus-reader .fr-article")
                            .getText()
                    ).includes("Manual notes support Markdown and plain text."),
                {
                    timeout: 10000,
                    timeoutMsg:
                        "Expected manual note body to render in Focus Read",
                }
            );

            const manualSubpagePath = await browser.executeObsidian(
                ({ app }) => {
                    const file = app.vault
                        .getMarkdownFiles()
                        .find((f) => f.basename === "Manual Field Notes");
                    return file?.path ?? null;
                }
            );
            expect(manualSubpagePath).toBeTruthy();
            const manualFm = await getFrontmatter(manualSubpagePath!);
            expect(manualFm.tether).toBe(true);
            expect(manualFm["pustakam-locked"]).toBe(true);
            expect(await obsidianPage.read(guidePath!)).toContain(
                "[[Manual Field Notes]]"
            );

            await capture(
                modeDir,
                `${shotPrefix + 6}-tether-manual-note-focus-read`
            );
            await browser
                .$(
                    '.pustakam-focus-reader button[aria-label="Close focus read"]'
                )
                .click();
            await browser.waitUntil(
                async () =>
                    !(await browser.$(".pustakam-focus-reader").isExisting()),
                {
                    timeout: 5000,
                    timeoutMsg:
                        "Expected Focus Read overlay to close after manual subpage",
                }
            );

            await obsidianPage.openFile(guidePath!);
            await browser.waitUntil(
                async () => (await getActiveFilePath()) === guidePath,
                {
                    timeout: 10000,
                    timeoutMsg:
                        "Expected Tether Reading Guide to reopen for same-page manual append",
                }
            );
            await browser.executeObsidian(({ app }) => {
                (
                    app as unknown as {
                        commands: {
                            executeCommandById: (id: string) => void;
                        };
                    }
                ).commands.executeCommandById(
                    "pustakam:add-manual-tether-note"
                );
            });

            const samePageContentInput = browser.$("#pustakam-import-content");
            await samePageContentInput.waitForDisplayed({ timeout: 8000 });
            await clickByText(
                '.n-import-modal button[role="radio"]',
                "Same page"
            );
            await browser
                .$("#pustakam-import-title")
                .setValue("Appended Summary");
            await samePageContentInput.setValue(
                "Appended manual plain text note on the existing page."
            );
            await clickByText(".n-import-actions button", "Add note");

            await browser
                .$(".pustakam-focus-reader")
                .waitForDisplayed({ timeout: 15000 });
            await browser.waitUntil(
                async () =>
                    (
                        await browser
                            .$(".pustakam-focus-reader .fr-article")
                            .getText()
                    ).includes(
                        "Appended manual plain text note on the existing page."
                    ),
                {
                    timeout: 10000,
                    timeoutMsg:
                        "Expected appended manual note text in Focus Read",
                }
            );
            const guideAfterAppend = await obsidianPage.read(guidePath!);
            expect(guideAfterAppend).toContain("# Appended Summary");
            expect(guideAfterAppend).toContain(
                "Appended manual plain text note on the existing page."
            );
            const guideFm = await getFrontmatter(guidePath!);
            expect(guideFm.tether).toBe(true);
            expect(guideFm["pustakam-locked"]).toBe(false);

            await browser
                .$(
                    '.pustakam-focus-reader button[aria-label="Close focus read"]'
                )
                .click();
            await browser.waitUntil(
                async () =>
                    !(await browser.$(".pustakam-focus-reader").isExisting()),
                {
                    timeout: 5000,
                    timeoutMsg:
                        "Expected Focus Read overlay to close after same-page append",
                }
            );
            await browser.execute(() => {
                const scroller = document.querySelector(
                    ".workspace-leaf.mod-active .cm-scroller, .workspace-leaf.mod-active .markdown-preview-view"
                );
                if (scroller) {
                    scroller.scrollTop = scroller.scrollHeight;
                }
            });
            await capture(
                modeDir,
                `${shotPrefix + 7}-tether-manual-note-same-page`
            );
        });
    });
}

import * as fs from "node:fs";
import * as path from "node:path";
import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

type ThemeId = "notion" | "vscode";
type ColorScheme = "light" | "dark";

interface PustakamRuntimePlugin {
    settings: {
        theme: ThemeId;
        enablePustakamTheme: boolean;
        enableTether: boolean;
        slashCommandsByTheme: Partial<Record<ThemeId, boolean>>;
        enableSlashCommands: boolean;
    };
    saveSettings: (notifyUi?: boolean) => Promise<void>;
    applyThemeSettings: () => void;
}

const MOBILE_ARTIFACTS_ROOT = path.resolve(
    import.meta.dirname,
    "../../../artifacts/mobile"
);

async function capture(dir: string, name: string): Promise<string> {
    await browser.execute(
        () =>
            new Promise<void>((resolve) =>
                requestAnimationFrame(() =>
                    requestAnimationFrame(() => resolve())
                )
            )
    );
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${name}.png`);
    await browser.saveScreenshot(filePath);
    expect(fs.statSync(filePath).size).toBeGreaterThan(0);
    return filePath;
}

async function installErrorTracker(): Promise<void> {
    await browser.execute(() => {
        const win = window as unknown as {
            __pustakamMobileErrors?: string[];
            __pustakamMobileErrorTrackerInstalled?: boolean;
        };
        win.__pustakamMobileErrors = [];
        if (win.__pustakamMobileErrorTrackerInstalled) return;
        win.__pustakamMobileErrorTrackerInstalled = true;
        window.addEventListener("error", (event) => {
            win.__pustakamMobileErrors?.push(`error: ${event.message}`);
        });
        window.addEventListener("unhandledrejection", (event) => {
            const reason =
                event.reason instanceof Error
                    ? event.reason.message
                    : String(event.reason);
            win.__pustakamMobileErrors?.push(`unhandledrejection: ${reason}`);
        });
    });
}

async function readTrackedErrors(): Promise<string[]> {
    return browser.execute(() => {
        const win = window as unknown as { __pustakamMobileErrors?: string[] };
        return [...(win.__pustakamMobileErrors ?? [])];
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

async function runCommand(commandId: string): Promise<void> {
    await browser.executeObsidian(({ app }, id: string) => {
        (
            app as unknown as {
                commands: { executeCommandById: (cmd: string) => void };
            }
        ).commands.executeCommandById(id);
    }, commandId);
}

async function waitForModalSettled(): Promise<void> {
    let lastTop: number | null = null;
    await browser.waitUntil(
        async () => {
            const top = await browser.execute(() => {
                const modal = document.querySelector<HTMLElement>(
                    ".modal.pustakam-import-modal"
                );
                if (!modal) return null;
                return Math.round(modal.getBoundingClientRect().top);
            });
            if (top === null) return false;
            const settled = lastTop !== null && Math.abs(top - lastTop) <= 1;
            lastTop = top;
            return settled;
        },
        {
            timeout: 8000,
            interval: 100,
            timeoutMsg: "Expected mobile import modal animation to settle",
        }
    );
}

async function configureMobileTheme(
    theme: ThemeId,
    scheme: ColorScheme
): Promise<void> {
    await browser.waitUntil(
        async () =>
            browser.executeObsidian(({ plugins }) => Boolean(plugins.pustakam)),
        {
            timeout: 15000,
            timeoutMsg: "Expected Pustakam plugin to mount in mobile emulation",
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
            plugin.settings.enableTether = true;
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
                    document.body.classList.contains("is-mobile") &&
                    document.body.classList.contains("pustakam-theme") &&
                    document.body.classList.contains(`pustakam-theme-${t}`) &&
                    document.body.classList.contains(`theme-${s}`),
                theme,
                scheme
            ),
        {
            timeout: 10000,
            timeoutMsg: `Expected mobile theme classes for ${theme} ${scheme}`,
        }
    );
}

function registerMobileSuite(theme: ThemeId, scheme: ColorScheme): void {
    const modeLabel = `${theme}-${scheme}`;
    const modeDir = path.join(MOBILE_ARTIFACTS_ROOT, modeLabel);

    describe(`Pustakam mobile emulation (${theme} ${scheme})`, function () {
        before(async function () {
            fs.rmSync(modeDir, { recursive: true, force: true });
            fs.mkdirSync(modeDir, { recursive: true });
            await obsidianPage.resetVault();
            await installErrorTracker();
            await configureMobileTheme(theme, scheme);
        });

        after(async function () {
            const errors = await readTrackedErrors();
            expect(errors).toEqual([]);
        });

        it("loads in mobile phone mode and renders page, sidebar drawer, and database", async function () {
            const platform = await browser.executeObsidian(({ obsidian }) => ({
                isMobile: obsidian.Platform.isMobile,
                isPhone: obsidian.Platform.isPhone,
                width: window.innerWidth,
                height: window.innerHeight,
            }));
            expect(platform.isMobile).toBe(true);
            expect(platform.isPhone).toBe(true);
            expect(platform.width).toBeLessThanOrEqual(450);

            await obsidianPage.openFile("Pustakam/Pustakam.md");
            await browser.waitUntil(
                async () =>
                    (await browser.executeObsidian(
                        ({ app }) => app.workspace.getActiveFile()?.path ?? null
                    )) === "Pustakam/Pustakam.md",
                { timeout: 10000, timeoutMsg: "Expected Pustakam.md to open" }
            );
            await capture(modeDir, "01-home-page");

            await runCommand("pustakam:open-sidebar");
            await browser.$(".n-sidebar").waitForDisplayed({ timeout: 8000 });
            await capture(modeDir, "02-sidebar-drawer");
            await browser.executeObsidian(({ app }) => {
                app.workspace.leftSplit.collapse();
            });

            await obsidianPage.openFile("Features/Features.base");
            await browser
                .$(".workspace-leaf.mod-active .n-db-shell")
                .waitForDisplayed({ timeout: 15000 });
            await capture(modeDir, "03-database-table");

            await clickByText(
                ".workspace-leaf.mod-active .n-view-tab",
                "Showcase"
            );
            await browser
                .$(".workspace-leaf.mod-active .n-gallery-wrap")
                .waitForDisplayed({ timeout: 8000 });

            await clickByText(
                ".workspace-leaf.mod-active .n-view-tab",
                "Compact List"
            );
            await browser
                .$(".workspace-leaf.mod-active .n-list-view")
                .waitForDisplayed({ timeout: 8000 });
        });

        it("runs Tether Focus Read, annotations overlay, and manual note subpage plus same-page append", async function () {
            await obsidianPage.openFile("Pustakam/Tether Reading Guide.md");
            await browser.waitUntil(
                async () =>
                    (await browser.executeObsidian(
                        ({ app }) => app.workspace.getActiveFile()?.path ?? null
                    )) === "Pustakam/Tether Reading Guide.md",
                {
                    timeout: 10000,
                    timeoutMsg: "Expected Tether Reading Guide.md to open",
                }
            );

            await runCommand("pustakam:open-focus-read");
            await browser
                .$(".pustakam-focus-reader")
                .waitForDisplayed({ timeout: 10000 });
            await browser
                .$(".pustakam-focus-reader .fr-ruler-layer")
                .waitForDisplayed({ timeout: 8000 });
            await capture(modeDir, "04-tether-focus-read");

            await browser
                .$(
                    '.pustakam-focus-reader button[aria-label="Toggle annotations"]'
                )
                .click();
            await browser
                .$(".pustakam-focus-reader .fr-annotations")
                .waitForDisplayed({ timeout: 8000 });
            await capture(modeDir, "05-tether-annotations");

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
                    timeoutMsg: "Expected Focus Read to close on mobile",
                }
            );

            await runCommand("pustakam:add-manual-tether-note");
            const titleInput = browser.$("#pustakam-import-title");
            const contentInput = browser.$("#pustakam-import-content");
            await titleInput.waitForDisplayed({ timeout: 8000 });
            await contentInput.waitForDisplayed({ timeout: 8000 });
            await waitForModalSettled();

            const modalMetrics = await browser.execute(() => {
                const modal = document.querySelector<HTMLElement>(
                    ".modal.pustakam-import-modal"
                );
                if (!modal) return null;
                const rect = modal.getBoundingClientRect();
                const closeButtons = Array.from(
                    modal.querySelectorAll(
                        ".modal-close-button, .modal-header-button, .n-import-close"
                    )
                ).filter((el) => getComputedStyle(el).display !== "none");
                return {
                    left: rect.left,
                    right: rect.right,
                    viewportWidth: window.innerWidth,
                    visibleCloseButtons: closeButtons.length,
                };
            });
            expect(modalMetrics).not.toBeNull();
            expect(modalMetrics!.visibleCloseButtons).toBe(1);
            expect(modalMetrics!.left).toBeGreaterThanOrEqual(-1);
            expect(modalMetrics!.right).toBeLessThanOrEqual(
                modalMetrics!.viewportWidth + 1
            );

            await titleInput.setValue("Mobile Field Notes");
            await contentInput.setValue(
                "## Mobile note\n\nManual Markdown note tested at phone width."
            );
            await capture(modeDir, "06-tether-manual-note-modal");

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
                    ).includes("Mobile Field Notes"),
                {
                    timeout: 15000,
                    timeoutMsg:
                        "Expected created mobile manual note in Focus Read",
                }
            );
            await capture(modeDir, "07-tether-manual-note-focus-read");

            const subpagePath = await browser.executeObsidian(({ app }) => {
                const file = app.vault
                    .getMarkdownFiles()
                    .find((f) => f.basename === "Mobile Field Notes");
                return file?.path ?? null;
            });
            expect(subpagePath).toBeTruthy();
            const subpageFm = await getFrontmatter(subpagePath!);
            expect(subpageFm.tether).toBe(true);
            expect(subpageFm["pustakam-locked"]).toBe(true);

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
                    timeoutMsg: "Expected Focus Read to close after subpage",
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
                async () =>
                    (await browser.executeObsidian(
                        ({ app }) => app.workspace.getActiveFile()?.path ?? null
                    )) === guidePath,
                { timeout: 10000, timeoutMsg: "Expected guide to reopen" }
            );

            await browser.executeObsidian(
                async ({ app, obsidian }, p: string) => {
                    const file = app.vault.getAbstractFileByPath(p);
                    if (!(file instanceof obsidian.TFile)) return;
                    await app.fileManager.processFrontMatter(
                        file,
                        (fm: Record<string, unknown>) => {
                            fm["pustakam-locked"] = false;
                        }
                    );
                },
                guidePath!
            );

            await runCommand("pustakam:add-manual-tether-note");
            await browser
                .$("#pustakam-import-content")
                .waitForDisplayed({ timeout: 8000 });
            await waitForModalSettled();
            await clickByText(
                '.n-import-modal button[role="radio"]',
                "Same page"
            );
            await browser.waitUntil(
                async () =>
                    (
                        await browser
                            .$(
                                '.n-import-modal button[role="radio"][aria-checked="true"]'
                            )
                            .getText()
                    )
                        .trim()
                        .includes("Same page"),
                {
                    timeout: 5000,
                    timeoutMsg: "Expected Same page radio option to be active",
                }
            );
            await browser.$("#pustakam-import-title").setValue("Mobile Append");
            await browser
                .$("#pustakam-import-content")
                .setValue("Plain text appended on mobile.");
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
                    ).includes("Plain text appended on mobile."),
                {
                    timeout: 10000,
                    timeoutMsg:
                        "Expected appended mobile text to appear in Focus Read",
                }
            );
            const guideFm = await getFrontmatter(guidePath!);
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
                        "Expected Focus Read to close after mobile same-page append",
                }
            );
        });
    });
}

registerMobileSuite("notion", "light");
registerMobileSuite("vscode", "dark");

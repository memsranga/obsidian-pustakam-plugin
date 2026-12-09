// @vitest-environment happy-dom

import { TFile, type WorkspaceLeaf } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "src/constants";
import PustakamPlugin from "src/main";
import { PustakamSettingTab } from "src/setting/settings";
import type { PustakamSettings } from "src/types";
import { PluginReactiveState } from "src/ui/state/pluginState";

vi.mock("obsidian", async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    Plugin: class {},
    PluginSettingTab: class {
        constructor(public app: unknown) {}
    },
    EditorSuggest: class {},
    FuzzySuggestModal: class {},
    Modal: class {},
    ItemView: class {},
    FileView: class {},
    MarkdownRenderChild: class {},
    MarkdownView: class {},
}));

function createPlugin(saved: Partial<PustakamSettings> | null): PustakamPlugin {
    return Object.assign(Object.create(PustakamPlugin.prototype), {
        uiState: new PluginReactiveState(),
        loadData: vi.fn().mockResolvedValue(saved),
        saveData: vi.fn().mockResolvedValue(undefined),
        registerThemedDocument: vi.fn(),
    }) as PustakamPlugin;
}

describe("legacy slash-command settings", () => {
    it.each([
        { enableSlashCommands: false },
        { theme: "notion" as const, enableSlashCommands: false },
    ])("preserves a disabled Notion preference: %j", async (saved) => {
        const plugin = createPlugin(saved);
        await plugin.loadSettings();
        expect(plugin.settings.slashCommandsByTheme).toEqual({ notion: false });
        expect(plugin.isSlashCommandsEnabled()).toBe(false);
        plugin.settings.theme = "vscode";
        expect(plugin.isSlashCommandsEnabled()).toBe(false);
    });

    it("keeps independent overrides and the global preference when theming is off", async () => {
        const saved = {
            enableSlashCommands: false,
            slashCommandsByTheme: { notion: true, vscode: true },
        };
        const plugin = createPlugin(saved);
        await plugin.loadSettings();
        expect(plugin.isSlashCommandsEnabled()).toBe(true);
        plugin.settings.theme = "vscode";
        expect(plugin.isSlashCommandsEnabled()).toBe(true);
        plugin.settings.enablePustakamTheme = false;
        expect(plugin.isSlashCommandsEnabled()).toBe(false);
        expect(plugin.settings.slashCommandsByTheme).not.toBe(
            saved.slashCommandsByTheme
        );
    });

    it("uses theme defaults for a fresh install and a legacy VS Code preference", async () => {
        const plugin = createPlugin(null);
        await plugin.loadSettings();
        expect(plugin.isSlashCommandsEnabled()).toBe(true);
        const vscode = createPlugin({
            theme: "vscode",
            enableSlashCommands: true,
        });
        await vscode.loadSettings();
        expect(vscode.settings.slashCommandsByTheme).toEqual({});
        expect(vscode.isSlashCommandsEnabled()).toBe(false);
    });
});

describe("theme setting controls", () => {
    it("saves independent slash overrides through controls and reloads them", async () => {
        const plugin = createPlugin(null);
        await plugin.loadSettings();
        const saved: PustakamSettings[] = [];
        Object.assign(plugin, {
            saveData: vi.fn(async (settings: PustakamSettings) => {
                saved.push(structuredClone(settings));
            }),
            applyThemeSettings: vi.fn(),
            refreshAllViews: vi.fn(),
        });
        const tab = new PustakamSettingTab({} as PustakamPlugin["app"], plugin);
        tab.update = vi.fn();
        await tab.setControlValue("enableSlashCommands", false);
        expect(tab.getControlValue("enableSlashCommands")).toBe(false);
        await tab.setControlValue("theme", "vscode");
        await tab.setControlValue("enableSlashCommands", true);
        expect(tab.getControlValue("enableSlashCommands")).toBe(true);
        await tab.setControlValue("enablePustakamTheme", false);
        await tab.setControlValue("enableSlashCommands", false);

        const reloaded = createPlugin(saved.at(-1) ?? null);
        await reloaded.loadSettings();
        expect(reloaded.isSlashCommandsEnabled()).toBe(false);
        expect(reloaded.settings.slashCommandsByTheme).toEqual({
            notion: false,
            vscode: true,
        });
        reloaded.settings.enablePustakamTheme = true;
        expect(reloaded.isSlashCommandsEnabled()).toBe(true);
        reloaded.settings.theme = "notion";
        expect(reloaded.isSlashCommandsEnabled()).toBe(false);
    });

    it("hides forced layout controls in VS Code and restores Notion controls", async () => {
        const plugin = createPlugin({ theme: "vscode" });
        await plugin.loadSettings();
        const tab = new PustakamSettingTab(
            { vault: { configDir: ".obsidian" } } as PustakamPlugin["app"],
            plugin
        );
        const definitions = tab.getSettingDefinitions();
        const controls = definitions.flatMap((item) =>
            "items" in item ? item.items : [item]
        );
        for (const name of [
            "Show page header",
            "Show page properties by default",
            "Show child subpage links",
            "Full width by default",
            "Standard page width (px)",
            "Hide Obsidian left ribbon",
        ]) {
            const control = controls.find(
                (item) => item && "name" in item && item.name === name
            )!;
            expect(
                "visible" in control &&
                    typeof control.visible === "function" &&
                    control.visible()
            ).toBe(false);
        }
        plugin.settings.theme = "notion";
        for (const name of [
            "Show page header",
            "Show page properties by default",
            "Show child subpage links",
            "Full width by default",
        ]) {
            const control = controls.find(
                (item) => item && "name" in item && item.name === name
            )!;
            expect(
                "visible" in control &&
                    typeof control.visible === "function" &&
                    control.visible()
            ).toBe(true);
        }
    });
});

describe("opening files in a reused leaf", () => {
    it.each(["md", "base"])(
        "clears the previous peek before opening a %s file",
        async (extension) => {
            const plugin = createPlugin(null);
            const closeForLeaf = vi.fn();
            const openFile = vi.fn();
            const setViewState = vi.fn();
            const leaf = { openFile, setViewState } as unknown as WorkspaceLeaf;
            const file = Object.assign(new TFile(), {
                path: `Theme QA.${extension}`,
                extension,
            });
            const refreshSidebar = vi.fn();
            Object.assign(plugin, {
                app: {
                    workspace: {
                        setActiveLeaf: vi.fn(),
                        getLeavesOfType: vi.fn(() => []),
                    },
                },
                sidePeekManager: { closeForLeaf },
                refreshSidebar,
                settings: { ...DEFAULT_SETTINGS },
            });
            await plugin.openFileInLeaf(leaf, file);
            expect(closeForLeaf).toHaveBeenCalledWith(leaf);
            const open = extension === "md" ? openFile : setViewState;
            expect(open).toHaveBeenCalledOnce();
            expect(closeForLeaf.mock.invocationCallOrder[0]).toBeLessThan(
                open.mock.invocationCallOrder[0]!
            );
            expect(plugin.settings.recentPaths[0]).toBe(file.path);
            expect(refreshSidebar).toHaveBeenCalledOnce();
        }
    );

    it("deduplicates tracked paths when a rename collides with an existing entry", async () => {
        const plugin = createPlugin(null);
        plugin.settings = {
            ...DEFAULT_SETTINGS,
            recentPaths: ["Guide.md", "Guide/Guide.md", "Other.md"],
            favorites: ["Guide.md", "Guide/Guide.md"],
            expandedPaths: ["Guide.md", "Guide/Guide.md"],
        };

        await plugin.migrateTrackedPath("Guide.md", "Guide/Guide.md");

        expect(plugin.settings.recentPaths).toEqual([
            "Guide/Guide.md",
            "Other.md",
        ]);
        expect(plugin.settings.favorites).toEqual(["Guide/Guide.md"]);
        expect(plugin.settings.expandedPaths).toEqual(["Guide/Guide.md"]);
    });
});

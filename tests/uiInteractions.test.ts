// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync, mount, tick, unmount } from "svelte";
import { TFile, type WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS } from "src/constants";
import { createEmbeddedLiveEditor } from "src/editor/liveEditor";
import type PustakamPlugin from "src/main";
import { getThemeDescriptor } from "src/themes/themeRegistry";
import type {
    DatabaseViewConfig,
    FilterGroup,
    PageFont,
    PillColorName,
    PustakamSettings,
    ResolvedPropertyColumn,
    SortRule,
} from "src/types";
import OptionPicker from "src/ui/components/OptionPicker.svelte";
import { closeAllPopovers } from "src/ui/components/popoverManager";
import CellEditor from "src/ui/database/CellEditor.svelte";
import DatabaseHeader from "src/ui/database/DatabaseHeader.svelte";
import DatabaseToolbar from "src/ui/database/DatabaseToolbar.svelte";
import FilterBar from "src/ui/database/FilterBar.svelte";
import TableView from "src/ui/database/TableView.svelte";
import { SidePeekManager } from "src/ui/drawers/sidePeekManager";
import ImportArticleContent from "src/ui/modals/ImportArticleContent.svelte";
import MarkdownTopBar from "src/ui/page/MarkdownTopBar.svelte";
import TopBar from "src/ui/page/TopBar.svelte";
import CoverPickerPopover from "src/ui/popups/CoverPickerPopover.svelte";
import IconPickerPopover from "src/ui/popups/IconPickerPopover.svelte";
import { PluginReactiveState } from "src/ui/state/pluginState";

vi.mock("obsidian", async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    MarkdownView: class {},
}));
vi.mock("src/editor/liveEditor", () => ({
    createEmbeddedLiveEditor: vi.fn(),
}));

const mountedComponents: Record<string, unknown>[] = [];
let host: HTMLDivElement;

function mountComponent<P extends Record<string, unknown>>(
    component: unknown,
    props: P
): Record<string, unknown> {
    const instance = mount(component as never, {
        target: host,
        props: props as never,
    });
    mountedComponents.push(instance);
    flushSync();
    return instance;
}

beforeEach(() => {
    (globalThis as unknown as { activeDocument: Document }).activeDocument =
        document;
    host = document.createElement("div");
    document.body.appendChild(host);
});

afterEach(() => {
    closeAllPopovers();
    while (mountedComponents.length > 0) {
        const inst = mountedComponents.pop();
        if (inst) void unmount(inst);
    }
    host.remove();
    document.body.innerHTML = "";
});

function realClick(el: HTMLElement): void {
    el.dispatchEvent(
        new Event("pointerdown", { bubbles: true, composed: true })
    );
    el.click();
    flushSync();
}

function clickButtonByText(root: ParentNode, text: string): HTMLButtonElement {
    const buttons = Array.from(root.querySelectorAll("button"));
    const match = buttons.find((btn) =>
        btn.textContent?.replace(/\s+/g, " ").trim().includes(text)
    );
    if (!match) {
        throw new Error(`Button containing "${text}" not found`);
    }
    realClick(match);
    return match;
}

describe("peek teardown on theme switching", () => {
    it("saves dirty editor text with the latest frontmatter before destroying the drawer", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const scheduleTimer = vi.spyOn(globalThis, "setTimeout");
        const cancelTimer = vi.spyOn(globalThis, "clearTimeout");
        const root = {};
        host.classList.add("workspace-leaf");
        Object.assign(host, {
            addClass: (name: string) => host.classList.add(name),
            removeClass: (name: string) => host.classList.remove(name),
            createDiv: ({ cls }: { cls: string }) => {
                const child = document.createElement("div");
                child.className = cls;
                host.append(child);
                return child;
            },
        });
        const leaf = {
            getRoot: () => root,
            view: { containerEl: host },
        } as unknown as WorkspaceLeaf;
        const file = Object.assign(new TFile(), {
            path: "Peek.md",
            basename: "Peek",
            stat: { mtime: 0 },
        });
        let content = "---\nlabel: initial\n---\nOriginal body\n";
        const modify = vi.fn(async (_file: TFile, next: string) => {
            content = next;
        });
        const editorEl = document.createElement("textarea");
        const destroy = vi.fn(() => {
            editorEl.value = "";
        });
        vi.mocked(createEmbeddedLiveEditor).mockImplementation(
            (_app, container, _file, body, onChange) => {
                editorEl.value = body;
                editorEl.oninput = () => onChange(editorEl.value);
                container.append(editorEl);
                return {
                    el: editorEl,
                    getValue: () => editorEl.value,
                    setValue: (text) => {
                        editorEl.value = text;
                    },
                    setReadOnly: vi.fn(),
                    focus: vi.fn(),
                    destroy,
                };
            }
        );
        const settings = { ...DEFAULT_SETTINGS, showPageHeader: false };
        const plugin = {
            settings,
            uiState: new PluginReactiveState(),
            supportsPeekDrawers: () =>
                getThemeDescriptor(settings.theme).supportsPeekDrawers,
            isFavorite: () => false,
            frontmatterHistory: { recordBodyEdit: vi.fn() },
            folderNoteService: { getChildPages: () => [] },
            databaseService: {
                loadVaultTypes: async () => ({}),
                findBaseForFile: async () => null,
            },
            app: {
                workspace: {
                    rootSplit: root,
                    iterateAllLeaves: (cb: (leaf: WorkspaceLeaf) => void) =>
                        cb(leaf),
                },
                metadataCache: { getFileCache: () => ({ frontmatter: {} }) },
                vault: { read: async () => content, modify },
            },
        };
        const manager = new SidePeekManager(
            plugin as unknown as PustakamPlugin
        );
        try {
            await manager.openFile(file, "side", leaf);
            flushSync();
            await tick();
            await tick();
            expect(createEmbeddedLiveEditor).toHaveBeenCalledOnce();
            editorEl.value = "Edited body\n";
            editorEl.dispatchEvent(new Event("input", { bubbles: true }));
            const saveTimerIndex = scheduleTimer.mock.calls.findIndex(
                ([, delay]) => delay === 300
            );
            const saveTimer: unknown =
                scheduleTimer.mock.results[saveTimerIndex]?.value;
            expect(saveTimer).toBeDefined();
            content = "---\nlabel: latest\n---\nOriginal body\n";
            settings.theme = "vscode";
            manager.syncSettings();
            flushSync();
            await tick();
            await tick();

            expect(content).toBe("---\nlabel: latest\n---\nEdited body\n");
            expect(modify).toHaveBeenCalledOnce();
            expect(destroy).toHaveBeenCalledOnce();
            expect(host.querySelector(".pustakam-peek-host")).toBeNull();
            expect(host.classList.contains("pustakam-leaf-has-peek")).toBe(
                false
            );
            expect(cancelTimer).toHaveBeenCalledWith(saveTimer);
            await vi.advanceTimersByTimeAsync(300);
            expect(modify).toHaveBeenCalledOnce();
        } finally {
            manager.close();
            scheduleTimer.mockRestore();
            cancelTimer.mockRestore();
            vi.useRealTimers();
            vi.mocked(createEmbeddedLiveEditor).mockReset();
        }
    });
});

describe("TopBar and PageStylePopover interactions (items 1, 2, 3, 4)", () => {
    it("updates peek availability when switching themes without hiding Tether or unlock actions", () => {
        const file = Object.assign(new TFile(), {
            path: "Article.md",
            basename: "Article",
            extension: "md",
        });
        const leaf = { view: {} } as WorkspaceLeaf;
        const settings: PustakamSettings = {
            ...DEFAULT_SETTINGS,
            theme: "vscode",
            enableTether: true,
        };
        const plugin = {
            settings,
            uiState: new PluginReactiveState(),
            app: {
                metadataCache: {
                    getFileCache: () => ({
                        frontmatter: { "pustakam-locked": true },
                    }),
                },
            },
            folderNoteService: { getBreadcrumbs: () => [] },
            isFavorite: () => false,
            supportsPeekDrawers: () =>
                !settings.enablePustakamTheme ||
                getThemeDescriptor(settings.theme).supportsPeekDrawers,
            focusReaderManager: { openFile: vi.fn() },
            sidePeekManager: { openFile: vi.fn() },
            openImportArticle: vi.fn(),
        };
        mountComponent(MarkdownTopBar, {
            plugin: plugin as unknown as PustakamPlugin,
            file,
            leaf,
            onUpdatePageSetting: vi.fn(),
        });

        expect(host.querySelector('[title="Open in side peek"]')).toBeNull();
        realClick(
            host.querySelector<HTMLButtonElement>(
                '[title="Page style & options"]'
            )!
        );
        let popover = document.body.querySelector("[data-pustakam-popover]")!;
        expect(popover.textContent).not.toContain("Full width");
        expect(popover.textContent).not.toContain("Show properties");
        clickButtonByText(popover, "Small text");
        document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
        flushSync();
        expect(
            host.querySelector('[aria-label="Unlock to edit"]')
        ).not.toBeNull();
        realClick(
            host.querySelector<HTMLButtonElement>('[title="Focus read"]')!
        );
        expect(plugin.focusReaderManager.openFile).toHaveBeenCalledWith(
            file,
            leaf
        );
        realClick(
            host.querySelector<HTMLButtonElement>('[title="Import article"]')!
        );
        expect(plugin.openImportArticle).toHaveBeenCalledWith({
            parentFile: file,
            defaultPlacement: "subpage",
        });

        settings.theme = "notion";
        plugin.uiState.settings.notify();
        flushSync();
        realClick(
            host.querySelector<HTMLButtonElement>(
                '[title="Page style & options"]'
            )!
        );
        popover = document.body.querySelector("[data-pustakam-popover]")!;
        expect(popover.textContent).toContain("Full width");
        expect(popover.textContent).toContain("Show properties");
        document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
        flushSync();
        realClick(
            host.querySelector<HTMLButtonElement>(
                '[title="Open in side peek"]'
            )!
        );
        expect(plugin.sidePeekManager.openFile).toHaveBeenCalledWith(
            file,
            "side",
            leaf
        );

        settings.theme = "vscode";
        settings.enablePustakamTheme = false;
        plugin.uiState.settings.notify();
        flushSync();
        expect(
            host.querySelector('[title="Open in side peek"]')
        ).not.toBeNull();
    });

    it("provides an explicit unlock action for locked pages", () => {
        const onToggleLocked = vi.fn();
        mountComponent(TopBar, {
            breadcrumbs: [],
            isFavorite: false,
            isMarkdownPage: true,
            locked: true,
            onNavigateBack: vi.fn(),
            onNavigateForward: vi.fn(),
            onOpenBreadcrumb: vi.fn(),
            onToggleFavorite: vi.fn(),
            onToggleLocked,
        });
        host.querySelector<HTMLButtonElement>(
            '[aria-label="Unlock to edit"]'
        )!.click();
        expect(onToggleLocked).toHaveBeenCalledOnce();
    });

    it("omits copy link and fires every PageStylePopover option on click", () => {
        const onFontChange = vi.fn<(font: PageFont) => void>();
        const onToggleSmallText = vi.fn();
        const onToggleFullWidth = vi.fn();
        const onToggleShowProperties = vi.fn();
        const onToggleLocked = vi.fn();
        const onAddSubpage = vi.fn();
        const onDuplicate = vi.fn();
        const onDelete = vi.fn();
        const onToggleFavorite = vi.fn();

        mountComponent(TopBar, {
            breadcrumbs: [
                {
                    id: "note.md",
                    title: "Note",
                    filePath: "note.md",
                    kind: "page",
                },
            ],
            isFavorite: false,
            isMarkdownPage: true,
            font: "default",
            smallText: false,
            fullWidth: false,
            showProperties: true,
            locked: false,
            wordCount: 42,
            lastEditedText: "just now",
            onNavigateBack: vi.fn(),
            onNavigateForward: vi.fn(),
            onOpenBreadcrumb: vi.fn(),
            onToggleFavorite,
            onFontChange,
            onToggleSmallText,
            onToggleFullWidth,
            onToggleShowProperties,
            onToggleLocked,
            onAddSubpage,
            onDuplicate,
            onDelete,
        });

        expect(host.querySelector('button[title="Copy link"]')).toBeNull();

        const starBtn = host.querySelector<HTMLButtonElement>(
            'button[title="Add to Favorites"]'
        );
        starBtn?.click();
        expect(onToggleFavorite).toHaveBeenCalledTimes(1);

        const menuBtn = host.querySelector<HTMLButtonElement>(
            'button[title="Page style & options"]'
        );
        expect(menuBtn).not.toBeNull();
        menuBtn!.click();
        flushSync();

        const popover = document.body.querySelector("[data-pustakam-popover]");
        expect(popover).not.toBeNull();

        clickButtonByText(popover!, "Serif");
        expect(onFontChange).toHaveBeenCalledWith("serif");

        clickButtonByText(popover!, "Mono");
        expect(onFontChange).toHaveBeenCalledWith("mono");

        clickButtonByText(popover!, "Small text");
        expect(onToggleSmallText).toHaveBeenCalledTimes(1);

        clickButtonByText(popover!, "Full width");
        expect(onToggleFullWidth).toHaveBeenCalledTimes(1);

        clickButtonByText(popover!, "Show properties");
        expect(onToggleShowProperties).toHaveBeenCalledTimes(1);

        clickButtonByText(popover!, "Lock page");
        expect(onToggleLocked).toHaveBeenCalledTimes(1);

        clickButtonByText(popover!, "Add subpage");
        expect(onAddSubpage).toHaveBeenCalledTimes(1);

        menuBtn!.click();
        flushSync();
        clickButtonByText(
            document.body.querySelector("[data-pustakam-popover]")!,
            "Duplicate"
        );
        expect(onDuplicate).toHaveBeenCalledTimes(1);

        menuBtn!.click();
        flushSync();
        clickButtonByText(
            document.body.querySelector("[data-pustakam-popover]")!,
            "Move to Trash"
        );
        expect(onDelete).toHaveBeenCalledTimes(1);
    });
});

describe("DatabaseToolbar popovers (items 8, 9, 10)", () => {
    const columns: ResolvedPropertyColumn[] = [
        {
            key: "file.name",
            displayName: "Name",
            type: "title",
            options: [],
            optionColors: {},
            width: 240,
            visible: true,
        },
        {
            key: "Topics",
            displayName: "Topics",
            type: "multi_select",
            options: ["AI", "Design"],
            optionColors: { AI: "blue", Design: "purple" },
            width: 180,
            visible: true,
        },
    ];

    const views: DatabaseViewConfig[] = [
        {
            id: "v1",
            type: "table",
            name: "Table View",
            order: ["file.name", "Topics"],
            hiddenProperties: [],
            sort: [],
            columnSize: {},
            cardSize: "medium",
            cardPreview: "content",
            filter: { conjunction: "and", rules: [] },
        },
    ];

    it("opens Add View (+), Sort, and Properties popovers and executes actions", () => {
        const onAddView = vi.fn();
        const onChangeSorts = vi.fn<(next: SortRule[]) => void>();
        const onTogglePropVisibility = vi.fn();
        const onAddProperty = vi.fn();

        mountComponent(DatabaseToolbar, {
            views,
            activeViewIndex: 0,
            columns,
            activeSorts: [],
            activeFilterCount: 0,
            showFilterBar: false,
            searchQuery: "",
            onSelectView: vi.fn(),
            onRenameView: vi.fn(),
            onDeleteView: vi.fn(),
            onAddView,
            onToggleFilter: vi.fn(),
            onChangeSorts,
            onTogglePropVisibility,
            onChangePropType: vi.fn(),
            onMoveColumn: vi.fn(),
            onAddProperty,
            onSearchChange: vi.fn(),
            onCreateRow: vi.fn(),
        });

        const addViewBtn = host.querySelector<HTMLButtonElement>(
            'button[title="Add view"]'
        );
        addViewBtn!.click();
        flushSync();
        clickButtonByText(
            document.body.querySelector("[data-pustakam-popover]")!,
            "Board"
        );
        expect(onAddView).toHaveBeenCalledWith("board");

        clickButtonByText(host, "Sort");
        clickButtonByText(
            document.body.querySelector("[data-pustakam-popover]")!,
            "Add sort"
        );
        expect(onChangeSorts).toHaveBeenCalledWith([
            { property: "file.name", direction: "ASC" },
        ]);

        clickButtonByText(host, "Properties");
        const propsPop = document.body.querySelector(
            "[data-pustakam-popover]"
        )!;
        const hideBtn = propsPop.querySelector<HTMLButtonElement>(
            'button[title="Hide property"]'
        );
        hideBtn!.click();
        expect(onTogglePropVisibility).toHaveBeenCalledWith("Topics");

        const propInput = propsPop.querySelector<HTMLInputElement>(
            'input[placeholder="New property name..."]'
        )!;
        propInput.value = "Source";
        propInput.dispatchEvent(new Event("input", { bubbles: true }));
        flushSync();
        clickButtonByText(propsPop, "Add");
        expect(onAddProperty).toHaveBeenCalledWith("Source", "select");
    });
});

describe("CellEditor numeric edits", () => {
    it.each([
        ["13", "Enter", 13],
        ["-1.5", "blur", -1.5],
        ["", "Enter", ""],
    ])("commits %j on %s", (value, action, expected) => {
        const onUpdate = vi.fn();
        const column: ResolvedPropertyColumn = {
            key: "Number",
            displayName: "Number",
            type: "number",
            options: [],
            optionColors: {},
            width: 120,
            visible: true,
        };
        mountComponent(CellEditor, { column, value: 3, onUpdate });
        realClick(host.querySelector<HTMLElement>(".n-cell-trigger")!);
        const input = host.querySelector<HTMLInputElement>("input")!;
        input.value = String(value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        flushSync();
        input.dispatchEvent(
            action === "blur"
                ? new Event("blur")
                : new KeyboardEvent("keydown", {
                      key: "Enter",
                      bubbles: true,
                  })
        );
        flushSync();
        expect(onUpdate).toHaveBeenCalledWith(expected);
    });
});

describe("OptionPicker select, create, color, rename, delete (items 11, 12)", () => {
    const column: ResolvedPropertyColumn = {
        key: "Topics",
        displayName: "Topics",
        type: "multi_select",
        options: ["AI", "Tools"],
        optionColors: { AI: "blue", Tools: "green" },
        width: 200,
        visible: true,
    };

    it("adds existing options, creates new options, and edits pill colors via nested menu", () => {
        const onUpdate = vi.fn<(next: unknown) => void>();
        const onCreateOption =
            vi.fn<(opt: string, color: PillColorName) => void>();
        const onOptionColorChange =
            vi.fn<(opt: string, color: PillColorName) => void>();
        const onRenameOption = vi.fn();
        const onDeleteOption = vi.fn();

        mountComponent(OptionPicker, {
            column,
            value: ["AI"],
            isPropertyMode: true,
            onUpdate,
            onCreateOption,
            onOptionColorChange,
            onRenameOption,
            onDeleteOption,
        });

        host.querySelector<HTMLElement>(".n-cell-trigger")!.click();
        flushSync();

        const pop = document.body.querySelector("[data-pustakam-popover]")!;
        expect(pop).not.toBeNull();

        clickButtonByText(pop, "Tools");
        expect(onUpdate).toHaveBeenCalledWith(["AI", "Tools"]);

        const searchInput =
            pop.querySelector<HTMLInputElement>("input.n-opt-search")!;
        expect(searchInput.placeholder).toBe("");
        searchInput.value = "Agents";
        searchInput.dispatchEvent(new Event("input", { bubbles: true }));
        flushSync();

        clickButtonByText(pop, "Create");
        expect(onCreateOption).toHaveBeenCalledTimes(1);
        expect(onCreateOption.mock.calls[0]?.[0]).toBe("Agents");
        expect(onUpdate).toHaveBeenLastCalledWith(["AI", "Agents"]);

        const editBtn = pop.querySelector<HTMLButtonElement>(
            'button[aria-label="Edit AI"]'
        )!;
        realClick(editBtn);

        const popovers = document.body.querySelectorAll(
            "[data-pustakam-popover]"
        );
        expect(popovers.length).toBe(2);
        const subMenu = popovers[1]!;

        clickButtonByText(subMenu, "Red");
        expect(onOptionColorChange).toHaveBeenCalledWith("AI", "red");

        const renameInput = subMenu.querySelector<HTMLInputElement>(
            'input[aria-label="Option name"]'
        )!;
        renameInput.value = "Artificial Intelligence";
        renameInput.dispatchEvent(new Event("input", { bubbles: true }));
        renameInput.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
        );
        flushSync();
        expect(onRenameOption).toHaveBeenCalledWith(
            "AI",
            "Artificial Intelligence"
        );

        clickButtonByText(subMenu, "Delete");
        expect(onDeleteOption).toHaveBeenCalledWith("Artificial Intelligence");
    });

    it("supports Enter to create options and Escape to close nested menu before parent", () => {
        const onUpdate = vi.fn<(next: unknown) => void>();
        const onCreateOption =
            vi.fn<(opt: string, color: PillColorName) => void>();

        mountComponent(OptionPicker, {
            column,
            value: [],
            isPropertyMode: true,
            onUpdate,
            onCreateOption,
            onOptionColorChange: vi.fn(),
        });

        host.querySelector<HTMLElement>(".n-cell-trigger")!.click();
        flushSync();

        const pop = document.body.querySelector("[data-pustakam-popover]")!;
        const searchInput =
            pop.querySelector<HTMLInputElement>("input.n-opt-search")!;
        expect(searchInput.placeholder).toBe("Search or create option...");
        searchInput.value = "Systems";
        searchInput.dispatchEvent(new Event("input", { bubbles: true }));
        flushSync();
        searchInput.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
        );
        flushSync();
        expect(onCreateOption).toHaveBeenCalledTimes(1);
        expect(onCreateOption.mock.calls[0]?.[0]).toBe("Systems");
        expect(onUpdate).toHaveBeenCalledWith(["Systems"]);

        pop.querySelector<HTMLButtonElement>(
            'button[aria-label="Edit AI"]'
        )!.click();
        flushSync();
        expect(
            document.body.querySelectorAll("[data-pustakam-popover]").length
        ).toBe(2);

        document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
        flushSync();
        expect(
            document.body.querySelectorAll("[data-pustakam-popover]").length
        ).toBe(1);

        document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
        flushSync();
        expect(
            document.body.querySelectorAll("[data-pustakam-popover]").length
        ).toBe(0);
    });

    it("reorders options via drag and drop", () => {
        const onReorderOptions = vi.fn<(nextOrder: string[]) => void>();
        mountComponent(OptionPicker, {
            column,
            value: [],
            isPropertyMode: true,
            onUpdate: vi.fn(),
            onReorderOptions,
        });

        host.querySelector<HTMLElement>(".n-cell-trigger")!.click();
        flushSync();

        const pop = document.body.querySelector("[data-pustakam-popover]")!;
        const rows = Array.from(
            pop.querySelectorAll<HTMLElement>(".n-opt-row")
        );
        expect(rows.length).toBe(2);

        rows[0]!.getBoundingClientRect = () => ({
            top: 100,
            bottom: 130,
            height: 30,
            left: 0,
            right: 200,
            width: 200,
            x: 0,
            y: 100,
            toJSON: () => ({}),
        });

        rows[1]!.dispatchEvent(new Event("dragstart", { bubbles: true }));
        rows[0]!.dispatchEvent(
            new MouseEvent("dragover", { bubbles: true, clientY: 105 })
        );
        rows[0]!.dispatchEvent(new Event("drop", { bubbles: true }));
        flushSync();

        expect(onReorderOptions).toHaveBeenCalledWith(["Tools", "AI"]);
    });

    it("deduplicates duplicate multi-select values without crashing", () => {
        expect(() =>
            mountComponent(OptionPicker, {
                column,
                value: ["AI", "AI", "Tools"],
                isPropertyMode: true,
                onUpdate: vi.fn(),
            })
        ).not.toThrow();

        const pills = host.querySelectorAll(".pustakam-pill");
        expect(pills.length).toBe(2);
    });
});

describe("TableView add-column popover and database TopBar menu (item 15)", () => {
    it("opens TableView + column popover and submits a new property", () => {
        const onAddProperty = vi.fn();
        mountComponent(TableView, {
            columns: [
                {
                    key: "file.name",
                    displayName: "Name",
                    type: "title",
                    options: [],
                    optionColors: {},
                    width: 240,
                    visible: true,
                },
            ],
            rows: [],
            sorts: [],
            onOpenRow: vi.fn(),
            onDeleteRow: vi.fn(),
            onUpdateCell: vi.fn(),
            onOptionColorChange: vi.fn(),
            onResizeColumn: vi.fn(),
            onQuickSort: vi.fn(),
            onAddProperty,
            onCreateRow: vi.fn(),
        });

        const addColBtn = host.querySelector<HTMLButtonElement>(
            'button[title="Add property"]'
        )!;
        addColBtn.click();
        flushSync();

        const pop = document.body.querySelector("[data-pustakam-popover]")!;
        const input = pop.querySelector<HTMLInputElement>(
            'input[placeholder="Property name..."]'
        )!;
        input.value = "Priority";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        flushSync();
        clickButtonByText(pop, "Add");
        expect(onAddProperty).toHaveBeenCalledWith("Priority", "text");
    });

    it("opens database TopBar ... menu and runs Duplicate and Move to Trash", () => {
        const onDuplicate = vi.fn();
        const onDelete = vi.fn();
        mountComponent(TopBar, {
            breadcrumbs: [
                {
                    id: "db.base",
                    title: "Bookmarks",
                    filePath: "Bookmarks.base",
                    kind: "database",
                },
            ],
            isFavorite: false,
            isMarkdownPage: false,
            onNavigateBack: vi.fn(),
            onNavigateForward: vi.fn(),
            onOpenBreadcrumb: vi.fn(),
            onToggleFavorite: vi.fn(),
            onDuplicate,
            onDelete,
        });

        const menuBtn = host.querySelector<HTMLButtonElement>(
            'button[title="Database options"]'
        )!;
        menuBtn.click();
        flushSync();
        clickButtonByText(
            document.body.querySelector("[data-pustakam-popover]")!,
            "Duplicate database"
        );
        expect(onDuplicate).toHaveBeenCalledTimes(1);

        menuBtn.click();
        flushSync();
        clickButtonByText(
            document.body.querySelector("[data-pustakam-popover]")!,
            "Move to Trash"
        );
        expect(onDelete).toHaveBeenCalledTimes(1);
    });
});

describe("FilterBar, IconPickerPopover, CoverPickerPopover (items 13, 14)", () => {
    it("adds a filter rule via FilterBar popover", () => {
        const onChange = vi.fn<(next: FilterGroup) => void>();
        mountComponent(FilterBar, {
            columns: [
                {
                    key: "Status",
                    displayName: "Status",
                    type: "select",
                    options: ["Unread", "Done"],
                    optionColors: {},
                    width: 140,
                    visible: true,
                },
            ],
            filter: { conjunction: "and", rules: [] },
            onChange,
        });

        clickButtonByText(host, "Add filter");
        clickButtonByText(
            document.body.querySelector("[data-pustakam-popover]")!,
            "Status"
        );
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange.mock.calls[0]?.[0].rules[0]?.property).toBe("Status");
    });

    it("adds a filter rule when FilterBar auto-opens via openPickerSignal", () => {
        const onChange = vi.fn<(next: FilterGroup) => void>();
        mountComponent(FilterBar, {
            columns: [
                {
                    key: "Status",
                    displayName: "Status",
                    type: "select",
                    options: ["Unread", "Done"],
                    optionColors: {},
                    width: 140,
                    visible: true,
                },
            ],
            filter: { conjunction: "and", rules: [] },
            openPickerSignal: 1,
            onChange,
        });

        const pop = document.body.querySelector("[data-pustakam-popover]")!;
        expect(pop).not.toBeNull();
        clickButtonByText(pop, "Status");
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange.mock.calls[0]?.[0].rules[0]?.property).toBe("Status");
    });

    it("opens icon and cover pickers from DatabaseHeader and selects values", () => {
        const onSelectIcon = vi.fn();
        const onSelectCover = vi.fn();
        mountComponent(DatabaseHeader, {
            title: "Bookmarks",
            icon: { kind: "emoji", value: "🔖" },
            description: "",
            inline: false,
            onSelectIcon,
            onSelectCover,
            onCommitTitle: vi.fn(),
            onCommitDescription: vi.fn(),
        });

        clickButtonByText(host, "Change icon");
        const iconPop = document.body.querySelector("[data-pustakam-popover]")!;
        expect(iconPop).not.toBeNull();
        iconPop.querySelector<HTMLButtonElement>(".n-emoji-btn")!.click();
        flushSync();
        expect(onSelectIcon).toHaveBeenCalledTimes(1);

        clickButtonByText(host, "Add cover");
        const coverPop = document.body.querySelector(
            "[data-pustakam-popover]"
        )!;
        expect(coverPop).not.toBeNull();
        coverPop.querySelector<HTMLButtonElement>(".n-swatch")!.click();
        flushSync();
        expect(onSelectCover).toHaveBeenCalledTimes(1);
    });

    it("selects an emoji in IconPickerPopover and a swatch in CoverPickerPopover", () => {
        const onSelectIcon = vi.fn();
        const onCloseIcon = vi.fn();
        mountComponent(IconPickerPopover, {
            onSelect: onSelectIcon,
            onClose: onCloseIcon,
        });
        const firstEmoji =
            host.querySelector<HTMLButtonElement>(".n-emoji-btn");
        firstEmoji!.click();
        expect(onSelectIcon).toHaveBeenCalledTimes(1);
        expect(onCloseIcon).toHaveBeenCalledTimes(1);

        const onSelectCover = vi.fn();
        const onCloseCover = vi.fn();
        mountComponent(CoverPickerPopover, {
            onSelect: onSelectCover,
            onClose: onCloseCover,
        });
        const firstSwatch = host.querySelector<HTMLButtonElement>(".n-swatch");
        firstSwatch!.click();
        expect(onSelectCover).toHaveBeenCalledTimes(1);
        expect(onCloseCover).toHaveBeenCalledTimes(1);
    });

    it("notifies PluginReactiveState subscribers", () => {
        const state = new PluginReactiveState();
        expect(() => {
            state.favorites.track();
            state.favorites.notify();
            state.trackFile("a.md");
            state.notifyFile("a.md");
        }).not.toThrow();
    });
});

describe("ImportArticleContent manual note mode", () => {
    it("switches to Manual note, respects destination choice, and saves into the selected placement", async () => {
        const parent = Object.assign(new TFile(), {
            path: "Inbox.md",
            basename: "Inbox",
        });
        const fm: Record<string, unknown> = {};
        const modify = vi.fn();
        const openPath = vi.fn().mockResolvedValue(undefined);
        const openFocus = vi.fn();
        const onImported = vi.fn();
        const onClose = vi.fn();
        const plugin = {
            app: {
                vault: {
                    getMarkdownFiles: () => [parent],
                    read: vi.fn().mockResolvedValue("Existing body."),
                    modify,
                },
                metadataCache: {
                    getFileCache: () => null,
                },
                fileManager: {
                    processFrontMatter: vi.fn(
                        async (
                            _file: TFile,
                            update: (data: Record<string, unknown>) => void
                        ) => update(fm)
                    ),
                },
                workspace: {
                    getMostRecentLeaf: () => null,
                },
            },
            openPath,
            focusReaderManager: { openFile: openFocus },
            refreshPageLeaf: vi.fn(),
            refreshSidebar: vi.fn(),
        } as unknown as PustakamPlugin;

        mountComponent(ImportArticleContent, {
            plugin,
            parentFile: parent,
            defaultPlacement: "subpage",
            openTargetInWorkspace: true,
            onImported,
            onClose,
        });

        expect(host.querySelector("#pustakam-import-url")).not.toBeNull();
        clickButtonByText(host, "Manual note");

        const titleInput = host.querySelector<HTMLInputElement>(
            "#pustakam-import-title"
        )!;
        const contentInput = host.querySelector<HTMLTextAreaElement>(
            "#pustakam-import-content"
        )!;
        expect(titleInput).not.toBeNull();
        expect(contentInput).not.toBeNull();

        clickButtonByText(host, "Same page");
        contentInput.value = "Manual plain text note.";
        contentInput.dispatchEvent(new Event("input", { bubbles: true }));
        flushSync();

        clickButtonByText(host, "Add note");
        await tick();
        await vi.waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));

        expect(onImported).toHaveBeenCalledWith({
            file: parent,
            placement: "same-page",
        });
        expect(modify).toHaveBeenCalledWith(
            parent,
            "Existing body.\n\nManual plain text note.\n"
        );
        expect(openPath).toHaveBeenCalledWith(parent.path);
        expect(openFocus).toHaveBeenCalledWith(parent, null);
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

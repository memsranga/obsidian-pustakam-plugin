import { Notice, Plugin, TFile, type WorkspaceLeaf } from "obsidian";
import { registerPustakamCommands } from "src/commands";
import {
    DATABASE_VIEW_CONFIG,
    DEFAULT_SETTINGS,
    SIDEBAR_VIEW_CONFIG,
} from "src/constants";
import { DatabaseService } from "src/database/databaseService";
import { createEmptyLinePlaceholderExtension } from "src/editor/emptyLinePlaceholder";
import { PustakamSlashSuggest } from "src/editor/slashSuggest";
import { FolderNoteService } from "src/nesting/folderNoteService";
import {
    applyFrontmatterChanges,
    diffFrontmatter,
    FrontmatterHistory,
    snapshotFrontmatter,
    type FrontmatterKeyChange,
} from "src/page/frontmatterHistory";
import { PageEnhancer } from "src/page/pageEnhancer";
import { PustakamSettingTab } from "src/setting/settings";
import {
    getAllThemeBodyClasses,
    getThemeDescriptor,
    resolveSlashCommandsEnabled,
} from "src/themes/themeRegistry";
import type {
    DatabasePropertyType,
    PillColorName,
    PustakamSettings,
} from "src/types";
import { PustakamDatabaseView } from "src/ui/database/databaseView";
import { InlineDatabaseChild } from "src/ui/database/inlineDatabaseChild";
import { SidePeekManager } from "src/ui/drawers/sidePeekManager";
import type { ImportMode, ImportPlacement } from "src/ingest/importService";
import { ImportArticleModal } from "src/ui/modals/ImportArticleModal";
import { QuickFindModal } from "src/ui/modals/QuickFindModal";
import { FocusReaderManager } from "src/ui/reader/FocusReaderManager";
import {
    isSidebarLeaf,
    partitionSidebarLeaves,
    type SidebarLeafCandidate,
} from "src/ui/sidebar/sidebarLeaves";
import { PustakamSidebarView } from "src/ui/sidebar/sidebarView";
import { PluginReactiveState } from "src/ui/state/pluginState";

export default class PustakamPlugin extends Plugin {
    settings: PustakamSettings = { ...DEFAULT_SETTINGS };
    uiState = new PluginReactiveState();
    frontmatterHistory = new FrontmatterHistory();
    folderNoteService!: FolderNoteService;
    databaseService!: DatabaseService;
    pageEnhancer!: PageEnhancer;
    sidePeekManager!: SidePeekManager;
    focusReaderManager!: FocusReaderManager;

    private sidebarRefreshTimer: number | null = null;
    private startupSidebarRaf: number | null = null;
    private sidebarActivationPromise: Promise<void> | null = null;
    private deduplicatingSidebar = false;
    private unloaded = false;
    private convertingLeaves = new WeakSet<WorkspaceLeaf>();
    private themedDocuments = new Set<Document>();
    private undoKeyListeners = new Map<
        Document,
        (event: KeyboardEvent) => void
    >();

    async onload(): Promise<void> {
        this.unloaded = false;
        await this.loadSettings();

        this.folderNoteService = new FolderNoteService(
            this.app,
            () => this.settings
        );
        this.databaseService = new DatabaseService(this.app);
        this.pageEnhancer = new PageEnhancer(this);
        this.sidePeekManager = new SidePeekManager(this);
        this.focusReaderManager = new FocusReaderManager(this);

        this.applyThemeSettings();

        this.registerView(
            SIDEBAR_VIEW_CONFIG.type,
            (leaf) => new PustakamSidebarView(leaf, this)
        );
        this.registerView(
            DATABASE_VIEW_CONFIG.type,
            (leaf) => new PustakamDatabaseView(leaf, this)
        );

        this.registerEditorSuggest(new PustakamSlashSuggest(this));
        this.registerEditorExtension(
            createEmptyLinePlaceholderExtension(() =>
                this.isSlashCommandsEnabled()
            )
        );

        this.registerMarkdownCodeBlockProcessor(
            "pustakam-db",
            (source, el, ctx) => {
                const targetPath = source.trim();
                const file = this.databaseService.resolveBaseFile(
                    targetPath,
                    ctx.sourcePath
                );
                if (!file) {
                    el.createDiv({
                        cls: "pustakam-inline-db",
                        text: `Database not found: ${targetPath || "(empty path)"}`,
                    });
                    return;
                }
                ctx.addChild(new InlineDatabaseChild(el, this, file));
            }
        );

        this.addRibbonIcon("book-open", "Open Pustakam sidebar", () => {
            void this.activateSidebarView();
        });

        this.addSettingTab(new PustakamSettingTab(this.app, this));
        registerPustakamCommands(this);

        this.registerEvent(
            this.app.workspace.on("file-menu", (menu, file) => {
                if (file instanceof TFile && file.extension === "base") {
                    menu.addItem((item) =>
                        item
                            .setTitle("Open in Pustakam database")
                            .setIcon("table-2")
                            .onClick(() => void this.openPath(file.path))
                    );
                } else if (file instanceof TFile && file.extension === "md") {
                    menu.addItem((item) =>
                        item
                            .setTitle(
                                this.supportsPeekDrawers()
                                    ? "Open in side peek"
                                    : "Open in split tab"
                            )
                            .setIcon(
                                this.supportsPeekDrawers()
                                    ? "panel-right-open"
                                    : "columns-2"
                            )
                            .onClick(
                                () =>
                                    void this.sidePeekManager.openFile(
                                        file,
                                        this.supportsPeekDrawers()
                                            ? "side"
                                            : "split"
                                    )
                            )
                    );
                    menu.addItem((item) =>
                        item
                            .setTitle("Add subpage")
                            .setIcon("file-plus-2")
                            .onClick(async () => {
                                const { child } =
                                    await this.folderNoteService.createSubpage(
                                        file,
                                        "Untitled"
                                    );
                                this.refreshSidebar();
                                await this.openPath(child.path);
                            })
                    );
                }
            })
        );

        this.registerEvent(
            this.app.workspace.on("active-leaf-change", (leaf) => {
                if (leaf) {
                    void this.handleLeafOpen(leaf);
                }
                const active = this.app.workspace.getActiveFile();
                if (active) {
                    void this.recordRecentPath(active.path);
                }
                this.scheduleSidebarRefresh();
            })
        );

        this.registerEvent(
            this.app.workspace.on("file-open", (file) => {
                if (file) {
                    void this.recordRecentPath(file.path);
                }
                this.refreshSidebar();
            })
        );

        this.registerEvent(
            this.app.workspace.on("layout-change", () => {
                this.deduplicateSidebarLeaves();
                this.sidePeekManager.pruneClosedLeaves();
                this.interceptOpenBaseLeaves();
                this.pageEnhancer.enhanceAllLeaves();
                this.scheduleSidebarRefresh();
            })
        );

        this.registerEvent(
            this.app.vault.on("create", () => {
                this.scheduleSidebarRefresh();
                this.reloadOpenDatabases();
            })
        );

        this.registerEvent(
            this.app.vault.on("delete", (file) => {
                this.frontmatterHistory.clearPath(file.path);
                this.uiState.clearFile(file.path);
                this.scheduleSidebarRefresh();
                this.reloadOpenDatabases();
            })
        );

        this.registerEvent(
            this.app.vault.on("rename", (file, oldPath) => {
                void this.migrateTrackedPath(oldPath, file.path);
                this.frontmatterHistory.migratePath(oldPath, file.path);
                this.uiState.migrateFilePath(oldPath, file.path);
                this.scheduleSidebarRefresh();
                this.reloadOpenDatabases();
                if (file instanceof TFile) {
                    this.pageEnhancer.enhanceFileLeaves(file);
                    this.sidePeekManager.refreshForFile(file, oldPath);
                }
            })
        );

        this.registerEvent(
            this.app.workspace.on("editor-change", (_editor, info) => {
                if (info.file) {
                    this.frontmatterHistory.recordBodyEdit(info.file.path);
                }
            })
        );

        this.registerEvent(
            this.app.metadataCache.on("changed", (file) => {
                this.uiState.notifyFile(file.path);
                this.pageEnhancer.enhanceFileLeaves(file);
                this.sidePeekManager.refreshForFile(file);
                this.reloadOpenDatabases();
                this.scheduleSidebarRefresh();
            })
        );

        this.registerEvent(
            this.app.workspace.on("window-open", (_win, domWin) => {
                this.registerThemedDocument(domWin.document);
            })
        );

        this.registerEvent(
            this.app.workspace.on("window-close", (_win, domWin) => {
                this.focusReaderManager.closeForDocument(domWin.document);
                this.detachUndoListener(domWin.document);
                this.themedDocuments.delete(domWin.document);
            })
        );

        this.app.workspace.onLayoutReady(() => {
            if (this.unloaded) return;
            this.interceptOpenBaseLeaves();
            this.pageEnhancer.enhanceAllLeaves();
            this.deduplicateSidebarLeaves();
            if (this.settings.showSidebarOnStartup) {
                this.startupSidebarRaf = window.requestAnimationFrame(() => {
                    this.startupSidebarRaf = null;
                    if (this.unloaded) return;
                    void this.activateSidebarView();
                });
            }
        });
    }

    onunload(): void {
        this.unloaded = true;
        if (this.startupSidebarRaf !== null) {
            window.cancelAnimationFrame(this.startupSidebarRaf);
            this.startupSidebarRaf = null;
        }
        if (this.sidebarRefreshTimer !== null) {
            window.clearTimeout(this.sidebarRefreshTimer);
            this.sidebarRefreshTimer = null;
        }
        this.focusReaderManager.close();
        this.sidePeekManager.close();
        this.pageEnhancer.cleanupAll();
        for (const doc of this.themedDocuments) {
            this.detachUndoListener(doc);
            doc.body?.removeClass(
                "pustakam-theme",
                "pustakam-hide-ribbon",
                "pustakam-font-serif",
                "pustakam-font-mono",
                ...getAllThemeBodyClasses()
            );
            doc.documentElement?.style.removeProperty("--pustakam-page-width");
        }
        for (const doc of [...this.undoKeyListeners.keys()]) {
            this.detachUndoListener(doc);
        }
        this.themedDocuments.clear();
    }

    async loadSettings(): Promise<void> {
        const saved =
            (await this.loadData()) as Partial<PustakamSettings> | null;
        const slashCommandsByTheme = {
            ...(saved?.slashCommandsByTheme ?? {}),
        };
        if (
            saved &&
            saved.slashCommandsByTheme === undefined &&
            saved.enableSlashCommands === false &&
            (saved.theme ?? DEFAULT_SETTINGS.theme) === "notion"
        ) {
            slashCommandsByTheme.notion = false;
        }
        this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {}, {
            slashCommandsByTheme,
        });
        this.uiState.settings.notify();
        this.uiState.favorites.notify();
    }

    async saveSettings(notifyUi = true): Promise<void> {
        await this.saveData(this.settings);
        if (notifyUi) {
            this.uiState.settings.notify();
        }
    }

    supportsPeekDrawers(): boolean {
        if (!this.settings.enablePustakamTheme) return true;
        return getThemeDescriptor(this.settings.theme).supportsPeekDrawers;
    }

    isSlashCommandsEnabled(): boolean {
        return resolveSlashCommandsEnabled(this.settings);
    }

    registerThemedDocument(doc: Document | null | undefined): void {
        if (!doc) return;
        this.themedDocuments.add(doc);
        this.attachUndoListener(doc);
        this.applyThemeToDocument(doc);
    }

    private attachUndoListener(doc: Document): void {
        if (this.undoKeyListeners.has(doc)) return;
        const handler = (event: KeyboardEvent) => {
            this.handleUndoKeydown(event);
        };
        doc.addEventListener("keydown", handler, true);
        this.undoKeyListeners.set(doc, handler);
    }

    private detachUndoListener(doc: Document): void {
        const handler = this.undoKeyListeners.get(doc);
        if (!handler) return;
        doc.removeEventListener("keydown", handler, true);
        this.undoKeyListeners.delete(doc);
    }

    private handleUndoKeydown(event: KeyboardEvent): void {
        const mod = event.metaKey || event.ctrlKey;
        if (!mod || event.altKey) return;
        const key = event.key.toLowerCase();
        const isUndo = key === "z" && !event.shiftKey;
        const isRedo =
            (key === "z" && event.shiftKey) ||
            (event.ctrlKey && !event.metaKey && key === "y");
        if (!isUndo && !isRedo) return;

        const target = event.target as Node | null;
        const focusInEditorBody =
            target !== null &&
            target.instanceOf(Element) &&
            Boolean(target.closest(".cm-content"));

        if (target && target.instanceOf(Element)) {
            if (target.closest(".modal-container")) {
                return;
            }
        }
        if (target && target.instanceOf(HTMLElement)) {
            const tag = target.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
                return;
            }
            if (target.isContentEditable && !focusInEditorBody) {
                return;
            }
        }

        const activeFile =
            this.sidePeekManager.getActiveFile(target) ??
            this.app.workspace.getActiveFile();
        if (!(activeFile instanceof TFile) || activeFile.extension !== "md") {
            return;
        }

        if (
            isUndo &&
            this.frontmatterHistory.canUndo(activeFile.path, focusInEditorBody)
        ) {
            event.preventDefault();
            event.stopPropagation();
            void this.applyFrontmatterUndoRedo(activeFile, "undo");
        } else if (
            isRedo &&
            this.frontmatterHistory.canRedo(activeFile.path, focusInEditorBody)
        ) {
            event.preventDefault();
            event.stopPropagation();
            void this.applyFrontmatterUndoRedo(activeFile, "redo");
        }
    }

    private async applyFrontmatterUndoRedo(
        file: TFile,
        direction: "undo" | "redo"
    ): Promise<void> {
        const entry =
            direction === "undo"
                ? this.frontmatterHistory.popUndo(file.path)
                : this.frontmatterHistory.popRedo(file.path);
        if (!entry) return;

        try {
            await this.app.fileManager.processFrontMatter(
                file,
                (fm: Record<string, unknown>) => {
                    applyFrontmatterChanges(fm, entry.changes, direction);
                }
            );
        } catch {
            this.frontmatterHistory.restorePopped(file.path, direction, entry);
            new Notice("Could not update frontmatter.");
            return;
        }
        this.uiState.notifyFile(file.path);
        this.pageEnhancer.enhanceFileLeaves(file);
        this.sidePeekManager.refreshForFile(file);
        this.refreshSidebar();
        new Notice(
            direction === "undo"
                ? `Undid ${entry.label}`
                : `Redid ${entry.label}`
        );
    }

    async mutateFrontmatter(
        file: TFile,
        mutator: (fm: Record<string, unknown>) => void,
        label = "property change"
    ): Promise<void> {
        let changes: FrontmatterKeyChange[] = [];
        await this.app.fileManager.processFrontMatter(
            file,
            (fm: Record<string, unknown>) => {
                const before = snapshotFrontmatter(fm);
                mutator(fm);
                const after = snapshotFrontmatter(fm);
                changes = diffFrontmatter(before, after);
            }
        );
        if (changes.length > 0) {
            this.frontmatterHistory.push(file.path, changes, label);
        }
        this.uiState.notifyFile(file.path);
        this.pageEnhancer.enhanceFileLeaves(file);
        this.sidePeekManager.refreshForFile(file);
        this.refreshSidebar();
    }

    private applyThemeToDocument(doc: Document): void {
        if (!doc.body) return;
        const enabled = this.settings.enablePustakamTheme;
        doc.body.toggleClass("pustakam-theme", enabled);
        doc.body.removeClass(...getAllThemeBodyClasses());
        if (!enabled) {
            doc.body.removeClass(
                "pustakam-hide-ribbon",
                "pustakam-font-serif",
                "pustakam-font-mono"
            );
            doc.documentElement.style.removeProperty("--pustakam-page-width");
            return;
        }
        const activeTheme = getThemeDescriptor(this.settings.theme);
        doc.body.addClass(activeTheme.bodyClass);
        doc.body.toggleClass(
            "pustakam-hide-ribbon",
            !activeTheme.alwaysShowRibbon && this.settings.hideObsidianRibbon
        );
        doc.body.toggleClass(
            "pustakam-font-serif",
            this.settings.defaultFont === "serif"
        );
        doc.body.toggleClass(
            "pustakam-font-mono",
            this.settings.defaultFont === "mono"
        );
        doc.documentElement.style.setProperty(
            "--pustakam-page-width",
            `${this.settings.standardPageWidthPx}px`
        );
    }

    applyThemeSettings(): void {
        const rootDoc = this.app.workspace.containerEl.ownerDocument;
        if (rootDoc) {
            this.themedDocuments.add(rootDoc);
            this.attachUndoListener(rootDoc);
        }
        this.themedDocuments.add(activeDocument);
        this.attachUndoListener(activeDocument);
        for (const doc of [...this.themedDocuments]) {
            if (!doc.defaultView || doc.defaultView.closed) {
                this.detachUndoListener(doc);
                this.themedDocuments.delete(doc);
                continue;
            }
            this.applyThemeToDocument(doc);
        }
    }

    deduplicateSidebarLeaves(): WorkspaceLeaf | null {
        if (this.deduplicatingSidebar) {
            return (
                this.app.workspace.getLeavesOfType(
                    SIDEBAR_VIEW_CONFIG.type
                )[0] ?? null
            );
        }
        const seen = new Set<WorkspaceLeaf>(
            this.app.workspace.getLeavesOfType(SIDEBAR_VIEW_CONFIG.type)
        );
        this.app.workspace.iterateAllLeaves((leaf) => {
            if (isSidebarLeaf(leaf)) {
                seen.add(leaf);
            }
        });
        if (seen.size === 0) return null;

        const leftSplit = this.app.workspace.leftSplit;
        const candidates: SidebarLeafCandidate[] = [...seen].map((leaf) => ({
            leaf,
            isInLeftSplit: leaf.getRoot() === leftSplit,
            isDeferred: Boolean(leaf.isDeferred),
            isLiveInstance: leaf.view instanceof PustakamSidebarView,
        }));

        const { keep, duplicates } = partitionSidebarLeaves(candidates);
        if (duplicates.length > 0) {
            this.deduplicatingSidebar = true;
            try {
                for (const dup of duplicates) {
                    dup.detach();
                }
            } finally {
                this.deduplicatingSidebar = false;
            }
        }
        return keep;
    }

    async activateSidebarView(): Promise<void> {
        if (this.sidebarActivationPromise) {
            return this.sidebarActivationPromise;
        }
        const task = (async () => {
            if (this.unloaded) return;
            const existing = this.deduplicateSidebarLeaves();
            if (existing) {
                if (existing.isDeferred) {
                    await existing.loadIfDeferred();
                }
                if (this.unloaded) return;
                if (!(existing.view instanceof PustakamSidebarView)) {
                    await existing.setViewState({
                        type: SIDEBAR_VIEW_CONFIG.type,
                        active: true,
                    });
                }
                if (this.unloaded) return;
                await this.app.workspace.revealLeaf(existing);
                return;
            }
            const leaf = this.app.workspace.getLeftLeaf(false);
            if (!leaf || this.unloaded) return;
            await leaf.setViewState({
                type: SIDEBAR_VIEW_CONFIG.type,
                active: true,
            });
            if (this.unloaded) return;
            const kept = this.deduplicateSidebarLeaves() ?? leaf;
            await this.app.workspace.revealLeaf(kept);
        })();
        this.sidebarActivationPromise = task;
        try {
            await task;
        } finally {
            if (this.sidebarActivationPromise === task) {
                this.sidebarActivationPromise = null;
            }
        }
    }

    openQuickFind(): void {
        new QuickFindModal(this).open();
    }

    openImportArticle(options?: {
        parentFile?: TFile | null;
        defaultPlacement?: ImportPlacement;
        initialMode?: ImportMode;
        openTargetInWorkspace?: boolean;
        onImported?: (result: {
            file: TFile;
            placement: ImportPlacement;
        }) => void;
    }): void {
        if (!this.settings.enableTether) return;
        const active = this.app.workspace.getActiveFile();
        const fallbackParent =
            active instanceof TFile && active.extension === "md"
                ? active
                : null;
        const parentFile =
            options?.parentFile !== undefined
                ? options.parentFile
                : fallbackParent;
        const defaultPlacement =
            options?.defaultPlacement ?? (parentFile ? "subpage" : "root");
        new ImportArticleModal(this, {
            parentFile,
            defaultPlacement,
            ...(options?.initialMode && { initialMode: options.initialMode }),
            openTargetInWorkspace: options?.openTargetInWorkspace ?? true,
            ...(options?.onImported && { onImported: options.onImported }),
        }).open();
    }

    async openFileInLeaf(leaf: WorkspaceLeaf, target: TFile): Promise<void> {
        this.sidePeekManager.closeForLeaf(leaf);
        if (target.extension === "base") {
            await leaf.setViewState({
                type: DATABASE_VIEW_CONFIG.type,
                active: true,
                state: { file: target.path },
            });
            this.app.workspace.setActiveLeaf(leaf, { focus: true });
            await this.recordRecentPath(target.path);
            this.refreshSidebar();
            return;
        }

        await leaf.openFile(target, { active: true });
        this.app.workspace.setActiveLeaf(leaf, { focus: true });
        await this.recordRecentPath(target.path);
        this.refreshSidebar();
    }

    async openPath(filePath: string, newTab = false): Promise<void> {
        const target = this.app.vault.getAbstractFileByPath(filePath);
        if (!(target instanceof TFile)) return;

        const leaf = this.app.workspace.getLeaf(newTab ? "tab" : false);
        await this.openFileInLeaf(leaf, target);
    }

    async setPropertyOptionColor(
        propertyKey: string,
        option: string,
        color: PillColorName
    ): Promise<void> {
        const current = this.settings.propertyOptionColors ?? {};
        this.settings.propertyOptionColors = {
            ...current,
            [propertyKey]: {
                ...(current[propertyKey] ?? {}),
                [option]: color,
            },
        };
        await this.saveSettings();
    }

    async renamePropertyOptionColor(
        propertyKey: string,
        oldOption: string,
        newOption: string
    ): Promise<void> {
        const current = this.settings.propertyOptionColors ?? {};
        const map = { ...(current[propertyKey] ?? {}) };
        if (oldOption in map) {
            const color = map[oldOption];
            delete map[oldOption];
            if (color) map[newOption] = color;
            this.settings.propertyOptionColors = {
                ...current,
                [propertyKey]: map,
            };
            await this.saveSettings();
        }
    }

    async deletePropertyOptionColor(
        propertyKey: string,
        option: string
    ): Promise<void> {
        const current = this.settings.propertyOptionColors ?? {};
        const map = { ...(current[propertyKey] ?? {}) };
        if (option in map) {
            delete map[option];
            this.settings.propertyOptionColors = {
                ...current,
                [propertyKey]: map,
            };
            await this.saveSettings();
        }
    }

    async setPropertyOptionOrder(
        propertyKey: string,
        order: string[]
    ): Promise<void> {
        const current = this.settings.propertyOptionOrder ?? {};
        this.settings.propertyOptionOrder = {
            ...current,
            [propertyKey]: [...order],
        };
        await this.saveSettings();
    }

    async renamePropertyOptionOrder(
        propertyKey: string,
        oldOption: string,
        newOption: string
    ): Promise<void> {
        const current = this.settings.propertyOptionOrder ?? {};
        const existing = current[propertyKey];
        if (!existing || !existing.includes(oldOption)) return;
        const next = Array.from(
            new Set(existing.map((o) => (o === oldOption ? newOption : o)))
        );
        this.settings.propertyOptionOrder = {
            ...current,
            [propertyKey]: next,
        };
        await this.saveSettings();
    }

    async deletePropertyOptionOrder(
        propertyKey: string,
        option: string
    ): Promise<void> {
        const current = this.settings.propertyOptionOrder ?? {};
        const existing = current[propertyKey];
        if (!existing || !existing.includes(option)) return;
        this.settings.propertyOptionOrder = {
            ...current,
            [propertyKey]: existing.filter((o) => o !== option),
        };
        await this.saveSettings();
    }

    async setPropertyType(
        propertyKey: string,
        type: DatabasePropertyType
    ): Promise<void> {
        const current = this.settings.propertyTypes ?? {};
        if (current[propertyKey] === type) return;
        this.settings.propertyTypes = {
            ...current,
            [propertyKey]: type,
        };
        await this.saveSettings();
    }

    isFavorite(path: string): boolean {
        this.uiState.favorites.track();
        return this.settings.favorites.includes(path);
    }

    async toggleFavorite(path: string): Promise<void> {
        const exists = this.settings.favorites.includes(path);
        this.settings.favorites = exists
            ? this.settings.favorites.filter((p) => p !== path)
            : [path, ...this.settings.favorites];
        this.uiState.favorites.notify();
        await this.saveSettings(false);
        this.refreshSidebar();
        this.pageEnhancer.enhanceAllLeaves();
    }

    async migrateTrackedPath(oldPath: string, newPath: string): Promise<void> {
        let changed = false;
        const replaceIn = (arr: string[]): string[] => {
            const seen = new Set<string>();
            const out: string[] = [];
            for (const item of arr) {
                const next = item === oldPath ? newPath : item;
                if (item === oldPath) {
                    changed = true;
                }
                if (seen.has(next)) {
                    changed = true;
                    continue;
                }
                seen.add(next);
                out.push(next);
            }
            return out;
        };

        this.settings.favorites = replaceIn(this.settings.favorites);
        this.settings.expandedPaths = replaceIn(this.settings.expandedPaths);
        this.settings.recentPaths = replaceIn(this.settings.recentPaths);
        if (changed) {
            this.uiState.favorites.notify();
            await this.saveSettings(false);
        }
    }

    private async recordRecentPath(path: string): Promise<void> {
        const next = [
            path,
            ...this.settings.recentPaths.filter((p) => p !== path),
        ].slice(0, 20);
        if (
            next.length === this.settings.recentPaths.length &&
            next[0] === this.settings.recentPaths[0]
        ) {
            return;
        }
        this.settings.recentPaths = next;
        await this.saveSettings(false);
    }

    refreshSidebar(): void {
        for (const leaf of this.app.workspace.getLeavesOfType(
            SIDEBAR_VIEW_CONFIG.type
        )) {
            if (leaf.view instanceof PustakamSidebarView) {
                leaf.view.refresh();
            }
        }
    }

    refreshPageLeaf(file: TFile): void {
        this.uiState.notifyFile(file.path);
        this.pageEnhancer.enhanceFileLeaves(file);
    }

    refreshAllViews(): void {
        if (!this.settings.enableTether) {
            this.focusReaderManager.close();
        }
        this.uiState.settings.notify();
        this.uiState.favorites.notify();
        this.uiState.notifyAllFiles();
        this.interceptOpenBaseLeaves();
        this.pageEnhancer.enhanceAllLeaves();
        this.refreshSidebar();
        this.reloadOpenDatabases();
        this.sidePeekManager.syncSettings();
        this.app.workspace.updateOptions();
    }

    private scheduleSidebarRefresh(): void {
        if (this.sidebarRefreshTimer !== null) {
            window.clearTimeout(this.sidebarRefreshTimer);
        }
        this.sidebarRefreshTimer = window.setTimeout(() => {
            this.refreshSidebar();
        }, 120);
    }

    reloadOpenDatabases(): void {
        for (const leaf of this.app.workspace.getLeavesOfType(
            DATABASE_VIEW_CONFIG.type
        )) {
            if (leaf.view instanceof PustakamDatabaseView) {
                leaf.view.syncSettings();
            }
        }
    }

    private async handleLeafOpen(leaf: WorkspaceLeaf): Promise<void> {
        if (await this.maybeConvertBaseLeaf(leaf)) {
            return;
        }
        this.pageEnhancer.enhanceLeaf(leaf);
    }

    private interceptOpenBaseLeaves(): void {
        if (!this.settings.interceptBaseFiles) return;
        this.app.workspace.iterateAllLeaves((leaf) => {
            void this.maybeConvertBaseLeaf(leaf);
        });
    }

    private async maybeConvertBaseLeaf(leaf: WorkspaceLeaf): Promise<boolean> {
        if (!this.settings.interceptBaseFiles) return false;
        if (this.convertingLeaves.has(leaf)) return false;

        const viewState = leaf.getViewState();
        if (viewState.type === DATABASE_VIEW_CONFIG.type) return false;
        const filePath = (viewState.state as { file?: unknown } | undefined)
            ?.file;
        if (typeof filePath !== "string" || !filePath.endsWith(".base")) {
            return false;
        }

        this.convertingLeaves.add(leaf);
        try {
            await leaf.setViewState({
                type: DATABASE_VIEW_CONFIG.type,
                active: leaf === this.app.workspace.getMostRecentLeaf(),
                state: { file: filePath },
            });
            return true;
        } finally {
            this.convertingLeaves.delete(leaf);
        }
    }
}

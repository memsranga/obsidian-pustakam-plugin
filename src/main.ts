import { Plugin, TFile, type WorkspaceLeaf } from "obsidian";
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
import { PageEnhancer } from "src/page/pageEnhancer";
import { PustakamSettingTab } from "src/setting/settings";
import {
    getAllThemeBodyClasses,
    getThemeDescriptor,
} from "src/themes/themeRegistry";
import type { PustakamSettings } from "src/types";
import { PustakamDatabaseView } from "src/ui/database/databaseView";
import { InlineDatabaseChild } from "src/ui/database/inlineDatabaseChild";
import { SidePeekManager } from "src/ui/drawers/sidePeekManager";
import type { ImportPlacement } from "src/ingest/importService";
import { ImportArticleModal } from "src/ui/modals/ImportArticleModal";
import { QuickFindModal } from "src/ui/modals/QuickFindModal";
import { FocusReaderManager } from "src/ui/reader/FocusReaderManager";
import { PustakamSidebarView } from "src/ui/sidebar/sidebarView";

export default class PustakamPlugin extends Plugin {
    settings: PustakamSettings = { ...DEFAULT_SETTINGS };
    folderNoteService!: FolderNoteService;
    databaseService!: DatabaseService;
    pageEnhancer!: PageEnhancer;
    sidePeekManager!: SidePeekManager;
    focusReaderManager!: FocusReaderManager;

    private sidebarRefreshTimer: number | null = null;
    private convertingLeaves = new WeakSet<WorkspaceLeaf>();
    private themedDocuments = new Set<Document>();

    async onload(): Promise<void> {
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
            createEmptyLinePlaceholderExtension(
                () => this.settings.enableSlashCommands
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
                            .setTitle("Open in side peek")
                            .setIcon("panel-right-open")
                            .onClick(
                                () =>
                                    void this.sidePeekManager.openFile(
                                        file,
                                        "side"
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
            this.app.workspace.on("layout-change", () => {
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
            this.app.vault.on("delete", () => {
                this.scheduleSidebarRefresh();
                this.reloadOpenDatabases();
            })
        );

        this.registerEvent(
            this.app.vault.on("rename", (file, oldPath) => {
                void this.migrateTrackedPath(oldPath, file.path);
                this.scheduleSidebarRefresh();
                this.reloadOpenDatabases();
                if (file instanceof TFile) {
                    this.pageEnhancer.enhanceFileLeaves(file);
                    this.sidePeekManager.refreshForFile(file, oldPath);
                }
            })
        );

        this.registerEvent(
            this.app.metadataCache.on("changed", (file) => {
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
                this.themedDocuments.delete(domWin.document);
            })
        );

        this.app.workspace.onLayoutReady(() => {
            this.interceptOpenBaseLeaves();
            this.pageEnhancer.enhanceAllLeaves();
            if (this.settings.showSidebarOnStartup) {
                void this.activateSidebarView();
            }
        });
    }

    onunload(): void {
        if (this.sidebarRefreshTimer !== null) {
            window.clearTimeout(this.sidebarRefreshTimer);
            this.sidebarRefreshTimer = null;
        }
        this.focusReaderManager.close();
        this.sidePeekManager.close();
        this.pageEnhancer.cleanupAll();
        for (const doc of this.themedDocuments) {
            doc.body?.removeClass(
                "pustakam-theme",
                "pustakam-hide-ribbon",
                "pustakam-font-serif",
                "pustakam-font-mono",
                ...getAllThemeBodyClasses()
            );
            doc.documentElement?.style.removeProperty("--pustakam-page-width");
        }
        this.themedDocuments.clear();
    }

    async loadSettings(): Promise<void> {
        const saved =
            (await this.loadData()) as Partial<PustakamSettings> | null;
        this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
    }

    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
    }

    registerThemedDocument(doc: Document | null | undefined): void {
        if (!doc) return;
        this.themedDocuments.add(doc);
        this.applyThemeToDocument(doc);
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
            this.settings.hideObsidianRibbon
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
        if (rootDoc) this.themedDocuments.add(rootDoc);
        this.themedDocuments.add(activeDocument);
        for (const doc of [...this.themedDocuments]) {
            if (!doc.defaultView || doc.defaultView.closed) {
                this.themedDocuments.delete(doc);
                continue;
            }
            this.applyThemeToDocument(doc);
        }
    }

    async activateSidebarView(): Promise<void> {
        const existing = this.app.workspace.getLeavesOfType(
            SIDEBAR_VIEW_CONFIG.type
        );
        if (existing.length > 0 && existing[0]) {
            await this.app.workspace.revealLeaf(existing[0]);
            return;
        }
        const leaf = this.app.workspace.getLeftLeaf(false);
        if (!leaf) return;
        await leaf.setViewState({
            type: SIDEBAR_VIEW_CONFIG.type,
            active: true,
        });
        await this.app.workspace.revealLeaf(leaf);
    }

    openQuickFind(): void {
        new QuickFindModal(this).open();
    }

    openImportArticle(options?: {
        parentFile?: TFile | null;
        defaultPlacement?: ImportPlacement;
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
            openTargetInWorkspace: options?.openTargetInWorkspace ?? true,
            ...(options?.onImported && { onImported: options.onImported }),
        }).open();
    }

    async openPath(filePath: string, newTab = false): Promise<void> {
        const target = this.app.vault.getAbstractFileByPath(filePath);
        if (!(target instanceof TFile)) return;

        const leaf = this.app.workspace.getLeaf(newTab ? "tab" : false);
        if (!newTab) {
            this.sidePeekManager.closeForLeaf(leaf);
        }
        if (target.extension === "base") {
            await leaf.setViewState({
                type: DATABASE_VIEW_CONFIG.type,
                active: true,
                state: { file: target.path },
            });
            this.app.workspace.setActiveLeaf(leaf, { focus: true });
            return;
        }

        await leaf.openFile(target, { active: true });
    }

    isFavorite(path: string): boolean {
        return this.settings.favorites.includes(path);
    }

    async toggleFavorite(path: string): Promise<void> {
        const exists = this.settings.favorites.includes(path);
        this.settings.favorites = exists
            ? this.settings.favorites.filter((p) => p !== path)
            : [path, ...this.settings.favorites];
        await this.saveSettings();
        this.refreshSidebar();
        this.pageEnhancer.enhanceAllLeaves();
    }

    async migrateTrackedPath(oldPath: string, newPath: string): Promise<void> {
        let changed = false;
        const replaceIn = (arr: string[]): string[] =>
            arr.map((item) => {
                if (item === oldPath) {
                    changed = true;
                    return newPath;
                }
                return item;
            });

        this.settings.favorites = replaceIn(this.settings.favorites);
        this.settings.expandedPaths = replaceIn(this.settings.expandedPaths);
        this.settings.recentPaths = replaceIn(this.settings.recentPaths);
        if (changed) {
            await this.saveSettings();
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
        await this.saveSettings();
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
        this.pageEnhancer.enhanceFileLeaves(file);
    }

    refreshAllViews(): void {
        if (!this.settings.enableTether) {
            this.focusReaderManager.close();
        }
        this.interceptOpenBaseLeaves();
        this.pageEnhancer.enhanceAllLeaves();
        this.refreshSidebar();
        this.reloadOpenDatabases();
        this.sidePeekManager.syncSettings();
    }

    private scheduleSidebarRefresh(): void {
        if (this.sidebarRefreshTimer !== null) {
            window.clearTimeout(this.sidebarRefreshTimer);
        }
        this.sidebarRefreshTimer = window.setTimeout(() => {
            this.refreshSidebar();
        }, 120);
    }

    private reloadOpenDatabases(): void {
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

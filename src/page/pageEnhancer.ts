import { MarkdownView, Notice, TFile, type WorkspaceLeaf } from "obsidian";
import { DATABASE_VIEW_CONFIG, FRONTMATTER_KEYS } from "src/constants";
import type PustakamPlugin from "src/main";
import { parsePageMetaFromFrontmatter } from "src/page/pageMetadata";
import type { BreadcrumbItem, PageFont } from "src/types";
import PageHeader from "src/ui/page/PageHeader.svelte";
import TopBar from "src/ui/page/TopBar.svelte";
import { executeObsidianCommand } from "src/utils/obsidianInternals";
import { mount, unmount } from "svelte";

interface MountedLeafChrome {
    filePath: string;
    topBarSignature: string;
    topBarHost?: HTMLElement;
    topBarInstance?: Record<string, unknown>;
    editorHeaderHost?: HTMLElement;
    editorHeaderInstance?: { refresh?: (nextFile?: TFile) => void };
    previewHeaderHost?: HTMLElement;
    previewHeaderInstance?: { refresh?: (nextFile?: TFile) => void };
}

function formatRelativeEditTime(mtime: number): string {
    if (!mtime) return "";
    const diffMs = Date.now() - mtime;
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const d = new Date(mtime);
    return d.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

function countWords(text: string): number {
    const withoutFm = text.replace(/^---[\s\S]*?---\s*/, "");
    const words = withoutFm.trim().split(/\s+/).filter(Boolean);
    return words.length;
}

export class PageEnhancer {
    private mounted = new WeakMap<WorkspaceLeaf, MountedLeafChrome>();
    private activeLeaves = new Set<WorkspaceLeaf>();

    constructor(private plugin: PustakamPlugin) {}

    enhanceAllLeaves(): void {
        const leaves = this.plugin.app.workspace.getLeavesOfType("markdown");
        const liveSet = new Set(leaves);
        for (const tracked of [...this.activeLeaves]) {
            if (!liveSet.has(tracked)) {
                this.cleanupLeaf(tracked);
            }
        }
        for (const leaf of leaves) {
            this.enhanceLeaf(leaf);
        }
    }

    enhanceFileLeaves(file: TFile): void {
        for (const leaf of this.plugin.app.workspace.getLeavesOfType(
            "markdown"
        )) {
            if (
                leaf.view instanceof MarkdownView &&
                leaf.view.file?.path === file.path
            ) {
                this.enhanceLeaf(leaf);
            }
        }
    }

    enhanceLeaf(leaf: WorkspaceLeaf): void {
        if (!(leaf.view instanceof MarkdownView)) {
            this.cleanupLeaf(leaf);
            return;
        }

        const view = leaf.view;
        const file = view.file;
        if (!file) {
            this.cleanupLeaf(leaf);
            return;
        }
        const containerEl = view.containerEl;
        const cache = this.plugin.app.metadataCache.getFileCache(file);
        const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
        const meta = parsePageMetaFromFrontmatter(fm, file.basename);

        const font: PageFont = meta.font ?? this.plugin.settings.defaultFont;
        const smallText =
            meta.smallText ?? this.plugin.settings.defaultSmallText;
        const fullWidth =
            meta.fullWidth ?? this.plugin.settings.defaultFullWidth;
        const showProperties =
            meta.showProperties ?? this.plugin.settings.showPageProperties;
        const locked = Boolean(meta.locked);
        const tetherEnabled = this.plugin.settings.enableTether;
        const isTether = tetherEnabled && Boolean(meta.tether);

        containerEl.addClass("pustakam-page-leaf");
        containerEl.toggleClass("pustakam-font-serif", font === "serif");
        containerEl.toggleClass("pustakam-font-mono", font === "mono");
        containerEl.toggleClass("pustakam-small-text", smallText);
        containerEl.toggleClass("pustakam-full-width", fullWidth);
        containerEl.toggleClass("pustakam-locked", locked);
        containerEl.toggleClass(
            "pustakam-has-header",
            this.plugin.settings.showPageHeader
        );
        containerEl.toggleClass(
            "pustakam-leaf-has-topbar",
            this.plugin.settings.showBreadcrumbs
        );

        this.activeLeaves.add(leaf);
        const prev = this.mounted.get(leaf);
        const isReadingMode = view.getMode() === "preview";
        const isFav = this.plugin.isFavorite(file.path);
        const lastEditedText = formatRelativeEditTime(file.stat.mtime);
        const topBarSignature = JSON.stringify([
            file.path,
            this.plugin.settings.showBreadcrumbs,
            this.plugin.settings.showPageHeader,
            this.plugin.settings.showSubpageList,
            isReadingMode,
            isFav,
            font,
            smallText,
            fullWidth,
            showProperties,
            locked,
            tetherEnabled,
            isTether,
            lastEditedText,
        ]);

        if (
            prev &&
            prev.filePath === file.path &&
            prev.topBarSignature === topBarSignature &&
            (!this.plugin.settings.showBreadcrumbs ||
                prev.topBarHost?.isConnected) &&
            (!this.plugin.settings.showPageHeader ||
                prev.editorHeaderHost?.isConnected ||
                prev.previewHeaderHost?.isConnected)
        ) {
            prev.editorHeaderInstance?.refresh?.(file);
            prev.previewHeaderInstance?.refresh?.(file);
            return;
        }

        this.unmountChrome(prev);

        const record: MountedLeafChrome = {
            filePath: file.path,
            topBarSignature,
        };

        if (this.plugin.settings.showBreadcrumbs) {
            const topBarHost = createDiv({ cls: "pustakam-topbar-host" });
            const viewContent = containerEl.querySelector(".view-content");
            if (viewContent && viewContent.parentElement) {
                viewContent.parentElement.insertBefore(topBarHost, viewContent);
            } else {
                containerEl.prepend(topBarHost);
            }

            const breadcrumbs =
                this.plugin.folderNoteService.getBreadcrumbs(file);
            const wordCount = countWords(view.data ?? "");

            record.topBarHost = topBarHost;
            record.topBarInstance = mount(TopBar, {
                target: topBarHost,
                props: {
                    breadcrumbs,
                    isFavorite: isFav,
                    isMarkdownPage: true,
                    isReadingMode,
                    font,
                    smallText,
                    fullWidth,
                    showProperties,
                    locked,
                    isTether,
                    wordCount,
                    lastEditedText,
                    onNavigateBack: () => {
                        executeObsidianCommand(this.plugin.app, "app:go-back");
                    },
                    onNavigateForward: () => {
                        executeObsidianCommand(
                            this.plugin.app,
                            "app:go-forward"
                        );
                    },
                    onOpenBreadcrumb: (
                        item: BreadcrumbItem,
                        newTab = false
                    ) => {
                        if (item.filePath) {
                            void this.plugin.openPath(item.filePath, newTab);
                        }
                    },
                    onToggleFavorite: () => {
                        void this.plugin.toggleFavorite(file.path).then(() => {
                            this.enhanceLeaf(leaf);
                            this.plugin.refreshSidebar();
                        });
                    },
                    onToggleMode: () => {
                        const state = leaf.getViewState();
                        const nextMode =
                            view.getMode() === "preview" ? "source" : "preview";
                        void leaf
                            .setViewState({
                                ...state,
                                state: {
                                    ...(state.state ?? {}),
                                    mode: nextMode,
                                },
                            })
                            .then(() => this.enhanceLeaf(leaf));
                    },
                    ...(tetherEnabled && {
                        onOpenFocusRead: () => {
                            this.plugin.focusReaderManager.openFile(file, leaf);
                        },
                        onImportArticle: () => {
                            this.plugin.openImportArticle({
                                parentFile: file,
                                defaultPlacement: "subpage",
                            });
                        },
                    }),
                    onCopyLink: () => {
                        void navigator.clipboard.writeText(
                            `[[${file.basename}]]`
                        );
                        new Notice("Copied link to clipboard");
                    },
                    onOpenSidePeek: () => {
                        void this.plugin.sidePeekManager.openFile(
                            file,
                            "side",
                            leaf
                        );
                    },
                    onFontChange: (nextFont: PageFont) => {
                        void this.updatePageSetting(
                            file,
                            FRONTMATTER_KEYS.font,
                            nextFont
                        );
                    },
                    onToggleSmallText: () => {
                        void this.updatePageSetting(
                            file,
                            FRONTMATTER_KEYS.smallText,
                            !smallText
                        );
                    },
                    onToggleFullWidth: () => {
                        void this.updatePageSetting(
                            file,
                            FRONTMATTER_KEYS.fullWidth,
                            !fullWidth
                        );
                    },
                    onToggleShowProperties: () => {
                        void this.updatePageSetting(
                            file,
                            FRONTMATTER_KEYS.showProperties,
                            !showProperties
                        );
                    },
                    onToggleLocked: () => {
                        void this.updatePageSetting(
                            file,
                            FRONTMATTER_KEYS.locked,
                            !locked
                        );
                    },
                    onAddSubpage: () => {
                        void this.plugin.folderNoteService
                            .createSubpage(file, "Untitled")
                            .then(async ({ child }) => {
                                this.plugin.refreshSidebar();
                                await this.plugin.openPath(child.path);
                            });
                    },
                    onDuplicate: () => {
                        void this.plugin.folderNoteService
                            .duplicateFile(file)
                            .then(async (copy) => {
                                this.plugin.refreshSidebar();
                                await this.plugin.openPath(copy.path);
                            });
                    },
                    onDelete: () => {
                        void this.plugin.app.fileManager
                            .trashFile(file)
                            .then(() => this.plugin.refreshSidebar());
                    },
                },
            }) as Record<string, unknown>;
        }

        if (this.plugin.settings.showPageHeader) {
            const cmScroller = containerEl.querySelector(
                ".markdown-source-view.mod-cm6 .cm-scroller"
            );
            if (cmScroller) {
                const host = createDiv({ cls: "pustakam-page-header-host" });
                cmScroller.prepend(host);
                record.editorHeaderHost = host;
                record.editorHeaderInstance = mount(PageHeader, {
                    target: host,
                    props: {
                        plugin: this.plugin,
                        file,
                        onEnterTitle: () => {
                            view.editor.focus();
                            view.editor.setCursor({ line: 0, ch: 0 });
                        },
                    },
                }) as unknown as { refresh?: (nextFile?: TFile) => void };
            }

            const previewView = containerEl.querySelector(
                ".markdown-reading-view .markdown-preview-view"
            );
            if (previewView) {
                const host = createDiv({ cls: "pustakam-page-header-host" });
                previewView.prepend(host);
                record.previewHeaderHost = host;
                record.previewHeaderInstance = mount(PageHeader, {
                    target: host,
                    props: { plugin: this.plugin, file },
                }) as unknown as { refresh?: (nextFile?: TFile) => void };
            }
        }

        this.mounted.set(leaf, record);
    }

    private async updatePageSetting(
        file: TFile,
        key: string,
        value: unknown
    ): Promise<void> {
        await this.plugin.app.fileManager.processFrontMatter(
            file,
            (fm: Record<string, unknown>) => {
                fm[key] = value;
            }
        );
        this.enhanceFileLeaves(file);
    }

    private unmountChrome(record: MountedLeafChrome | undefined): void {
        if (!record) return;
        if (record.topBarInstance) {
            void unmount(record.topBarInstance);
        }
        record.topBarHost?.remove();
        if (record.editorHeaderInstance) {
            void unmount(record.editorHeaderInstance);
        }
        record.editorHeaderHost?.remove();
        if (record.previewHeaderInstance) {
            void unmount(record.previewHeaderInstance);
        }
        record.previewHeaderHost?.remove();
    }

    cleanupLeaf(leaf: WorkspaceLeaf): void {
        const record = this.mounted.get(leaf);
        this.unmountChrome(record);
        this.mounted.delete(leaf);
        this.activeLeaves.delete(leaf);

        const el = leaf.view?.containerEl;
        if (el) {
            el.removeClass(
                "pustakam-page-leaf",
                "pustakam-font-serif",
                "pustakam-font-mono",
                "pustakam-small-text",
                "pustakam-full-width",
                "pustakam-locked",
                "pustakam-has-header"
            );
            if (leaf.view.getViewType() !== DATABASE_VIEW_CONFIG.type) {
                el.removeClass("pustakam-leaf-has-topbar");
            }
        }
    }

    cleanupAll(): void {
        for (const leaf of [...this.activeLeaves]) {
            this.cleanupLeaf(leaf);
        }
        this.activeLeaves.clear();
    }
}

import { MarkdownView, TFile, type WorkspaceLeaf } from "obsidian";
import { DATABASE_VIEW_CONFIG } from "src/constants";
import { setEditorLocked, setTaskCheckboxesLocked } from "src/editor/pageLock";
import type PustakamPlugin from "src/main";
import { parsePageMetaFromFrontmatter } from "src/page/pageMetadata";
import { getThemeDescriptor } from "src/themes/themeRegistry";
import type { PageFont } from "src/types";
import MarkdownTopBar from "src/ui/page/MarkdownTopBar.svelte";
import PageHeader from "src/ui/page/PageHeader.svelte";
import { mount, unmount } from "svelte";

interface MountedLeafChrome {
    filePath: string;
    showBreadcrumbs: boolean;
    showPageHeader: boolean;
    topBarHost?: HTMLElement;
    topBarInstance?: { setFile?: (nextFile: TFile) => void };
    editorHeaderHost?: HTMLElement;
    editorHeaderInstance?: { refresh?: (nextFile?: TFile) => void };
    previewHeaderHost?: HTMLElement;
    previewHeaderInstance?: { refresh?: (nextFile?: TFile) => void };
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

        const activeTheme = this.plugin.settings.enablePustakamTheme
            ? getThemeDescriptor(this.plugin.settings.theme)
            : null;
        const showPageHeader =
            this.plugin.settings.showPageHeader &&
            !(activeTheme?.hidePageHeader ?? false);

        const font: PageFont = meta.font ?? this.plugin.settings.defaultFont;
        const smallText =
            meta.smallText ?? this.plugin.settings.defaultSmallText;
        const fullWidth =
            meta.fullWidth ?? this.plugin.settings.defaultFullWidth;
        const locked = Boolean(meta.locked);
        setEditorLocked(view.editor, locked);
        setTaskCheckboxesLocked(containerEl, locked);
        const showBreadcrumbs = this.plugin.settings.showBreadcrumbs;

        containerEl.addClass("pustakam-page-leaf");
        containerEl.toggleClass("pustakam-font-serif", font === "serif");
        containerEl.toggleClass("pustakam-font-mono", font === "mono");
        containerEl.toggleClass("pustakam-small-text", smallText);
        containerEl.toggleClass("pustakam-full-width", fullWidth);
        containerEl.toggleClass("pustakam-locked", locked);
        containerEl.toggleClass("pustakam-has-header", showPageHeader);
        containerEl.toggleClass("pustakam-leaf-has-topbar", showBreadcrumbs);

        this.activeLeaves.add(leaf);
        const prev = this.mounted.get(leaf);

        if (
            prev &&
            prev.filePath === file.path &&
            prev.showBreadcrumbs === showBreadcrumbs &&
            prev.showPageHeader === showPageHeader &&
            (!showBreadcrumbs || prev.topBarHost?.isConnected) &&
            (!showPageHeader ||
                prev.editorHeaderHost?.isConnected ||
                prev.previewHeaderHost?.isConnected)
        ) {
            prev.topBarInstance?.setFile?.(file);
            this.plugin.uiState.notifyFile(file.path);
            return;
        }

        this.unmountChrome(prev);

        const record: MountedLeafChrome = {
            filePath: file.path,
            showBreadcrumbs,
            showPageHeader,
        };

        if (showBreadcrumbs) {
            const topBarHost = createDiv({ cls: "pustakam-topbar-host" });
            const viewContent = containerEl.querySelector(".view-content");
            if (viewContent && viewContent.parentElement) {
                viewContent.parentElement.insertBefore(topBarHost, viewContent);
            } else {
                containerEl.prepend(topBarHost);
            }

            record.topBarHost = topBarHost;
            record.topBarInstance = mount(MarkdownTopBar, {
                target: topBarHost,
                props: {
                    plugin: this.plugin,
                    leaf,
                    file,
                    onUpdatePageSetting: (
                        targetFile: TFile,
                        key: string,
                        value: unknown
                    ) => this.updatePageSetting(targetFile, key, value),
                },
            }) as unknown as { setFile?: (nextFile: TFile) => void };
        }

        if (showPageHeader) {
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
        this.plugin.uiState.notifyFile(file.path);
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
        if (leaf.view instanceof MarkdownView) {
            setEditorLocked(leaf.view.editor, false);
        }
        const record = this.mounted.get(leaf);
        this.unmountChrome(record);
        this.mounted.delete(leaf);
        this.activeLeaves.delete(leaf);

        const el = leaf.view?.containerEl;
        if (el) {
            setTaskCheckboxesLocked(el, false);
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

<script lang="ts">
    import { MarkdownView, TFile, type WorkspaceLeaf } from "obsidian";
    import { FRONTMATTER_KEYS } from "src/constants";
    import type PustakamPlugin from "src/main";
    import { parsePageMetaFromFrontmatter } from "src/page/pageMetadata";
    import { getThemeDescriptor } from "src/themes/themeRegistry";
    import type { BreadcrumbItem, PageFont } from "src/types";
    import TopBar from "src/ui/page/TopBar.svelte";
    import { executeObsidianCommand } from "src/utils/obsidianInternals";

    interface Props {
        plugin: PustakamPlugin;
        leaf: WorkspaceLeaf;
        file: TFile;
        onUpdatePageSetting: (
            file: TFile,
            key: string,
            value: unknown
        ) => Promise<void>;
    }

    let { plugin, leaf, file, onUpdatePageSetting }: Props = $props();

    let fileOverride = $state<TFile | null>(null);
    let currentFile = $derived(fileOverride ?? file);

    export function setFile(nextFile: TFile): void {
        fileOverride = nextFile;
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

    let snapshot = $derived.by(() => {
        const target = currentFile;
        plugin.uiState.settings.track();
        plugin.uiState.trackFile(target.path);

        const cache = plugin.app.metadataCache.getFileCache(target);
        const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
        const meta = parsePageMetaFromFrontmatter(fm, target.basename);

        const view = leaf.view instanceof MarkdownView ? leaf.view : null;
        const isReadingMode = view ? view.getMode() === "preview" : false;
        const wordCount = view ? countWords(view.data ?? "") : 0;
        const font: PageFont = meta.font ?? plugin.settings.defaultFont;
        const smallText = meta.smallText ?? plugin.settings.defaultSmallText;
        const fullWidth = meta.fullWidth ?? plugin.settings.defaultFullWidth;
        const showProperties =
            meta.showProperties ?? plugin.settings.showPageProperties;
        const locked = Boolean(meta.locked);
        const tetherEnabled = plugin.settings.enableTether;
        const supportsPeek = plugin.supportsPeekDrawers();
        const supportsPageLayout =
            !plugin.settings.enablePustakamTheme ||
            !getThemeDescriptor(plugin.settings.theme).hidePageHeader;
        const hasPageHeader =
            supportsPageLayout && plugin.settings.showPageHeader;
        const isTether = tetherEnabled && Boolean(meta.tether);
        const breadcrumbs = plugin.folderNoteService.getBreadcrumbs(target);
        const lastEditedText = formatRelativeEditTime(target.stat.mtime);

        return {
            font,
            smallText,
            fullWidth,
            showProperties,
            locked,
            tetherEnabled,
            supportsPeek,
            supportsPageLayout,
            hasPageHeader,
            isTether,
            isReadingMode,
            wordCount,
            breadcrumbs,
            lastEditedText,
        };
    });

    let isFavorite = $derived(plugin.isFavorite(currentFile.path));
</script>

<TopBar
    breadcrumbs={snapshot.breadcrumbs}
    {isFavorite}
    isMarkdownPage={true}
    isReadingMode={snapshot.isReadingMode}
    font={snapshot.font}
    smallText={snapshot.smallText}
    fullWidth={snapshot.fullWidth}
    showProperties={snapshot.showProperties}
    locked={snapshot.locked}
    isTether={snapshot.isTether}
    wordCount={snapshot.wordCount}
    lastEditedText={snapshot.lastEditedText}
    onNavigateBack={() => executeObsidianCommand(plugin.app, "app:go-back")}
    onNavigateForward={() =>
        executeObsidianCommand(plugin.app, "app:go-forward")}
    onOpenBreadcrumb={(item: BreadcrumbItem, newTab = false) => {
        if (item.filePath) {
            void plugin.openPath(item.filePath, newTab);
        }
    }}
    onToggleFavorite={() => void plugin.toggleFavorite(currentFile.path)}
    onToggleMode={() => {
        const view = leaf.view;
        if (!(view instanceof MarkdownView)) return;
        const state = leaf.getViewState();
        const nextMode = view.getMode() === "preview" ? "source" : "preview";
        void leaf
            .setViewState({
                ...state,
                state: {
                    ...(state.state ?? {}),
                    mode: nextMode,
                },
            })
            .then(() => {
                plugin.uiState.notifyFile(currentFile.path);
                plugin.pageEnhancer.enhanceLeaf(leaf);
            });
    }}
    onOpenFocusRead={snapshot.tetherEnabled
        ? () => plugin.focusReaderManager.openFile(currentFile, leaf)
        : undefined}
    onImportArticle={snapshot.tetherEnabled
        ? () =>
              plugin.openImportArticle({
                  parentFile: currentFile,
                  defaultPlacement: "subpage",
              })
        : undefined}
    onOpenSidePeek={snapshot.supportsPeek
        ? () => void plugin.sidePeekManager.openFile(currentFile, "side", leaf)
        : undefined}
    onFontChange={(nextFont: PageFont) =>
        void onUpdatePageSetting(currentFile, FRONTMATTER_KEYS.font, nextFont)}
    onToggleSmallText={() =>
        void onUpdatePageSetting(
            currentFile,
            FRONTMATTER_KEYS.smallText,
            !snapshot.smallText
        )}
    onToggleFullWidth={snapshot.supportsPageLayout
        ? () =>
              void onUpdatePageSetting(
                  currentFile,
                  FRONTMATTER_KEYS.fullWidth,
                  !snapshot.fullWidth
              )
        : undefined}
    onToggleShowProperties={snapshot.hasPageHeader
        ? () =>
              void onUpdatePageSetting(
                  currentFile,
                  FRONTMATTER_KEYS.showProperties,
                  !snapshot.showProperties
              )
        : undefined}
    onToggleLocked={() =>
        void onUpdatePageSetting(
            currentFile,
            FRONTMATTER_KEYS.locked,
            !snapshot.locked
        )}
    onAddSubpage={() => {
        void plugin.folderNoteService
            .createSubpage(currentFile, "Untitled")
            .then(async ({ child }) => {
                plugin.refreshSidebar();
                await plugin.openPath(child.path);
            });
    }}
    onDuplicate={() => {
        void plugin.folderNoteService
            .duplicateFile(currentFile)
            .then(async (copy) => {
                plugin.refreshSidebar();
                await plugin.openPath(copy.path);
            });
    }}
    onDelete={() => {
        void plugin.app.fileManager
            .trashFile(currentFile)
            .then(() => plugin.refreshSidebar());
    }}
/>

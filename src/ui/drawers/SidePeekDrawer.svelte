<script lang="ts">
    import { TFile, type WorkspaceLeaf } from "obsidian";
    import { FRONTMATTER_KEYS } from "src/constants";
    import { splitFrontmatter } from "src/editor/frontmatterSplit";
    import {
        createEmbeddedLiveEditor,
        type EmbeddedLiveEditor,
    } from "src/editor/liveEditor";
    import type PustakamPlugin from "src/main";
    import { parsePageMetaFromFrontmatter } from "src/page/pageMetadata";
    import type { PageFont, PageMeta, PeekMode } from "src/types";
    import { autoResize } from "src/ui/actions/autoResize";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";
    import { hasOpenPopover } from "src/ui/components/popoverManager";
    import PageHeader from "src/ui/page/PageHeader.svelte";
    import PageStylePopover from "src/ui/popups/PageStylePopover.svelte";

    interface Props {
        plugin: PustakamPlugin;
        file: TFile;
        leaf: WorkspaceLeaf;
        mode: PeekMode;
        widthPx: number;
        isVisible: () => boolean;
        onChangeMode: (mode: PeekMode) => void;
        onResize: (widthPx: number) => void;
        onResizeCommit?: (widthPx: number) => void;
        onOpenFullPage: (newTab?: boolean) => void;
        onClose: () => void;
    }

    let {
        plugin,
        file,
        leaf,
        mode,
        widthPx,
        isVisible,
        onChangeMode,
        onResize,
        onResizeCommit,
        onOpenFullPage,
        onClose,
    }: Props = $props();

    let bodyText = $state("");
    let rawFrontmatter = $state("");
    let meta = $state<PageMeta>({});
    let styleMenuOpen = $state(false);
    let menuBtnEl = $state<HTMLButtonElement | null>(null);
    let liveHostEl = $state<HTMLElement | null>(null);
    let fallbackEditorEl = $state<HTMLTextAreaElement | null>(null);
    let useFallback = $state(false);
    let isResizing = $state(false);
    let reloadNonce = $state(0);
    let tetherEnabled = $state(false);
    let pageHeaderRef = $state<{ refresh?: (nextFile?: TFile) => void } | null>(
        null
    );
    let liveEditor: EmbeddedLiveEditor | null = null;
    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    let dirty = false;

    let isFavorite = $derived(plugin.isFavorite(file.path));
    let activeFont = $derived.by<PageFont>(() => {
        plugin.uiState.settings.track();
        return meta.font ?? plugin.settings.defaultFont;
    });
    let activeSmallText = $derived.by(() => {
        plugin.uiState.settings.track();
        return meta.smallText ?? plugin.settings.defaultSmallText;
    });
    let activeFullWidth = $derived.by(() => {
        plugin.uiState.settings.track();
        return meta.fullWidth ?? plugin.settings.defaultFullWidth;
    });
    let activeShowProperties = $derived.by(() => {
        plugin.uiState.settings.track();
        return meta.showProperties ?? plugin.settings.showPageProperties;
    });
    let activeLocked = $derived(Boolean(meta.locked));
    let isTether = $derived(Boolean(meta.tether));
    let wordCount = $derived(
        bodyText.trim().split(/\s+/).filter(Boolean).length
    );

    function formatLastEdited(mtime: number): string {
        if (!mtime) return "";
        const mins = Math.floor((Date.now() - mtime) / 60000);
        if (mins < 1) return "just now";
        if (mins < 60) return `${mins}m ago`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours}h ago`;
        return new Date(mtime).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
        });
    }

    let lastEditedText = $derived(formatLastEdited(file.stat.mtime));

    function refreshMeta(nextFile?: TFile): void {
        const target = nextFile ?? file;
        tetherEnabled = plugin.settings.enableTether;
        const cache = plugin.app.metadataCache.getFileCache(target);
        meta = parsePageMetaFromFrontmatter(
            cache?.frontmatter,
            target.basename
        );
        liveEditor?.setReadOnly(Boolean(meta.locked));
        pageHeaderRef?.refresh?.(target);
    }

    export function refreshSettings(): void {
        refreshMeta();
    }

    export function refreshFile(nextFile?: TFile): void {
        refreshMeta(nextFile);
    }

    async function persistBody(targetFile: TFile = file): Promise<void> {
        if (!dirty) return;
        dirty = false;
        const latestBody = liveEditor ? liveEditor.getValue() : bodyText;
        const currentFull = await plugin.app.vault.read(targetFile);
        const latestSplit = splitFrontmatter(currentFull);
        rawFrontmatter = latestSplit.fm;
        const nextContent = `${rawFrontmatter}${latestBody}`;
        if (nextContent !== currentFull) {
            await plugin.app.vault.modify(targetFile, nextContent);
        }
    }

    function scheduleSave(): void {
        dirty = true;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            void persistBody();
        }, 300);
    }

    async function mountLiveBody(
        targetFile: TFile,
        isCancelled: () => boolean
    ): Promise<void> {
        if (saveTimer) {
            clearTimeout(saveTimer);
            saveTimer = null;
        }
        await persistBody(targetFile);
        if (isCancelled()) return;

        liveEditor?.destroy();
        liveEditor = null;
        useFallback = false;

        refreshMeta();
        const full = await plugin.app.vault.read(targetFile);
        if (isCancelled() || !liveHostEl) return;

        const split = splitFrontmatter(full);
        rawFrontmatter = split.fm;
        bodyText = split.body;

        liveHostEl.empty();

        const created = createEmbeddedLiveEditor(
            plugin.app,
            liveHostEl,
            targetFile,
            split.body,
            (nextVal) => {
                bodyText = nextVal;
                plugin.frontmatterHistory.recordBodyEdit(targetFile.path);
                scheduleSave();
            },
            Boolean(meta.locked)
        );

        if (isCancelled()) {
            created?.destroy();
            return;
        }

        if (created) {
            liveEditor = created;
        } else {
            useFallback = true;
        }
    }

    $effect(() => {
        const currentFile = file;
        const host = liveHostEl;
        void reloadNonce;
        if (!host) return;
        let cancelled = false;
        void mountLiveBody(currentFile, () => cancelled);
        return () => {
            cancelled = true;
            if (saveTimer) {
                clearTimeout(saveTimer);
                saveTimer = null;
            }
            if (dirty) {
                void persistBody(currentFile);
            }
            liveEditor?.destroy();
            liveEditor = null;
        };
    });

    function focusBody(): void {
        if (activeLocked) return;
        if (liveEditor) {
            liveEditor.focus();
        } else {
            fallbackEditorEl?.focus();
        }
    }

    async function handleClose(): Promise<void> {
        if (saveTimer) {
            clearTimeout(saveTimer);
            saveTimer = null;
        }
        await persistBody();
        onClose();
    }

    async function updatePageSetting(
        key: string,
        value: unknown
    ): Promise<void> {
        await plugin.app.fileManager.processFrontMatter(
            file,
            (fm: Record<string, unknown>) => {
                fm[key] = value;
            }
        );
        refreshMeta();
        plugin.refreshPageLeaf(file);
    }

    async function handleOpenFocusRead(): Promise<void> {
        if (saveTimer) {
            clearTimeout(saveTimer);
            saveTimer = null;
        }
        await persistBody();
        plugin.focusReaderManager.openFile(file, leaf);
    }

    async function handleImportArticle(): Promise<void> {
        if (saveTimer) {
            clearTimeout(saveTimer);
            saveTimer = null;
        }
        await persistBody();
        plugin.openImportArticle({
            parentFile: file,
            defaultPlacement: "subpage",
            openTargetInWorkspace: false,
            onImported: () => {
                reloadNonce += 1;
                refreshMeta();
            },
        });
    }

    let overlayEl = $state<HTMLElement | null>(null);

    function startResize(event: MouseEvent): void {
        if (mode !== "side") return;
        event.preventDefault();
        isResizing = true;
        const startX = event.clientX;
        const startWidth = widthPx;
        const hostWidth = overlayEl?.clientWidth || window.innerWidth;
        let latestWidth = startWidth;

        const onMove = (e: MouseEvent) => {
            const delta = startX - e.clientX;
            const next = Math.min(
                Math.max(400, startWidth + delta),
                Math.max(420, Math.floor(hostWidth * 0.9))
            );
            latestWidth = next;
            onResize(next);
        };

        const onUp = () => {
            isResizing = false;
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
            onResizeCommit?.(latestWidth);
        };

        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
    }

    function handleKeydown(event: KeyboardEvent): void {
        if (!isVisible()) return;
        if (event.key === "Escape") {
            if (hasOpenPopover()) return;
            const slashOpen = Boolean(
                document.querySelector(".suggestion-container")
            );
            if (slashOpen) return;
            event.preventDefault();
            if (styleMenuOpen) {
                styleMenuOpen = false;
            } else {
                void handleClose();
            }
        }
    }
</script>

<svelte:window onkeydown={handleKeydown} />

<div
    bind:this={overlayEl}
    class="n-peek-overlay pustakam-scope"
    class:is-center={mode === "center"}
    class:is-resizing={isResizing}
>
    {#if mode === "center"}
        <button
            type="button"
            class="n-peek-backdrop"
            aria-label="Close center peek"
            onclick={() => void handleClose()}
        ></button>
    {/if}

    <aside
        class="n-peek-panel"
        class:is-side={mode === "side"}
        class:is-center={mode === "center"}
        class:is-serif={activeFont === "serif"}
        class:is-mono={activeFont === "mono"}
        class:is-small={activeSmallText}
        style:width={mode === "side" ? `${widthPx}px` : undefined}
        aria-label="Page peek drawer"
    >
        {#if mode === "side"}
            <button
                type="button"
                class="n-resize-handle"
                aria-label="Resize side peek drawer"
                tabindex="-1"
                onmousedown={startResize}
            ></button>
        {/if}

        <div class="n-peek-topbar">
            <div class="n-peek-topbar-left">
                <button
                    type="button"
                    class="pustakam-btn n-peek-icon-btn"
                    title="Close peek (Esc)"
                    onclick={() => void handleClose()}
                >
                    <span class="n-ico-sm" use:lucide={"chevrons-right"}></span>
                </button>
                <button
                    type="button"
                    class="pustakam-btn n-peek-icon-btn"
                    title="Open as full page (⌘-click for new tab)"
                    onclick={(e) => onOpenFullPage(e.metaKey || e.ctrlKey)}
                >
                    <span class="n-ico-sm" use:lucide={"maximize-2"}></span>
                </button>
                <div class="n-peek-mode-pill">
                    <button
                        type="button"
                        class="n-mode-seg"
                        class:is-active={mode === "side"}
                        title="Side peek"
                        onclick={() => onChangeMode("side")}
                    >
                        <span class="n-ico-xs" use:lucide={"panel-right"}
                        ></span>
                    </button>
                    <button
                        type="button"
                        class="n-mode-seg"
                        class:is-active={mode === "center"}
                        title="Center peek"
                        onclick={() => onChangeMode("center")}
                    >
                        <span class="n-ico-xs" use:lucide={"square"}></span>
                    </button>
                </div>
            </div>

            <div class="n-peek-topbar-right">
                {#if tetherEnabled}
                    {#if isTether}
                        <button
                            type="button"
                            class="n-tether-badge"
                            title="Open in focus read"
                            onclick={() => void handleOpenFocusRead()}
                        >
                            <span class="n-ico-xs" use:lucide={"scan-text"}
                            ></span>
                            <span>Tether</span>
                        </button>
                    {/if}

                    <button
                        type="button"
                        class="pustakam-btn n-peek-icon-btn"
                        title="Focus read"
                        onclick={() => void handleOpenFocusRead()}
                    >
                        <span class="n-ico-sm" use:lucide={"scan-text"}></span>
                    </button>

                    <button
                        type="button"
                        class="pustakam-btn n-peek-icon-btn"
                        title="Import article"
                        onclick={() => void handleImportArticle()}
                    >
                        <span class="n-ico-sm" use:lucide={"file-down"}></span>
                    </button>
                {/if}

                <button
                    type="button"
                    class="pustakam-btn n-peek-icon-btn"
                    class:is-starred={isFavorite}
                    title={isFavorite
                        ? "Remove from Favorites"
                        : "Add to Favorites"}
                    onclick={() => void plugin.toggleFavorite(file.path)}
                >
                    <span class="n-ico-sm" use:lucide={"star"}></span>
                </button>

                <div class="n-peek-menu-anchor">
                    <button
                        bind:this={menuBtnEl}
                        type="button"
                        class="pustakam-btn n-peek-icon-btn"
                        class:is-active={styleMenuOpen}
                        title="Page style & options"
                        onclick={() => (styleMenuOpen = !styleMenuOpen)}
                    >
                        <span class="n-ico-sm" use:lucide={"more-horizontal"}
                        ></span>
                    </button>

                    <Popover
                        open={styleMenuOpen}
                        anchor={menuBtnEl}
                        align="end"
                        role="menu"
                        ariaLabel="Page style and options"
                        onClose={() => (styleMenuOpen = false)}
                    >
                        <PageStylePopover
                            font={activeFont}
                            smallText={activeSmallText}
                            fullWidth={activeFullWidth}
                            showProperties={activeShowProperties}
                            locked={activeLocked}
                            {wordCount}
                            {lastEditedText}
                            onFontChange={(f: PageFont) =>
                                void updatePageSetting(
                                    FRONTMATTER_KEYS.font,
                                    f
                                )}
                            onToggleSmallText={() =>
                                void updatePageSetting(
                                    FRONTMATTER_KEYS.smallText,
                                    !activeSmallText
                                )}
                            onToggleFullWidth={() =>
                                void updatePageSetting(
                                    FRONTMATTER_KEYS.fullWidth,
                                    !activeFullWidth
                                )}
                            onToggleShowProperties={() =>
                                void updatePageSetting(
                                    FRONTMATTER_KEYS.showProperties,
                                    !activeShowProperties
                                )}
                            onToggleLocked={() =>
                                void updatePageSetting(
                                    FRONTMATTER_KEYS.locked,
                                    !activeLocked
                                )}
                            onAddSubpage={() => {
                                void plugin.folderNoteService
                                    .createSubpage(file, "Untitled")
                                    .then(async ({ child }) => {
                                        plugin.refreshSidebar();
                                        await plugin.sidePeekManager.openFile(
                                            child,
                                            mode,
                                            leaf
                                        );
                                    });
                            }}
                            onDuplicate={() => {
                                void plugin.folderNoteService
                                    .duplicateFile(file)
                                    .then(async (copy) => {
                                        plugin.refreshSidebar();
                                        await plugin.sidePeekManager.openFile(
                                            copy,
                                            mode,
                                            leaf
                                        );
                                    });
                            }}
                            onDelete={() => {
                                void plugin.app.fileManager
                                    .trashFile(file)
                                    .then(() => {
                                        plugin.refreshSidebar();
                                        onClose();
                                    });
                            }}
                            onClose={() => (styleMenuOpen = false)}
                        />
                    </Popover>
                </div>
            </div>
        </div>

        <div class="n-peek-scroll pustakam-scroll">
            <PageHeader
                bind:this={pageHeaderRef}
                {plugin}
                {file}
                compact={true}
                onEnterTitle={focusBody}
            />

            <div class="n-peek-body">
                <div
                    class="n-peek-live-editor"
                    class:is-locked={activeLocked}
                    class:is-hidden={useFallback}
                    bind:this={liveHostEl}
                ></div>

                {#if useFallback}
                    <textarea
                        bind:this={fallbackEditorEl}
                        class="n-peek-editor"
                        rows="6"
                        use:autoResize={bodyText}
                        bind:value={bodyText}
                        placeholder="Press / to insert blocks"
                        readonly={activeLocked}
                        oninput={scheduleSave}
                        onblur={() => void persistBody()}
                    ></textarea>
                {/if}
            </div>
        </div>
    </aside>
</div>

<style>
    .n-peek-overlay {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 45;
        display: flex;
        justify-content: flex-end;
    }

    .n-peek-overlay.is-center {
        align-items: center;
        justify-content: center;
        pointer-events: auto;
    }

    .n-peek-overlay.is-resizing {
        user-select: none;
        cursor: col-resize;
    }

    .n-peek-backdrop {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        background-color: var(--n-bg-backdrop);
        z-index: 1;
        cursor: default;
    }

    .n-peek-panel {
        pointer-events: auto;
        position: relative;
        z-index: 2;
        background-color: var(--n-bg);
        color: var(--n-text);
        font-family: var(--pustakam-font-sans);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .n-peek-panel.is-serif {
        font-family: var(--pustakam-font-serif);
    }

    .n-peek-panel.is-mono {
        font-family: var(--pustakam-font-mono);
    }

    .n-peek-panel.is-side {
        height: 100%;
        max-width: 92%;
        min-width: 380px;
        border-left: 1px solid var(--n-border);
        box-shadow: var(--n-shadow-drawer);
        animation: n-slide-in 0.16s ease-out;
    }

    .n-peek-panel.is-center {
        width: min(920px, 90%);
        height: min(86vh, 90%);
        border-radius: 12px;
        box-shadow: var(--n-shadow-popover);
        animation: n-pop-in 0.14s ease-out;
    }

    @keyframes n-slide-in {
        from {
            transform: translateX(36px);
            opacity: 0.6;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }

    @keyframes n-pop-in {
        from {
            transform: scale(0.97);
            opacity: 0;
        }
        to {
            transform: scale(1);
            opacity: 1;
        }
    }

    .n-resize-handle {
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 5px;
        height: 100%;
        cursor: col-resize;
        z-index: 10;
    }

    .n-resize-handle:hover {
        background-color: var(--n-accent-border);
    }

    .n-peek-topbar {
        height: 44px;
        padding: 0 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-shrink: 0;
        font-family: var(--pustakam-font-sans);
    }

    .n-peek-topbar-left,
    .n-peek-topbar-right {
        display: flex;
        align-items: center;
        gap: 3px;
    }

    .n-peek-icon-btn {
        width: 28px;
        height: 28px;
        padding: 0;
        justify-content: center;
    }

    .n-tether-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 22px;
        padding: 0 8px;
        margin-right: 4px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 500;
        color: var(--n-pill-green-fg);
        background-color: var(--n-pill-green-bg);
        cursor: pointer;
    }

    .n-tether-badge:hover {
        filter: brightness(0.95);
    }

    .n-peek-icon-btn.is-starred {
        color: #f2b824;
    }

    .n-peek-icon-btn.is-starred :global(svg) {
        fill: #f2b824;
    }

    .n-peek-mode-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px;
        margin-left: 4px;
        border-radius: 5px;
        background-color: var(--n-bg-hover);
    }

    .n-mode-seg {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 24px;
        height: 22px;
        padding: 0;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-mode-seg.is-active {
        background-color: var(--n-bg-elevated);
        color: var(--n-text);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }

    .n-peek-menu-anchor {
        position: relative;
    }

    .n-peek-scroll {
        flex: 1;
        overflow-y: auto;
    }

    .n-peek-body {
        padding: 8px 48px 64px;
    }

    .n-peek-editor {
        width: 100%;
        min-height: 280px;
        border: none !important;
        box-shadow: none !important;
        padding: 0 !important;
        background: transparent !important;
        color: var(--n-text);
        font-family: inherit;
        font-size: 16px;
        line-height: 1.6;
        resize: none;
        overflow: hidden;
        outline: none !important;
    }

    .n-peek-panel.is-small .n-peek-editor {
        font-size: 14px;
    }

    .n-ico-sm :global(svg) {
        width: 16px;
        height: 16px;
    }

    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

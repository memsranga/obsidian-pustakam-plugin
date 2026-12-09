<script lang="ts">
    import type { BreadcrumbItem, PageFont } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";
    import PageStylePopover from "src/ui/popups/PageStylePopover.svelte";

    interface Props {
        breadcrumbs: BreadcrumbItem[];
        isFavorite: boolean;
        isMarkdownPage: boolean;
        isReadingMode?: boolean;
        font?: PageFont;
        smallText?: boolean;
        fullWidth?: boolean;
        showProperties?: boolean;
        locked?: boolean;
        isTether?: boolean;
        wordCount?: number;
        lastEditedText?: string;
        onNavigateBack: () => void;
        onNavigateForward: () => void;
        onOpenBreadcrumb: (item: BreadcrumbItem, newTab?: boolean) => void;
        onToggleFavorite: () => void;
        onToggleMode?: () => void;
        onOpenFocusRead?: () => void;
        onImportArticle?: () => void;
        onOpenSidePeek?: () => void;
        onFontChange?: (font: PageFont) => void;
        onToggleSmallText?: () => void;
        onToggleFullWidth?: () => void;
        onToggleShowProperties?: () => void;
        onToggleLocked?: () => void;
        onAddSubpage?: () => void;
        onDuplicate?: () => void;
        onDelete?: () => void;
    }

    let {
        breadcrumbs,
        isFavorite,
        isMarkdownPage,
        isReadingMode = false,
        font = "default",
        smallText = false,
        fullWidth = false,
        showProperties = true,
        locked = false,
        isTether = false,
        wordCount = 0,
        lastEditedText = "",
        onNavigateBack,
        onNavigateForward,
        onOpenBreadcrumb,
        onToggleFavorite,
        onToggleMode,
        onOpenFocusRead,
        onImportArticle,
        onOpenSidePeek,
        onFontChange,
        onToggleSmallText,
        onToggleFullWidth,
        onToggleShowProperties,
        onToggleLocked,
        onAddSubpage,
        onDuplicate,
        onDelete,
    }: Props = $props();

    let styleMenuOpen = $state(false);
    let menuBtnEl = $state<HTMLButtonElement | null>(null);
</script>

<div class="n-topbar pustakam-scope">
    <div class="n-topbar-left">
        <button
            type="button"
            class="n-topbar-icon-btn"
            title="Navigate back"
            onclick={onNavigateBack}
        >
            <span class="n-icon-sm" use:lucide={"arrow-left"}></span>
        </button>
        <button
            type="button"
            class="n-topbar-icon-btn"
            title="Navigate forward"
            onclick={onNavigateForward}
        >
            <span class="n-icon-sm" use:lucide={"arrow-right"}></span>
        </button>

        <nav class="n-breadcrumbs" aria-label="Breadcrumb">
            {#each breadcrumbs as crumb, idx (crumb.id)}
                {#if idx > 0}
                    <span class="n-crumb-sep" aria-hidden="true">
                        <span class="n-crumb-sep-slash">/</span>
                        <span
                            class="n-crumb-sep-chevron"
                            use:lucide={"chevron-right"}
                        ></span>
                    </span>
                {/if}
                <button
                    type="button"
                    class="n-crumb-btn"
                    class:is-current={idx === breadcrumbs.length - 1}
                    onclick={(e) =>
                        onOpenBreadcrumb(crumb, e.metaKey || e.ctrlKey)}
                >
                    {#if crumb.icon?.kind === "emoji"}
                        <span class="n-crumb-emoji">{crumb.icon.value}</span>
                    {:else if crumb.icon?.kind === "lucide"}
                        <span class="n-icon-xs" use:lucide={crumb.icon.value}
                        ></span>
                    {:else if crumb.kind === "database"}
                        <span class="n-icon-xs" use:lucide={"table-2"}></span>
                    {/if}
                    <span class="n-crumb-text">{crumb.title}</span>
                </button>
            {/each}
        </nav>
    </div>

    <div class="n-topbar-right">
        {#if lastEditedText}
            <span class="n-edited-meta">Edited {lastEditedText}</span>
        {/if}

        {#if isTether && onOpenFocusRead}
            <button
                type="button"
                class="n-tether-badge"
                title="Open in focus read"
                onclick={onOpenFocusRead}
            >
                <span class="n-icon-xs" use:lucide={"scan-text"}></span>
                <span>Tether</span>
            </button>
        {/if}

        {#if locked}
            <button
                type="button"
                class="n-locked-badge"
                title="Unlock to edit"
                aria-label="Unlock to edit"
                onclick={onToggleLocked}
            >
                <span class="n-icon-xs" use:lucide={"lock"}></span>
                <span>Locked</span>
            </button>
        {/if}

        {#if isMarkdownPage && onToggleMode}
            <button
                type="button"
                class="n-topbar-icon-btn"
                title={isReadingMode
                    ? "Switch to edit mode"
                    : "Switch to reading view"}
                onclick={onToggleMode}
            >
                <span
                    class="n-icon-sm"
                    use:lucide={isReadingMode ? "pencil" : "book-open"}
                ></span>
            </button>
        {/if}

        {#if isMarkdownPage && onOpenFocusRead}
            <button
                type="button"
                class="n-topbar-icon-btn"
                title="Focus read"
                onclick={onOpenFocusRead}
            >
                <span class="n-icon-sm" use:lucide={"scan-text"}></span>
            </button>
        {/if}

        {#if isMarkdownPage && onImportArticle}
            <button
                type="button"
                class="n-topbar-icon-btn"
                title="Import article"
                onclick={onImportArticle}
            >
                <span class="n-icon-sm" use:lucide={"file-down"}></span>
            </button>
        {/if}

        {#if isMarkdownPage && onOpenSidePeek}
            <button
                type="button"
                class="n-topbar-icon-btn"
                title="Open in side peek"
                onclick={onOpenSidePeek}
            >
                <span class="n-icon-sm" use:lucide={"panel-right-open"}></span>
            </button>
        {/if}

        <button
            type="button"
            class="n-topbar-icon-btn"
            class:is-starred={isFavorite}
            title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
            onclick={onToggleFavorite}
        >
            <span class="n-icon-sm" use:lucide={"star"}></span>
        </button>

        {#if isMarkdownPage}
            <div class="n-menu-anchor">
                <button
                    bind:this={menuBtnEl}
                    type="button"
                    class="n-topbar-icon-btn"
                    class:is-open={styleMenuOpen}
                    title="Page style & options"
                    onclick={() => (styleMenuOpen = !styleMenuOpen)}
                >
                    <span class="n-icon-sm" use:lucide={"more-horizontal"}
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
                        {font}
                        {smallText}
                        {fullWidth}
                        {showProperties}
                        {locked}
                        {wordCount}
                        {lastEditedText}
                        onFontChange={(f: PageFont) => onFontChange?.(f)}
                        onToggleSmallText={() => onToggleSmallText?.()}
                        {onToggleFullWidth}
                        {onToggleShowProperties}
                        onToggleLocked={() => onToggleLocked?.()}
                        onAddSubpage={() => onAddSubpage?.()}
                        onDuplicate={() => onDuplicate?.()}
                        onDelete={() => onDelete?.()}
                        onClose={() => (styleMenuOpen = false)}
                    />
                </Popover>
            </div>
        {:else if onDuplicate || onDelete}
            <div class="n-menu-anchor">
                <button
                    bind:this={menuBtnEl}
                    type="button"
                    class="n-topbar-icon-btn"
                    class:is-open={styleMenuOpen}
                    title="Database options"
                    onclick={() => (styleMenuOpen = !styleMenuOpen)}
                >
                    <span class="n-icon-sm" use:lucide={"more-horizontal"}
                    ></span>
                </button>

                <Popover
                    open={styleMenuOpen}
                    anchor={menuBtnEl}
                    align="end"
                    role="menu"
                    ariaLabel="Database options"
                    onClose={() => (styleMenuOpen = false)}
                >
                    <div class="n-db-actions-pop">
                        {#if onDuplicate}
                            <button
                                type="button"
                                class="n-db-act-item"
                                onclick={() => {
                                    styleMenuOpen = false;
                                    onDuplicate();
                                }}
                            >
                                <span class="n-icon-xs" use:lucide={"copy"}
                                ></span>
                                <span>Duplicate database</span>
                            </button>
                        {/if}
                        {#if onDelete}
                            <button
                                type="button"
                                class="n-db-act-item is-danger"
                                onclick={() => {
                                    styleMenuOpen = false;
                                    onDelete();
                                }}
                            >
                                <span class="n-icon-xs" use:lucide={"trash-2"}
                                ></span>
                                <span>Move to Trash</span>
                            </button>
                        {/if}
                    </div>
                </Popover>
            </div>
        {/if}
    </div>
</div>

<style>
    .n-topbar {
        height: 44px;
        min-height: 44px;
        padding: 0 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        background-color: var(--n-bg);
        color: var(--n-text);
        font-family: var(--pustakam-font-sans);
        position: relative;
        z-index: 25;
        flex-shrink: 0;
    }

    .n-topbar-left {
        display: flex;
        align-items: center;
        gap: 2px;
        min-width: 0;
        flex: 1;
    }

    .n-topbar-right {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
    }

    .n-topbar-icon-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 28px;
        height: 28px;
        padding: 0;
        border-radius: 5px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-secondary);
        cursor: pointer;
    }

    .n-topbar-icon-btn:hover,
    .n-topbar-icon-btn.is-open {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-topbar-icon-btn.is-starred {
        color: #f2b824;
    }

    .n-topbar-icon-btn.is-starred :global(svg) {
        fill: #f2b824;
    }

    .n-breadcrumbs {
        display: flex;
        align-items: center;
        gap: 2px;
        min-width: 0;
        margin-left: 4px;
        overflow: hidden;
    }

    .n-crumb-sep {
        color: var(--n-text-muted);
        font-size: 13px;
        padding: 0 2px;
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
        user-select: none;
    }

    .n-crumb-sep-chevron {
        display: none;
        align-items: center;
    }

    .n-crumb-sep-chevron :global(svg) {
        width: 12px;
        height: 12px;
        stroke-width: 1.8;
    }

    .n-crumb-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        max-width: 220px;
        flex-shrink: 0;
        padding: 3px 6px;
        border-radius: 4px;
        font-size: 13.5px;
        color: var(--n-text-secondary);
        cursor: pointer;
        white-space: nowrap;
        overflow: hidden;
    }

    .n-crumb-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-crumb-btn.is-current {
        color: var(--n-text);
        font-weight: 500;
        max-width: none;
        flex: 0 1 auto;
        min-width: 0;
    }

    .n-crumb-emoji {
        font-size: 14px;
        line-height: 1;
        flex-shrink: 0;
    }

    .n-crumb-text {
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .n-edited-meta {
        font-size: 13px;
        color: var(--n-text-muted);
        margin-right: 6px;
        white-space: nowrap;
        user-select: none;
    }

    @media (max-width: 640px) {
        .n-edited-meta {
            display: none;
        }
    }

    .n-tether-badge {
        appearance: none;
        border: none;
        box-shadow: none;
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

    .n-locked-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        margin-right: 4px;
        border-radius: 4px;
        font-size: 12px;
        color: var(--n-text-muted);
        background-color: var(--n-bg-hover);
        height: auto;
        border: 0;
        box-shadow: none;
        cursor: pointer;
    }

    .n-menu-anchor {
        position: relative;
    }

    .n-db-actions-pop {
        width: 196px;
        padding: 4px;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }

    .n-db-act-item {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        border-radius: 5px;
        font-size: 13px;
        color: var(--n-text);
    }

    .n-db-act-item:hover {
        background-color: var(--n-bg-hover);
    }

    .n-db-act-item.is-danger {
        color: var(--n-danger);
    }

    .n-icon-sm :global(svg) {
        width: 16px;
        height: 16px;
        stroke-width: 1.8;
    }

    .n-icon-xs :global(svg) {
        width: 13px;
        height: 13px;
        stroke-width: 1.8;
    }
</style>

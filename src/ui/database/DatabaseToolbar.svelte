<script lang="ts">
    import {
        DATABASE_VIEW_REGISTRY,
        getViewDescriptor,
    } from "src/database/viewRegistry";
    import type {
        DatabasePropertyType,
        DatabaseViewConfig,
        DatabaseViewType,
        ResolvedPropertyColumn,
        SortRule,
    } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";
    import PropertiesPopover from "./PropertiesPopover.svelte";
    import SortPopover from "./SortPopover.svelte";

    interface Props {
        views: DatabaseViewConfig[];
        activeViewIndex: number;
        columns: ResolvedPropertyColumn[];
        activeSorts: SortRule[];
        activeFilterCount: number;
        showFilterBar: boolean;
        searchQuery: string;
        onSelectView: (index: number) => void;
        onRenameView: (index: number, nextName: string) => void;
        onDeleteView: (index: number) => void;
        onAddView: (type: DatabaseViewType) => void;
        onToggleFilter: () => void;
        onChangeSorts: (next: SortRule[]) => void;
        onTogglePropVisibility: (key: string) => void;
        onChangePropType: (key: string, type: DatabasePropertyType) => void;
        onMoveColumn: (key: string, delta: -1 | 1) => void;
        onAddProperty: (name: string, type: DatabasePropertyType) => void;
        onSearchChange: (next: string) => void;
        onCreateRow: () => void;
    }

    let {
        views,
        activeViewIndex,
        columns,
        activeSorts,
        activeFilterCount,
        showFilterBar,
        searchQuery,
        onSelectView,
        onRenameView,
        onDeleteView,
        onAddView,
        onToggleFilter,
        onChangeSorts,
        onTogglePropVisibility,
        onChangePropType,
        onMoveColumn,
        onAddProperty,
        onSearchChange,
        onCreateRow,
    }: Props = $props();

    let renamingViewIndex = $state<number | null>(null);
    let viewRenameDraft = $state("");
    let searchOpen = $state(false);
    let addViewOpen = $state(false);
    let sortOpen = $state(false);
    let propsOpen = $state(false);
    let addViewBtnEl = $state<HTMLButtonElement | null>(null);
    let sortBtnEl = $state<HTMLButtonElement | null>(null);
    let propsBtnEl = $state<HTMLButtonElement | null>(null);

    let activeSortCount = $derived(activeSorts.length);

    function startRenameView(index: number, currentName: string): void {
        renamingViewIndex = index;
        viewRenameDraft = currentName;
    }

    function commitRenameView(): void {
        if (renamingViewIndex === null) return;
        const idx = renamingViewIndex;
        renamingViewIndex = null;
        const clean = viewRenameDraft.trim();
        if (!clean || clean === views[idx]?.name) return;
        onRenameView(idx, clean);
    }
</script>

<div class="n-db-toolbar">
    <div class="n-view-tabs">
        {#each views as view, idx (view.id)}
            <div
                class="n-view-tab-wrap"
                class:is-active={idx === activeViewIndex}
            >
                {#if renamingViewIndex === idx}
                    <input
                        class="n-view-rename-input"
                        type="text"
                        bind:value={viewRenameDraft}
                        onblur={commitRenameView}
                        onkeydown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                commitRenameView();
                            } else if (e.key === "Escape") {
                                renamingViewIndex = null;
                            }
                        }}
                    />
                {:else}
                    <button
                        type="button"
                        class="n-view-tab"
                        class:is-active={idx === activeViewIndex}
                        onclick={() => onSelectView(idx)}
                        ondblclick={() => startRenameView(idx, view.name)}
                    >
                        <span
                            class="n-ico-xs"
                            use:lucide={getViewDescriptor(view.type).icon}
                        ></span>
                        <span>{view.name}</span>
                    </button>
                {/if}
                {#if views.length > 1}
                    <button
                        type="button"
                        class="n-view-tab-del"
                        title="Remove view"
                        onclick={() => onDeleteView(idx)}
                    >
                        ×
                    </button>
                {/if}
            </div>
        {/each}

        <div class="n-pop-anchor">
            <button
                bind:this={addViewBtnEl}
                type="button"
                class="n-add-view-btn"
                title="Add view"
                onclick={() => (addViewOpen = !addViewOpen)}
            >
                <span class="n-ico-xs" use:lucide={"plus"}></span>
            </button>

            <Popover
                open={addViewOpen}
                anchor={addViewBtnEl}
                align="start"
                width={170}
                role="menu"
                ariaLabel="Add view"
                onClose={() => (addViewOpen = false)}
            >
                <div class="n-add-view-pop">
                    <div class="n-add-view-head">Add a view</div>
                    {#each DATABASE_VIEW_REGISTRY as desc (desc.type)}
                        <button
                            type="button"
                            class="n-add-view-opt"
                            onclick={() => {
                                addViewOpen = false;
                                onAddView(desc.type);
                            }}
                        >
                            <span class="n-ico-sm" use:lucide={desc.icon}
                            ></span>
                            <span>{desc.label}</span>
                        </button>
                    {/each}
                </div>
            </Popover>
        </div>
    </div>

    <div class="n-db-actions">
        <button
            type="button"
            class="pustakam-btn"
            class:is-active={showFilterBar || activeFilterCount > 0}
            onclick={onToggleFilter}
        >
            <span class="n-ico-xs" use:lucide={"list-filter"}></span>
            <span>Filter</span>
            {#if activeFilterCount > 0}
                <span class="n-badge">{activeFilterCount}</span>
            {/if}
        </button>

        <div class="n-pop-anchor">
            <button
                bind:this={sortBtnEl}
                type="button"
                class="pustakam-btn"
                class:is-active={activeSortCount > 0 || sortOpen}
                onclick={() => (sortOpen = !sortOpen)}
            >
                <span class="n-ico-xs" use:lucide={"arrow-up-down"}></span>
                <span>Sort</span>
                {#if activeSortCount > 0}
                    <span class="n-badge">{activeSortCount}</span>
                {/if}
            </button>
            <Popover
                open={sortOpen}
                anchor={sortBtnEl}
                align="end"
                ariaLabel="Sort rules"
                onClose={() => (sortOpen = false)}
            >
                <SortPopover
                    {columns}
                    sorts={activeSorts}
                    onChange={onChangeSorts}
                />
            </Popover>
        </div>

        <div class="n-pop-anchor">
            <button
                bind:this={propsBtnEl}
                type="button"
                class="pustakam-btn"
                class:is-active={propsOpen}
                onclick={() => (propsOpen = !propsOpen)}
            >
                <span class="n-ico-xs" use:lucide={"sliders-horizontal"}></span>
                <span>Properties</span>
            </button>
            <Popover
                open={propsOpen}
                anchor={propsBtnEl}
                align="end"
                ariaLabel="Database properties"
                onClose={() => (propsOpen = false)}
            >
                <PropertiesPopover
                    {columns}
                    onToggleVisibility={onTogglePropVisibility}
                    onChangeType={onChangePropType}
                    {onMoveColumn}
                    {onAddProperty}
                />
            </Popover>
        </div>

        {#if searchOpen}
            <div class="n-inline-search">
                <span class="n-ico-xs n-muted" use:lucide={"search"}></span>
                <input
                    type="text"
                    class="n-inline-search-input"
                    placeholder="Type to search..."
                    value={searchQuery}
                    oninput={(e) => onSearchChange(e.currentTarget.value)}
                    onkeydown={(e) => {
                        if (e.key === "Escape") {
                            onSearchChange("");
                            searchOpen = false;
                        }
                    }}
                />
                <button
                    type="button"
                    class="n-search-x"
                    onclick={() => {
                        onSearchChange("");
                        searchOpen = false;
                    }}
                >
                    ×
                </button>
            </div>
        {:else}
            <button
                type="button"
                class="pustakam-btn"
                title="Search database"
                onclick={() => (searchOpen = true)}
            >
                <span class="n-ico-xs" use:lucide={"search"}></span>
            </button>
        {/if}

        <button
            type="button"
            class="pustakam-btn pustakam-btn-primary n-new-btn"
            onclick={onCreateRow}
        >
            <span>New</span>
        </button>
    </div>
</div>

<style>
    .n-db-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        border-bottom: 1px solid var(--n-border);
        flex-wrap: wrap;
    }

    .n-view-tabs {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-wrap: wrap;
    }

    .n-view-tab-wrap {
        display: inline-flex;
        align-items: center;
        border-bottom: 2px solid transparent;
        margin-bottom: -1px;
    }

    .n-view-tab-wrap.is-active {
        border-bottom-color: var(--n-text);
    }

    .n-view-tab {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 34px;
        padding: 0 9px;
        border-radius: 5px 5px 0 0;
        font-size: 13.5px;
        font-weight: 500;
        color: var(--n-text-secondary);
        cursor: pointer;
    }

    .n-view-tab:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-view-tab.is-active {
        color: var(--n-text);
    }

    .n-view-rename-input {
        width: 110px;
        height: 24px;
        margin: 4px 4px;
        padding: 0 6px;
        border-radius: 4px;
        border: 1px solid var(--n-accent);
        background: var(--n-bg);
        color: var(--n-text);
        font-size: 13px;
        outline: none;
    }

    .n-view-tab-del {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 0 4px;
        font-size: 14px;
        color: var(--n-text-muted);
        cursor: pointer;
        opacity: 0;
    }

    .n-view-tab-wrap:hover .n-view-tab-del {
        opacity: 1;
    }

    .n-add-view-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 26px;
        height: 26px;
        padding: 0;
        margin-left: 2px;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-add-view-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-add-view-pop {
        padding: 6px;
    }

    .n-add-view-head {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--n-text-muted);
        padding: 4px 8px 6px;
    }

    .n-add-view-opt {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        border-radius: 4px;
        font-size: 13px;
        color: var(--n-text);
        cursor: pointer;
    }

    .n-add-view-opt:hover {
        background-color: var(--n-bg-hover);
    }

    .n-db-actions {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 4px 0;
    }

    .n-badge {
        font-size: 11px;
        font-weight: 600;
        padding: 0 5px;
        border-radius: 999px;
        background-color: var(--n-accent);
        color: #ffffff;
        line-height: 16px;
    }

    .n-inline-search {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 7px;
        border-radius: 5px;
        background-color: var(--n-bg-hover);
        border: 1px solid var(--n-border);
    }

    .n-inline-search-input {
        width: 150px;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 0;
        height: 22px;
        font-size: 13px;
        color: var(--n-text);
        outline: none;
    }

    .n-search-x {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 0 2px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-new-btn {
        height: 28px;
        padding: 0 11px;
        font-size: 13px;
        margin-left: 4px;
    }

    .n-pop-anchor {
        position: relative;
    }

    .n-muted {
        color: var(--n-text-muted);
    }

    .n-ico-sm :global(svg) {
        width: 14px;
        height: 14px;
    }

    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

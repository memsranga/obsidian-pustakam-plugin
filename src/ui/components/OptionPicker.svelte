<script lang="ts">
    import { PILL_COLOR_ORDER, PILL_COLORS } from "src/constants";
    import {
        isStatusPropertyName,
        pickOptionColor,
    } from "src/database/propertyTypes";
    import type { PillColorName, ResolvedPropertyColumn } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";

    interface Props {
        column: ResolvedPropertyColumn;
        value: unknown;
        isPropertyMode?: boolean;
        onUpdate: (nextValue: unknown) => void;
        onCreateOption?: (option: string, color: PillColorName) => void;
        onOptionColorChange?: (option: string, color: PillColorName) => void;
        onRenameOption?: (oldOption: string, newOption: string) => void;
        onDeleteOption?: (option: string) => void;
        onReorderOptions?: (nextOrder: string[]) => void;
        loadExtraOptions?: () => string[];
    }

    let {
        column,
        value,
        isPropertyMode = false,
        onUpdate,
        onCreateOption,
        onOptionColorChange,
        onRenameOption,
        onDeleteOption,
        onReorderOptions,
        loadExtraOptions,
    }: Props = $props();

    let isOpen = $state(false);
    let optionSearch = $state("");
    let highlightedIndex = $state(0);
    let triggerEl = $state<HTMLElement | null>(null);
    let searchInputEl = $state<HTMLInputElement | null>(null);

    let editingOption = $state<string | null>(null);
    let editingOptionAnchor = $state<HTMLElement | null>(null);
    let renameDraft = $state("");
    let extraOptions = $state<string[]>([]);
    let draggedOption = $state<string | null>(null);
    let dropTargetOption = $state<string | null>(null);
    let dropPosition = $state<"before" | "after">("before");

    let isStatus = $derived(
        column.type === "select" && isStatusPropertyName(column.key)
    );

    let hasOptionMenu = $derived(
        Boolean(onOptionColorChange || onRenameOption || onDeleteOption)
    );

    let selectedList = $derived<string[]>(
        Array.isArray(value)
            ? Array.from(
                  new Set(value.map((v) => String(v).trim()).filter(Boolean))
              )
            : typeof value === "string" && value.trim()
              ? [value.trim()]
              : []
    );

    let allOptions = $derived(
        Array.from(
            new Set([...column.options, ...extraOptions, ...selectedList])
        )
    );

    let filteredOptions = $derived.by(() => {
        const q = optionSearch.trim().toLowerCase();
        if (!q) return allOptions;
        return allOptions.filter((opt) => opt.toLowerCase().includes(q));
    });

    let canCreateOption = $derived.by(() => {
        const trimmed = optionSearch.trim();
        if (!trimmed) return false;
        return !allOptions.some(
            (opt) => opt.toLowerCase() === trimmed.toLowerCase()
        );
    });

    let totalNavItems = $derived(
        filteredOptions.length + (canCreateOption ? 1 : 0)
    );

    $effect(() => {
        void optionSearch;
        if (totalNavItems === 0) {
            highlightedIndex = 0;
        } else if (highlightedIndex >= totalNavItems) {
            highlightedIndex = totalNavItems - 1;
        }
    });

    function trackOptionMenuAnchor(node: HTMLElement, opt: string) {
        if (editingOption === opt) {
            editingOptionAnchor = node;
        }
        return {
            update(nextOpt: string) {
                if (editingOption === nextOpt) {
                    editingOptionAnchor = node;
                }
            },
            destroy() {
                if (editingOptionAnchor === node && editingOption === opt) {
                    editingOptionAnchor = null;
                }
            },
        };
    }

    function toggleOpen(): void {
        if (isOpen) {
            closeAll();
            return;
        }
        optionSearch = "";
        highlightedIndex = 0;
        editingOption = null;
        extraOptions = loadExtraOptions ? loadExtraOptions() : [];
        isOpen = true;
        queueMicrotask(() => searchInputEl?.focus());
    }

    function closeAll(): void {
        editingOption = null;
        isOpen = false;
    }

    function pickOption(opt: string): void {
        if (column.type === "select") {
            onUpdate(opt);
            closeAll();
            return;
        }
        const exists = selectedList.includes(opt);
        const next = exists
            ? selectedList.filter((item) => item !== opt)
            : [...selectedList, opt];
        onUpdate(next);
    }

    function removeSelected(opt: string): void {
        if (column.type === "select") {
            onUpdate("");
            return;
        }
        onUpdate(selectedList.filter((item) => item !== opt));
    }

    function createAndPick(): void {
        const trimmed = optionSearch.trim();
        if (!trimmed) return;
        const color = pickOptionColor(trimmed, column.optionColors);
        onCreateOption?.(trimmed, color);
        pickOption(trimmed);
        optionSearch = "";
        highlightedIndex = 0;
    }

    function handleSearchKeydown(event: KeyboardEvent): void {
        if (event.key === "ArrowDown") {
            if (totalNavItems === 0) return;
            event.preventDefault();
            highlightedIndex = (highlightedIndex + 1) % totalNavItems;
        } else if (event.key === "ArrowUp") {
            if (totalNavItems === 0) return;
            event.preventDefault();
            highlightedIndex =
                (highlightedIndex - 1 + totalNavItems) % totalNavItems;
        } else if (event.key === "Enter") {
            event.preventDefault();
            if (
                highlightedIndex >= 0 &&
                highlightedIndex < filteredOptions.length
            ) {
                const target = filteredOptions[highlightedIndex];
                if (target) pickOption(target);
            } else if (canCreateOption) {
                createAndPick();
            }
        } else if (
            event.key === "Backspace" &&
            optionSearch === "" &&
            selectedList.length > 0
        ) {
            const last = selectedList[selectedList.length - 1];
            if (last) removeSelected(last);
        }
    }

    function openOptionMenu(opt: string, anchor: HTMLElement): void {
        if (editingOption === opt) {
            editingOption = null;
            return;
        }
        editingOptionAnchor = anchor;
        renameDraft = opt;
        editingOption = opt;
    }

    function commitRename(): void {
        if (!editingOption || !onRenameOption) return;
        const nextName = renameDraft.trim();
        const prevName = editingOption;
        if (nextName && nextName !== prevName) {
            onRenameOption(prevName, nextName);
            editingOption = nextName;
        }
    }

    function handleDeleteOption(opt: string): void {
        editingOption = null;
        onDeleteOption?.(opt);
    }

    let canReorder = $derived(
        Boolean(onReorderOptions) && optionSearch.trim() === ""
    );

    function handleDragStart(event: DragEvent, opt: string): void {
        if (!canReorder) return;
        draggedOption = opt;
        event.dataTransfer?.setData("text/plain", opt);
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
        }
    }

    function handleDragOver(event: DragEvent, targetOpt: string): void {
        if (!canReorder || !draggedOption || draggedOption === targetOpt) {
            return;
        }
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = "move";
        }
        const rect = (
            event.currentTarget as HTMLElement
        ).getBoundingClientRect();
        dropTargetOption = targetOpt;
        dropPosition =
            event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    }

    function handleDrop(event: DragEvent, targetOpt: string): void {
        event.preventDefault();
        const source =
            draggedOption ?? event.dataTransfer?.getData("text/plain") ?? null;
        const pos = dropPosition;
        draggedOption = null;
        dropTargetOption = null;
        if (!canReorder || !source || source === targetOpt) return;

        const next = allOptions.filter((opt) => opt !== source);
        const targetIdx = next.indexOf(targetOpt);
        if (targetIdx === -1) return;
        const insertIdx = pos === "after" ? targetIdx + 1 : targetIdx;
        next.splice(insertIdx, 0, source);
        onReorderOptions?.(next);
    }

    function handleDragEnd(): void {
        draggedOption = null;
        dropTargetOption = null;
    }
</script>

<div
    bind:this={triggerEl}
    class="n-cell-trigger n-pills-wrap"
    class:is-wrap={isPropertyMode}
    class:is-property={isPropertyMode}
    role="button"
    tabindex="0"
    onclick={toggleOpen}
    onkeydown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggleOpen();
        }
    }}
>
    {#if selectedList.length === 0 && isPropertyMode}
        <span class="n-cell-empty">Empty</span>
    {:else}
        {#each selectedList as opt (opt)}
            <span
                class={`pustakam-pill pustakam-pill-${pickOptionColor(opt, column.optionColors)}`}
                class:is-status={isStatus}
            >
                {#if isStatus}
                    <span class="pustakam-status-dot"></span>
                {/if}
                <span>{opt}</span>
            </span>
        {/each}
    {/if}
</div>

<Popover
    open={isOpen}
    anchor={triggerEl}
    align="start"
    coverAnchor={true}
    width={276}
    offset={0}
    ariaLabel={`Select ${column.displayName}`}
    onClose={closeAll}
>
    <div class="n-opt-popover">
        <div
            class="n-opt-selected-bar"
            role="presentation"
            onclick={() => searchInputEl?.focus()}
        >
            {#each selectedList as opt (opt)}
                <span
                    class={`pustakam-pill n-opt-pill pustakam-pill-${pickOptionColor(opt, column.optionColors)}`}
                    class:is-status={isStatus}
                >
                    {#if isStatus}
                        <span class="pustakam-status-dot"></span>
                    {/if}
                    <span>{opt}</span>
                    <button
                        type="button"
                        class="n-pill-x"
                        aria-label={`Remove ${opt}`}
                        onclick={(e) => {
                            e.stopPropagation();
                            removeSelected(opt);
                        }}
                    >
                        ×
                    </button>
                </span>
            {/each}
            <input
                bind:this={searchInputEl}
                class="n-opt-search"
                type="text"
                placeholder={selectedList.length === 0
                    ? "Search or create option..."
                    : ""}
                aria-label={`Search or create ${column.displayName} option`}
                bind:value={optionSearch}
                onkeydown={handleSearchKeydown}
            />
        </div>

        <div class="n-opt-list pustakam-scroll" role="list">
            <div class="n-opt-hint">Select an option or create one</div>
            {#each filteredOptions as opt, idx (opt)}
                {@const color = pickOptionColor(opt, column.optionColors)}
                <div
                    class="n-opt-row"
                    class:is-highlighted={idx === highlightedIndex}
                    class:is-dragging={draggedOption === opt}
                    class:is-drop-before={dropTargetOption === opt &&
                        dropPosition === "before"}
                    class:is-drop-after={dropTargetOption === opt &&
                        dropPosition === "after"}
                    role="listitem"
                    draggable={canReorder}
                    ondragstart={(e) => handleDragStart(e, opt)}
                    ondragover={(e) => handleDragOver(e, opt)}
                    ondrop={(e) => handleDrop(e, opt)}
                    ondragend={handleDragEnd}
                >
                    <span
                        class="n-opt-grip"
                        class:is-draggable={canReorder}
                        aria-hidden="true"
                        use:lucide={"grip-vertical"}
                    ></span>
                    <button
                        type="button"
                        class="n-opt-btn"
                        onmouseenter={() => (highlightedIndex = idx)}
                        onclick={() => pickOption(opt)}
                    >
                        <span
                            class={`pustakam-pill n-opt-pill pustakam-pill-${color}`}
                            class:is-status={isStatus}
                        >
                            {#if isStatus}
                                <span class="pustakam-status-dot"></span>
                            {/if}
                            <span>{opt}</span>
                        </span>
                    </button>
                    {#if hasOptionMenu}
                        <button
                            type="button"
                            class="n-opt-more-btn"
                            class:is-open={editingOption === opt}
                            title={`Edit ${opt}`}
                            aria-label={`Edit ${opt}`}
                            use:trackOptionMenuAnchor={opt}
                            onclick={(e) =>
                                openOptionMenu(opt, e.currentTarget)}
                        >
                            <span
                                class="n-ico-xs"
                                use:lucide={"more-horizontal"}
                            ></span>
                        </button>
                    {/if}
                </div>
            {/each}

            {#if canCreateOption}
                {@const previewColor = pickOptionColor(
                    optionSearch.trim(),
                    column.optionColors
                )}
                <button
                    type="button"
                    class="n-opt-create-btn"
                    class:is-highlighted={highlightedIndex ===
                        filteredOptions.length}
                    onmouseenter={() =>
                        (highlightedIndex = filteredOptions.length)}
                    onclick={createAndPick}
                >
                    <span>Create</span>
                    <span
                        class={`pustakam-pill n-opt-pill pustakam-pill-${previewColor}`}
                        class:is-status={isStatus}
                    >
                        {#if isStatus}
                            <span class="pustakam-status-dot"></span>
                        {/if}
                        <span>{optionSearch.trim()}</span>
                    </span>
                </button>
            {/if}
        </div>
    </div>

    <Popover
        open={editingOption !== null}
        anchor={editingOptionAnchor}
        align="end"
        width={216}
        offset={4}
        role="menu"
        ariaLabel={editingOption ? `Options for ${editingOption}` : "Options"}
        onClose={() => (editingOption = null)}
    >
        {#if editingOption !== null}
            {@const currentOpt = editingOption}
            {@const activeColor = pickOptionColor(
                currentOpt,
                column.optionColors
            )}
            <div class="n-opt-sub">
                {#if onRenameOption}
                    <div class="n-opt-rename-row">
                        <input
                            class="n-opt-rename-input"
                            type="text"
                            bind:value={renameDraft}
                            aria-label="Option name"
                            onblur={commitRename}
                            onkeydown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    commitRename();
                                }
                            }}
                        />
                    </div>
                {/if}

                {#if onDeleteOption}
                    <button
                        type="button"
                        class="n-opt-del-btn"
                        onclick={() => handleDeleteOption(currentOpt)}
                    >
                        <span class="n-ico-xs" use:lucide={"trash-2"}></span>
                        <span>Delete</span>
                    </button>
                {/if}

                {#if onOptionColorChange}
                    {#if onRenameOption || onDeleteOption}
                        <div class="n-opt-sub-divider"></div>
                    {/if}
                    <div class="n-opt-sub-title">Colors</div>
                    <div class="n-opt-color-list pustakam-scroll">
                        {#each PILL_COLOR_ORDER as colorName (colorName)}
                            <button
                                type="button"
                                class="n-opt-color-row"
                                onclick={() =>
                                    onOptionColorChange(currentOpt, colorName)}
                            >
                                <span
                                    class={`n-opt-swatch pustakam-pill-${colorName}`}
                                ></span>
                                <span class="n-opt-color-label">
                                    {PILL_COLORS[colorName].label}
                                </span>
                                {#if activeColor === colorName}
                                    <span
                                        class="n-check-ico"
                                        use:lucide={"check"}
                                    ></span>
                                {/if}
                            </button>
                        {/each}
                    </div>
                {/if}
            </div>
        {/if}
    </Popover>
</Popover>

<style>
    .n-cell-trigger {
        width: 100%;
        min-height: 32px;
        padding: 5px 8px;
        display: flex;
        align-items: center;
        cursor: pointer;
        overflow: hidden;
        border-radius: 4px;
    }

    .n-cell-trigger.is-property:hover {
        background-color: var(--n-bg-hover);
    }

    .n-pills-wrap {
        gap: 5px;
        flex-wrap: nowrap;
        overflow: hidden;
    }

    .n-pills-wrap.is-wrap {
        flex-wrap: wrap;
        overflow: visible;
    }

    .n-cell-empty {
        font-size: 13.5px;
        color: var(--n-text-faint);
    }

    .n-opt-popover {
        overflow: hidden;
    }

    .n-opt-selected-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        min-height: 36px;
        padding: 7px 10px;
        background-color: var(--n-bg-code);
        border-bottom: 1px solid var(--n-border);
        cursor: text;
    }

    .n-opt-pill {
        height: 22px;
        padding: 0 7px;
        border-radius: 4px;
        font-size: 13.5px;
        line-height: 22px;
    }

    .n-pill-x {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 0 0 0 3px;
        color: inherit;
        opacity: 0.65;
        cursor: pointer;
        font-size: 14px;
        line-height: 1;
    }

    .n-pill-x:hover {
        opacity: 1;
    }

    .n-opt-search {
        flex: 1;
        min-width: 24px;
        height: 22px !important;
        border: none !important;
        background: transparent !important;
        box-shadow: none !important;
        padding: 0 2px !important;
        margin: 0 !important;
        font-size: 13.5px;
        color: var(--n-text);
        outline: none !important;
    }

    .n-opt-search:focus {
        border: none !important;
        box-shadow: none !important;
        outline: none !important;
    }

    .n-opt-search::placeholder {
        color: var(--n-text-muted);
    }

    .n-opt-list {
        max-height: 340px;
        overflow-y: auto;
        padding: 4px 6px 8px;
    }

    .n-opt-hint {
        font-size: 12px;
        font-weight: 500;
        color: var(--n-text-secondary);
        padding: 6px 6px 6px;
    }

    .n-opt-row {
        position: relative;
        display: flex;
        align-items: center;
        gap: 4px;
        min-height: 30px;
        padding: 0 4px 0 6px;
        border-radius: 5px;
    }

    .n-opt-row.is-highlighted,
    .n-opt-row:hover {
        background-color: var(--n-bg-hover);
    }

    .n-opt-row.is-dragging {
        opacity: 0.45;
    }

    .n-opt-row.is-drop-before::before,
    .n-opt-row.is-drop-after::after {
        content: "";
        position: absolute;
        left: 6px;
        right: 6px;
        height: 2px;
        background-color: var(--n-accent);
        border-radius: 1px;
        pointer-events: none;
    }

    .n-opt-row.is-drop-before::before {
        top: -1px;
    }

    .n-opt-row.is-drop-after::after {
        bottom: -1px;
    }

    .n-opt-grip {
        width: 14px;
        height: 16px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        flex-shrink: 0;
        opacity: 0.7;
    }

    .n-opt-grip.is-draggable {
        cursor: grab;
    }

    .n-opt-grip :global(svg) {
        width: 13px;
        height: 13px;
    }

    .n-opt-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        justify-content: flex-start;
        padding: 4px 4px;
        border-radius: 4px;
        cursor: pointer;
    }

    .n-opt-more-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 24px;
        height: 24px;
        padding: 0;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        cursor: pointer;
        flex-shrink: 0;
        opacity: 0;
        transition: opacity 0.08s ease;
    }

    .n-opt-row:hover .n-opt-more-btn,
    .n-opt-more-btn.is-open,
    .n-opt-more-btn:focus-visible {
        opacity: 1;
    }

    .n-opt-more-btn:hover,
    .n-opt-more-btn.is-open {
        background-color: var(--n-bg-active);
        color: var(--n-text);
    }

    .n-opt-create-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 5px 8px;
        margin-top: 2px;
        border-radius: 5px;
        font-size: 13px;
        color: var(--n-text-secondary);
        cursor: pointer;
    }

    .n-opt-create-btn:hover,
    .n-opt-create-btn.is-highlighted {
        background-color: var(--n-bg-hover);
    }

    .n-opt-sub {
        padding: 6px;
        display: flex;
        flex-direction: column;
        gap: 3px;
    }

    .n-opt-rename-row {
        padding: 2px 2px 4px;
    }

    .n-opt-rename-input {
        width: 100%;
        height: 28px;
        padding: 0 8px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background-color: var(--n-bg);
        color: var(--n-text);
        font-size: 13px;
        outline: none;
    }

    .n-opt-rename-input:focus {
        border-color: var(--n-accent);
    }

    .n-opt-del-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        height: 28px;
        padding: 0 6px;
        border-radius: 4px;
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        color: var(--n-text);
        cursor: pointer;
    }

    .n-opt-del-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-danger);
    }

    .n-opt-sub-divider {
        height: 1px;
        background-color: var(--n-border);
        margin: 4px 0;
    }

    .n-opt-sub-title {
        font-size: 11px;
        font-weight: 600;
        color: var(--n-text-muted);
        padding: 2px 6px 3px;
        text-transform: uppercase;
        letter-spacing: 0.03em;
    }

    .n-opt-color-list {
        max-height: 220px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }

    .n-opt-color-row {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        height: 28px;
        padding: 0 6px;
        border-radius: 4px;
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        color: var(--n-text);
        cursor: pointer;
    }

    .n-opt-color-row:hover {
        background-color: var(--n-bg-hover);
    }

    .n-opt-swatch {
        width: 16px;
        height: 16px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        flex-shrink: 0;
    }

    .n-opt-color-label {
        flex: 1;
        text-align: left;
    }

    .n-check-ico,
    .n-ico-xs {
        display: inline-flex;
        align-items: center;
        justify-content: center;
    }

    .n-check-ico :global(svg),
    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

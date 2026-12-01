<script lang="ts">
    import {
        formatDateDisplay,
        formatDateLong,
        formatUrlShort,
        isStatusPropertyName,
        nextPillColor,
        pickOptionColor,
        stringifyPropertyValue,
    } from "src/database/propertyTypes";
    import type { PillColorName, ResolvedPropertyColumn } from "src/types";
    import { autoResize } from "src/ui/actions/autoResize";
    import { lucide } from "src/ui/actions/lucideIcon";
    import { portal } from "src/ui/actions/portal";
    import { stopClick } from "src/ui/actions/stopClick";

    interface Props {
        column: ResolvedPropertyColumn;
        value: unknown;
        variant?: "table" | "property";
        onUpdate: (nextValue: unknown) => void;
        onOptionColorChange?: (option: string, color: PillColorName) => void;
    }

    let {
        column,
        value,
        variant = "table",
        onUpdate,
        onOptionColorChange,
    }: Props = $props();

    let isOpen = $state(false);
    let draft = $state("");
    let optionSearch = $state("");
    let cellEl = $state<HTMLElement | null>(null);
    let popoverStyle = $state("");

    let isPropertyMode = $derived(variant === "property");
    let isStatus = $derived(
        column.type === "select" && isStatusPropertyName(column.key)
    );

    let selectedList = $derived<string[]>(
        Array.isArray(value)
            ? value.map((v) => String(v).trim()).filter(Boolean)
            : typeof value === "string" && value.trim()
              ? [value.trim()]
              : []
    );

    let filteredOptions = $derived.by(() => {
        const q = optionSearch.trim().toLowerCase();
        const combined = Array.from(
            new Set([...column.options, ...selectedList])
        );
        if (!q) return combined;
        return combined.filter((opt) => opt.toLowerCase().includes(q));
    });

    let canCreateOption = $derived.by(() => {
        const trimmed = optionSearch.trim();
        if (!trimmed) return false;
        return !column.options.some(
            (opt) => opt.toLowerCase() === trimmed.toLowerCase()
        );
    });

    function computePopoverPosition(): void {
        if (!cellEl) return;
        const rect = cellEl.getBoundingClientRect();
        const popW = 256;
        const popH = 280;
        const left = Math.max(
            8,
            Math.min(rect.left, window.innerWidth - popW - 8)
        );
        const openUp =
            rect.bottom + popH > window.innerHeight - 12 && rect.top > popH;
        const top = openUp
            ? Math.max(8, rect.top - popH - 4)
            : Math.min(rect.bottom + 2, window.innerHeight - popH - 8);
        popoverStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;width:${popW}px;`;
    }

    function startEdit(): void {
        if (column.type === "checkbox") {
            onUpdate(!value);
            return;
        }
        optionSearch = "";
        draft = stringifyPropertyValue(value);
        if (column.type === "select" || column.type === "multi_select") {
            computePopoverPosition();
        }
        isOpen = true;
    }

    function commitTextLike(): void {
        isOpen = false;
        const trimmed = draft.trim();
        if (column.type === "number") {
            if (!trimmed) {
                onUpdate("");
            } else {
                const parsed = Number(trimmed);
                onUpdate(Number.isNaN(parsed) ? trimmed : parsed);
            }
            return;
        }
        if (trimmed !== stringifyPropertyValue(value)) {
            onUpdate(trimmed);
        }
    }

    function pickSelectOption(opt: string): void {
        if (column.type === "select") {
            onUpdate(opt);
            isOpen = false;
            return;
        }
        const exists = selectedList.includes(opt);
        const next = exists
            ? selectedList.filter((item) => item !== opt)
            : [...selectedList, opt];
        onUpdate(next);
    }

    function removeMultiOption(opt: string): void {
        onUpdate(selectedList.filter((item) => item !== opt));
    }

    function createAndPick(): void {
        const trimmed = optionSearch.trim();
        if (!trimmed) return;
        pickSelectOption(trimmed);
        optionSearch = "";
    }

    function cycleOptionColor(opt: string): void {
        const current = pickOptionColor(opt, column.optionColors);
        const next = nextPillColor(current);
        onOptionColorChange?.(opt, next);
    }

    function handleWindowClick(): void {
        if (
            isOpen &&
            (column.type === "select" || column.type === "multi_select")
        ) {
            isOpen = false;
        }
    }
</script>

<svelte:window onclick={handleWindowClick} />

<div
    bind:this={cellEl}
    class="n-cell"
    class:is-open={isOpen}
    class:is-property={isPropertyMode}
>
    {#if column.type === "checkbox"}
        <div class="n-cell-checkbox" class:is-left={isPropertyMode}>
            <input
                type="checkbox"
                checked={Boolean(value)}
                onchange={() => onUpdate(!value)}
            />
        </div>
    {:else if column.type === "select" || column.type === "multi_select"}
        <div
            class="n-cell-trigger n-pills-wrap"
            class:is-wrap={isPropertyMode}
            role="button"
            tabindex="0"
            onclick={(e) => {
                e.stopPropagation();
                startEdit();
            }}
            onkeydown={(e) => {
                if (e.key === "Enter") startEdit();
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

        {#if isOpen}
            <div
                use:portal
                use:stopClick
                class="pustakam-scope pustakam-popover n-select-popover"
                style={popoverStyle}
                role="dialog"
                tabindex="-1"
                aria-label={`Select ${column.displayName}`}
            >
                <div class="n-select-selected-bar">
                    {#each selectedList as opt (opt)}
                        <span
                            class={`pustakam-pill pustakam-pill-${pickOptionColor(opt, column.optionColors)}`}
                            class:is-status={isStatus}
                        >
                            {#if isStatus}
                                <span class="pustakam-status-dot"></span>
                            {/if}
                            <span>{opt}</span>
                            <button
                                type="button"
                                class="n-pill-x"
                                onclick={() =>
                                    column.type === "select"
                                        ? (onUpdate(""), (isOpen = false))
                                        : removeMultiOption(opt)}
                            >
                                ×
                            </button>
                        </span>
                    {/each}
                    <input
                        class="n-select-search"
                        type="text"
                        placeholder="Search or create option..."
                        bind:value={optionSearch}
                        onkeydown={(e) => {
                            if (e.key === "Enter" && canCreateOption) {
                                e.preventDefault();
                                createAndPick();
                            } else if (e.key === "Escape") {
                                isOpen = false;
                            }
                        }}
                    />
                </div>

                <div class="n-select-list pustakam-scroll">
                    <div class="n-select-hint">
                        Select an option or create one
                    </div>
                    {#each filteredOptions as opt (opt)}
                        {@const color = pickOptionColor(
                            opt,
                            column.optionColors
                        )}
                        <div class="n-select-option-row">
                            <button
                                type="button"
                                class="n-select-option-btn"
                                onclick={() => pickSelectOption(opt)}
                            >
                                <span
                                    class={`pustakam-pill pustakam-pill-${color}`}
                                    class:is-status={isStatus}
                                >
                                    {#if isStatus}
                                        <span class="pustakam-status-dot"
                                        ></span>
                                    {/if}
                                    <span>{opt}</span>
                                </span>
                                {#if selectedList.includes(opt)}
                                    <span
                                        class="n-check-ico"
                                        use:lucide={"check"}
                                    ></span>
                                {/if}
                            </button>
                            {#if onOptionColorChange}
                                <button
                                    type="button"
                                    class="n-color-cycle-btn"
                                    title="Cycle color"
                                    onclick={() => cycleOptionColor(opt)}
                                >
                                    <span
                                        class={`n-color-dot pustakam-pill-${color}`}
                                    ></span>
                                </button>
                            {/if}
                        </div>
                    {/each}

                    {#if canCreateOption}
                        <button
                            type="button"
                            class="n-select-create-btn"
                            onclick={createAndPick}
                        >
                            <span>Create</span>
                            <span class="pustakam-pill pustakam-pill-blue">
                                {optionSearch.trim()}
                            </span>
                        </button>
                    {/if}
                </div>
            </div>
        {/if}
    {:else if column.type === "date"}
        {#if isOpen}
            <input
                class="n-cell-input"
                type="date"
                value={draft.slice(0, 10)}
                onchange={(e) => {
                    onUpdate(e.currentTarget.value);
                    isOpen = false;
                }}
                onblur={() => (isOpen = false)}
            />
        {:else}
            <div
                class="n-cell-trigger"
                role="button"
                tabindex="0"
                onclick={startEdit}
                onkeydown={(e) => {
                    if (e.key === "Enter") startEdit();
                }}
            >
                {#if stringifyPropertyValue(value)}
                    <span class="n-cell-text">
                        {isPropertyMode
                            ? formatDateLong(value)
                            : formatDateDisplay(value)}
                    </span>
                {:else if isPropertyMode}
                    <span class="n-cell-empty">Empty</span>
                {/if}
            </div>
        {/if}
    {:else if column.type === "url"}
        {#if isOpen}
            <input
                class="n-cell-input"
                type="url"
                bind:value={draft}
                onblur={commitTextLike}
                onkeydown={(e) => {
                    if (e.key === "Enter") commitTextLike();
                    if (e.key === "Escape") isOpen = false;
                }}
            />
        {:else}
            <div class="n-cell-url-wrap">
                {#if typeof value === "string" && value.trim()}
                    <a
                        class="n-cell-url"
                        href={value}
                        target="_blank"
                        rel="noopener noreferrer"
                        onclick={(e) => e.stopPropagation()}
                    >
                        {isPropertyMode
                            ? formatUrlShort(value)
                            : value.replace(/^https?:\/\/(www\.)?/i, "")}
                    </a>
                {:else if isPropertyMode}
                    <button
                        type="button"
                        class="n-cell-empty-btn"
                        onclick={startEdit}
                    >
                        Empty
                    </button>
                {/if}
                <button
                    type="button"
                    class="n-cell-url-edit"
                    title="Edit URL"
                    onclick={startEdit}
                >
                    <span class="n-ico-xs" use:lucide={"pencil"}></span>
                </button>
            </div>
        {/if}
    {:else if isOpen}
        {#if isPropertyMode && column.type === "text"}
            <textarea
                class="n-cell-textarea"
                rows="1"
                use:autoResize={draft}
                bind:value={draft}
                onblur={commitTextLike}
                onkeydown={(e) => {
                    if (e.key === "Escape") isOpen = false;
                    if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        commitTextLike();
                    }
                }}
            ></textarea>
        {:else}
            <input
                class="n-cell-input"
                class:is-number={column.type === "number"}
                type={column.type === "number" ? "number" : "text"}
                bind:value={draft}
                onblur={commitTextLike}
                onkeydown={(e) => {
                    if (e.key === "Enter") commitTextLike();
                    if (e.key === "Escape") isOpen = false;
                }}
            />
        {/if}
    {:else}
        <div
            class="n-cell-trigger"
            class:is-number={column.type === "number"}
            class:is-multiline={isPropertyMode && column.type === "text"}
            role="button"
            tabindex="0"
            onclick={startEdit}
            onkeydown={(e) => {
                if (e.key === "Enter") startEdit();
            }}
        >
            {#if stringifyPropertyValue(value)}
                <span
                    class="n-cell-text"
                    class:is-wrap={isPropertyMode && column.type === "text"}
                >
                    {stringifyPropertyValue(value)}
                </span>
            {:else if isPropertyMode}
                <span class="n-cell-empty">Empty</span>
            {/if}
        </div>
    {/if}
</div>

<style>
    .n-cell {
        position: relative;
        width: 100%;
        min-height: 32px;
        display: flex;
        align-items: center;
    }

    .n-cell-checkbox {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .n-cell-checkbox.is-left {
        justify-content: flex-start;
        padding: 4px 8px;
    }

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

    .n-cell.is-property .n-cell-trigger:hover {
        background-color: var(--n-bg-hover);
    }

    .n-cell-trigger.is-multiline {
        align-items: flex-start;
        overflow: visible;
    }

    .n-cell-trigger.is-number {
        justify-content: flex-end;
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

    .n-cell-text {
        font-size: 13.5px;
        color: var(--n-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .n-cell-text.is-wrap {
        white-space: pre-wrap;
        word-break: break-word;
        overflow: visible;
        text-overflow: clip;
        line-height: 1.5;
    }

    .n-cell-empty,
    .n-cell-empty-btn {
        font-size: 13.5px;
        color: var(--n-text-faint);
    }

    .n-cell-input {
        width: 100%;
        height: 32px;
        padding: 4px 8px;
        border: none;
        border-radius: 4px;
        background-color: var(--n-bg-elevated);
        color: var(--n-text);
        font-size: 13.5px;
        outline: 2px solid var(--n-accent);
        outline-offset: -2px;
    }

    .n-cell-textarea {
        width: 100%;
        min-height: 32px;
        padding: 5px 8px;
        border: none;
        border-radius: 4px;
        background-color: var(--n-bg-elevated);
        color: var(--n-text);
        font-family: var(--pustakam-font-sans);
        font-size: 13.5px;
        line-height: 1.5;
        resize: none;
        overflow: hidden;
        outline: 2px solid var(--n-accent);
        outline-offset: -2px;
    }

    .n-cell-input.is-number {
        text-align: right;
    }

    .n-cell-url-wrap {
        width: 100%;
        min-height: 32px;
        padding: 4px 8px;
        display: flex;
        align-items: center;
        gap: 4px;
        overflow: hidden;
        border-radius: 4px;
    }

    .n-cell.is-property .n-cell-url-wrap:hover {
        background-color: var(--n-bg-hover);
    }

    .n-cell-url {
        flex: 1;
        min-width: 0;
        font-size: 13.5px;
        color: var(--n-text-secondary);
        text-decoration: underline;
        text-decoration-color: var(--n-border-strong);
        text-underline-offset: 2px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .n-cell-url-edit {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 3px;
        border-radius: 3px;
        color: var(--n-text-muted);
        cursor: pointer;
        opacity: 0;
        flex-shrink: 0;
    }

    .n-cell-url-wrap:hover .n-cell-url-edit {
        opacity: 1;
    }

    .n-select-popover {
        position: fixed;
        z-index: 200;
        overflow: hidden;
    }

    .n-select-selected-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        padding: 7px 8px;
        background-color: var(--n-bg-subtle);
        border-bottom: 1px solid var(--n-border);
    }

    .n-pill-x {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 0 2px;
        color: inherit;
        opacity: 0.7;
        cursor: pointer;
        font-size: 13px;
        line-height: 1;
    }

    .n-select-search {
        flex: 1;
        min-width: 80px;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 2px 3px;
        font-size: 13px;
        color: var(--n-text);
        outline: none;
    }

    .n-select-list {
        max-height: 220px;
        overflow-y: auto;
        padding: 4px 6px 6px;
    }

    .n-select-hint {
        font-size: 11.5px;
        color: var(--n-text-muted);
        padding: 4px 6px 6px;
    }

    .n-select-option-row {
        display: flex;
        align-items: center;
        gap: 4px;
    }

    .n-select-option-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 6px;
        border-radius: 4px;
        cursor: pointer;
    }

    .n-select-option-btn:hover {
        background-color: var(--n-bg-hover);
    }

    .n-color-cycle-btn {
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
        cursor: pointer;
    }

    .n-color-cycle-btn:hover {
        background-color: var(--n-bg-hover);
    }

    .n-color-dot {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        border: 1px solid var(--n-border-strong);
    }

    .n-select-create-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 5px 6px;
        margin-top: 2px;
        border-radius: 4px;
        font-size: 13px;
        color: var(--n-text-secondary);
        cursor: pointer;
    }

    .n-select-create-btn:hover {
        background-color: var(--n-bg-hover);
    }

    .n-check-ico :global(svg),
    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

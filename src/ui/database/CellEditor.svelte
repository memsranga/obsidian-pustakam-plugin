<script lang="ts">
    import {
        formatDateDisplay,
        formatDateLong,
        formatUrlShort,
        stringifyPropertyValue,
    } from "src/database/propertyTypes";
    import type { PillColorName, ResolvedPropertyColumn } from "src/types";
    import { autoResize } from "src/ui/actions/autoResize";
    import { lucide } from "src/ui/actions/lucideIcon";
    import OptionPicker from "src/ui/components/OptionPicker.svelte";

    interface Props {
        column: ResolvedPropertyColumn;
        value: unknown;
        variant?: "table" | "property";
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
        variant = "table",
        onUpdate,
        onCreateOption,
        onOptionColorChange,
        onRenameOption,
        onDeleteOption,
        onReorderOptions,
        loadExtraOptions,
    }: Props = $props();

    let isOpen = $state(false);
    let draft = $state("");

    let isPropertyMode = $derived(variant === "property");

    function startEdit(): void {
        if (column.type === "checkbox") {
            onUpdate(!value);
            return;
        }
        draft = stringifyPropertyValue(value);
        isOpen = true;
    }

    function commitTextLike(): void {
        isOpen = false;
        const trimmed = String(draft ?? "").trim();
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
</script>

<div class="n-cell" class:is-open={isOpen} class:is-property={isPropertyMode}>
    {#if column.type === "checkbox"}
        <div class="n-cell-checkbox" class:is-left={isPropertyMode}>
            <input
                type="checkbox"
                checked={Boolean(value)}
                onchange={() => onUpdate(!value)}
            />
        </div>
    {:else if column.type === "select" || column.type === "multi_select"}
        <OptionPicker
            {column}
            {value}
            {isPropertyMode}
            {onUpdate}
            {onCreateOption}
            {onOptionColorChange}
            {onRenameOption}
            {onDeleteOption}
            {onReorderOptions}
            {loadExtraOptions}
        />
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

    .n-cell:not(.is-property) .n-cell-trigger.is-number {
        justify-content: flex-end;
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

    .n-cell:not(.is-property) .n-cell-input.is-number {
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

    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

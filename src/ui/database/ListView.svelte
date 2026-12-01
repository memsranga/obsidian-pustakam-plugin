<script lang="ts">
    import {
        formatDateDisplay,
        isStatusPropertyName,
        pickOptionColor,
        stringifyPropertyValue,
    } from "src/database/propertyTypes";
    import type { DatabaseRow, ResolvedPropertyColumn } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import { stopClick } from "src/ui/actions/stopClick";

    interface Props {
        columns: ResolvedPropertyColumn[];
        rows: DatabaseRow[];
        onOpenRow: (row: DatabaseRow, newTab?: boolean) => void;
        onToggleCheckbox: (
            row: DatabaseRow,
            key: string,
            next: boolean
        ) => void;
        onCreateRow: () => void;
    }

    let { columns, rows, onOpenRow, onToggleCheckbox, onCreateRow }: Props =
        $props();

    let trailingColumns = $derived(
        columns.filter((c) => c.visible && c.key !== "file.name").slice(0, 5)
    );
</script>

<div class="n-list-view">
    {#each rows as row (row.filePath)}
        <div
            class="n-list-row"
            role="button"
            tabindex="0"
            onclick={(e) => onOpenRow(row, e.metaKey || e.ctrlKey)}
            onkeydown={(e) => {
                if (e.key === "Enter") onOpenRow(row);
            }}
        >
            <div class="n-list-left">
                <span class="n-list-ico">
                    {#if row.icon?.kind === "emoji"}
                        <span class="n-list-emoji">{row.icon.value}</span>
                    {:else if row.icon?.kind === "lucide"}
                        <span class="n-ico-sm" use:lucide={row.icon.value}
                        ></span>
                    {:else}
                        <span class="n-ico-sm" use:lucide={"file-text"}></span>
                    {/if}
                </span>
                <span class="n-list-title">{row.title}</span>
            </div>

            <div class="n-list-right">
                {#each trailingColumns as col (col.key)}
                    {@const val = row.properties[col.key]}
                    {#if col.type === "checkbox"}
                        <span class="n-list-check" use:stopClick>
                            <input
                                type="checkbox"
                                checked={Boolean(val)}
                                onchange={() =>
                                    onToggleCheckbox(row, col.key, !val)}
                            />
                        </span>
                    {:else if val !== undefined && val !== null && val !== "" && !(Array.isArray(val) && val.length === 0)}
                        {#if col.type === "multi_select" && Array.isArray(val)}
                            {#each val.slice(0, 3) as item (String(item))}
                                <span
                                    class={`pustakam-pill pustakam-pill-${pickOptionColor(String(item), col.optionColors)}`}
                                >
                                    {String(item)}
                                </span>
                            {/each}
                        {:else if col.type === "select"}
                            {@const strVal = stringifyPropertyValue(val)}
                            {@const isStat = isStatusPropertyName(col.key)}
                            <span
                                class={`pustakam-pill pustakam-pill-${pickOptionColor(strVal, col.optionColors)}`}
                                class:is-status={isStat}
                            >
                                {#if isStat}
                                    <span class="pustakam-status-dot"></span>
                                {/if}
                                <span>{strVal}</span>
                            </span>
                        {:else if col.type === "date"}
                            <span class="n-list-meta"
                                >{formatDateDisplay(val)}</span
                            >
                        {:else}
                            <span class="n-list-meta"
                                >{stringifyPropertyValue(val)}</span
                            >
                        {/if}
                    {/if}
                {/each}
            </div>
        </div>
    {/each}

    <button type="button" class="n-list-new-btn" onclick={onCreateRow}>
        <span class="n-ico-sm" use:lucide={"plus"}></span>
        <span>New page</span>
    </button>
</div>

<style>
    .n-list-view {
        display: flex;
        flex-direction: column;
        padding: 4px 0 36px;
    }

    .n-list-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: 36px;
        padding: 4px 8px;
        border-radius: 5px;
        cursor: pointer;
    }

    .n-list-row:hover {
        background-color: var(--n-bg-hover);
    }

    .n-list-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
    }

    .n-list-ico {
        display: inline-flex;
        align-items: center;
        color: var(--n-text-secondary);
        flex-shrink: 0;
    }

    .n-list-emoji {
        font-size: 15px;
        line-height: 1;
    }

    .n-list-title {
        font-size: 14px;
        font-weight: 500;
        color: var(--n-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        border-bottom: 1px solid var(--n-border);
    }

    .n-list-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
        max-width: 55%;
        overflow: hidden;
    }

    .n-list-meta {
        font-size: 12.5px;
        color: var(--n-text-muted);
        white-space: nowrap;
        max-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .n-list-check {
        display: inline-flex;
        align-items: center;
    }

    .n-list-new-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 7px 8px;
        margin-top: 2px;
        border-radius: 5px;
        font-size: 13.5px;
        color: var(--n-text-muted);
        cursor: pointer;
        text-align: left;
    }

    .n-list-new-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-ico-sm :global(svg) {
        width: 14px;
        height: 14px;
    }
</style>

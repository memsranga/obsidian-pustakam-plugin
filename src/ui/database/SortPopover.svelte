<script lang="ts">
    import type { ResolvedPropertyColumn, SortRule } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import { stopClick } from "src/ui/actions/stopClick";

    interface Props {
        columns: ResolvedPropertyColumn[];
        sorts: SortRule[];
        onChange: (next: SortRule[]) => void;
    }

    let { columns, sorts, onChange }: Props = $props();

    function addSort(): void {
        const used = new Set(sorts.map((s) => s.property));
        const nextCol = columns.find((c) => !used.has(c.key)) ?? columns[0];
        if (!nextCol) return;
        onChange([...sorts, { property: nextCol.key, direction: "ASC" }]);
    }

    function updateSort(idx: number, patch: Partial<SortRule>): void {
        onChange(
            sorts.map((rule, i) => (i === idx ? { ...rule, ...patch } : rule))
        );
    }

    function removeSort(idx: number): void {
        onChange(sorts.filter((_, i) => i !== idx));
    }
</script>

<div
    class="pustakam-popover n-sort-pop"
    role="dialog"
    tabindex="-1"
    aria-label="Sort rules"
    use:stopClick
>
    <div class="n-pop-title">Sort</div>

    {#if sorts.length === 0}
        <div class="n-pop-empty">No active sorts</div>
    {:else}
        <div class="n-sort-rows">
            {#each sorts as rule, idx (`${rule.property}-${idx}`)}
                <div class="n-sort-row">
                    <select
                        class="n-sort-select"
                        value={rule.property}
                        onchange={(e) =>
                            updateSort(idx, {
                                property: e.currentTarget.value,
                            })}
                    >
                        {#each columns as col (col.key)}
                            <option value={col.key}>{col.displayName}</option>
                        {/each}
                    </select>

                    <select
                        class="n-dir-select"
                        value={rule.direction}
                        onchange={(e) =>
                            updateSort(idx, {
                                direction: e.currentTarget.value as
                                    "ASC" | "DESC",
                            })}
                    >
                        <option value="ASC">Ascending</option>
                        <option value="DESC">Descending</option>
                    </select>

                    <button
                        type="button"
                        class="n-row-del"
                        title="Remove sort"
                        onclick={() => removeSort(idx)}
                    >
                        <span class="n-ico-xs" use:lucide={"x"}></span>
                    </button>
                </div>
            {/each}
        </div>
    {/if}

    <div class="n-pop-footer">
        <button type="button" class="pustakam-btn" onclick={addSort}>
            <span class="n-ico-xs" use:lucide={"plus"}></span>
            <span>Add sort</span>
        </button>
        {#if sorts.length > 0}
            <button
                type="button"
                class="pustakam-btn"
                onclick={() => onChange([])}
            >
                Delete sort
            </button>
        {/if}
    </div>
</div>

<style>
    .n-sort-pop {
        width: 320px;
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .n-pop-title {
        font-size: 12px;
        font-weight: 600;
        color: var(--n-text-muted);
    }

    .n-pop-empty {
        font-size: 13px;
        color: var(--n-text-muted);
        padding: 4px 0;
    }

    .n-sort-rows {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .n-sort-row {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .n-sort-select,
    .n-dir-select {
        height: 28px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        font-size: 12.5px;
        padding: 0 6px;
    }

    .n-sort-select {
        flex: 1;
        min-width: 0;
    }

    .n-dir-select {
        width: 112px;
    }

    .n-row-del {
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
    }

    .n-row-del:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-pop-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 6px;
        border-top: 1px solid var(--n-border);
    }

    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

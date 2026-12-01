<script lang="ts">
    import {
        formatDateDisplay,
        isStatusPropertyName,
        pickOptionColor,
        stringifyPropertyValue,
    } from "src/database/propertyTypes";
    import type { DatabaseRow, ResolvedPropertyColumn } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";

    interface Props {
        columns: ResolvedPropertyColumn[];
        rows: DatabaseRow[];
        groupByKey: string;
        onChangeGroupBy: (key: string) => void;
        onOpenRow: (row: DatabaseRow, newTab?: boolean) => void;
        onMoveRowToGroup: (row: DatabaseRow, groupValue: string) => void;
        onCreateRowInGroup: (groupValue: string) => void;
    }

    let {
        columns,
        rows,
        groupByKey,
        onChangeGroupBy,
        onOpenRow,
        onMoveRowToGroup,
        onCreateRowInGroup,
    }: Props = $props();

    const UNGROUPED = "__empty__";

    let dragOverGroup = $state<string | null>(null);

    let groupableColumns = $derived(
        columns.filter(
            (c) =>
                c.key !== "file.name" &&
                (c.type === "select" ||
                    c.type === "text" ||
                    c.type === "checkbox")
        )
    );

    let groupColumn = $derived(
        columns.find((c) => c.key === groupByKey) ??
            groupableColumns[0] ??
            columns[1]
    );

    let isStatusCol = $derived(
        groupColumn !== undefined && isStatusPropertyName(groupColumn.key)
    );

    let cardColumns = $derived(
        columns
            .filter(
                (c) =>
                    c.visible &&
                    c.key !== "file.name" &&
                    c.key !== groupColumn?.key
            )
            .slice(0, 4)
    );

    let groups = $derived.by(() => {
        if (!groupColumn) return [];
        const buckets = new Map<string, DatabaseRow[]>();
        for (const opt of groupColumn.options) {
            buckets.set(opt, []);
        }

        const ungrouped: DatabaseRow[] = [];
        for (const row of rows) {
            const raw = row.properties[groupColumn.key];
            const val =
                typeof raw === "boolean"
                    ? raw
                        ? "Checked"
                        : "Unchecked"
                    : stringifyPropertyValue(raw).trim();
            if (!val) {
                ungrouped.push(row);
            } else {
                const list = buckets.get(val) ?? [];
                list.push(row);
                buckets.set(val, list);
            }
        }

        const result: { key: string; label: string; rows: DatabaseRow[] }[] =
            [];
        if (ungrouped.length > 0) {
            result.push({
                key: UNGROUPED,
                label: `No ${groupColumn.displayName}`,
                rows: ungrouped,
            });
        }
        for (const [key, list] of buckets.entries()) {
            result.push({ key, label: key, rows: list });
        }
        return result;
    });

    function handleDragStart(event: DragEvent, row: DatabaseRow): void {
        event.dataTransfer?.setData("application/x-pustakam-row", row.filePath);
    }

    function handleDrop(event: DragEvent, groupKey: string): void {
        event.preventDefault();
        dragOverGroup = null;
        const filePath = event.dataTransfer?.getData(
            "application/x-pustakam-row"
        );
        if (!filePath) return;
        const row = rows.find((r) => r.filePath === filePath);
        if (!row) return;
        onMoveRowToGroup(row, groupKey === UNGROUPED ? "" : groupKey);
    }
</script>

<div class="n-board-wrap">
    {#if groupableColumns.length > 1}
        <div class="n-board-controls">
            <span class="n-board-ctrl-label">Group by</span>
            <select
                class="n-board-select"
                value={groupColumn?.key ?? ""}
                onchange={(e) => onChangeGroupBy(e.currentTarget.value)}
            >
                {#each groupableColumns as col (col.key)}
                    <option value={col.key}>{col.displayName}</option>
                {/each}
            </select>
        </div>
    {/if}

    <div class="n-board-lanes pustakam-scroll">
        {#each groups as group (group.key)}
            {@const color =
                group.key === UNGROUPED
                    ? "default"
                    : pickOptionColor(group.label, groupColumn?.optionColors)}
            <div
                class="n-lane"
                class:is-drag-over={dragOverGroup === group.key}
                role="region"
                aria-label={group.label}
                ondragover={(e) => {
                    if (
                        e.dataTransfer?.types.includes(
                            "application/x-pustakam-row"
                        )
                    ) {
                        e.preventDefault();
                        dragOverGroup = group.key;
                    }
                }}
                ondragleave={() => {
                    if (dragOverGroup === group.key) dragOverGroup = null;
                }}
                ondrop={(e) => handleDrop(e, group.key)}
            >
                <div class="n-lane-head">
                    <span
                        class={`pustakam-pill pustakam-pill-${color}`}
                        class:is-status={isStatusCol}
                    >
                        {#if isStatusCol}
                            <span class="pustakam-status-dot"></span>
                        {/if}
                        <span>{group.label}</span>
                    </span>
                    <span class="n-lane-count">{group.rows.length}</span>
                </div>

                <div class="n-lane-cards">
                    {#each group.rows as row (row.filePath)}
                        <div
                            class="n-card"
                            role="button"
                            tabindex="0"
                            draggable="true"
                            ondragstart={(e) => handleDragStart(e, row)}
                            onclick={(e) =>
                                onOpenRow(row, e.metaKey || e.ctrlKey)}
                            onkeydown={(e) => {
                                if (e.key === "Enter") onOpenRow(row);
                            }}
                        >
                            <div class="n-card-title-row">
                                {#if row.icon?.kind === "emoji"}
                                    <span class="n-card-emoji"
                                        >{row.icon.value}</span
                                    >
                                {:else if row.icon?.kind === "lucide"}
                                    <span
                                        class="n-ico-sm"
                                        use:lucide={row.icon.value}
                                    ></span>
                                {:else}
                                    <span
                                        class="n-ico-sm n-muted-ico"
                                        use:lucide={"file-text"}
                                    ></span>
                                {/if}
                                <span class="n-card-title">{row.title}</span>
                            </div>

                            {#if cardColumns.length > 0}
                                <div class="n-card-props">
                                    {#each cardColumns as col (col.key)}
                                        {@const val = row.properties[col.key]}
                                        {#if val !== undefined && val !== null && val !== "" && !(Array.isArray(val) && val.length === 0)}
                                            <div class="n-card-prop">
                                                {#if col.type === "multi_select" && Array.isArray(val)}
                                                    <div class="n-card-pills">
                                                        {#each val as item (String(item))}
                                                            <span
                                                                class={`pustakam-pill pustakam-pill-${pickOptionColor(String(item), col.optionColors)}`}
                                                            >
                                                                {String(item)}
                                                            </span>
                                                        {/each}
                                                    </div>
                                                {:else if col.type === "select"}
                                                    {@const strVal =
                                                        stringifyPropertyValue(
                                                            val
                                                        )}
                                                    <span
                                                        class={`pustakam-pill pustakam-pill-${pickOptionColor(strVal, col.optionColors)}`}
                                                    >
                                                        {strVal}
                                                    </span>
                                                {:else if col.type === "date"}
                                                    <span class="n-card-text"
                                                        >{formatDateDisplay(
                                                            val
                                                        )}</span
                                                    >
                                                {:else if col.type === "checkbox"}
                                                    <span class="n-card-text"
                                                        >{col.displayName}: {val
                                                            ? "Yes"
                                                            : "No"}</span
                                                    >
                                                {:else}
                                                    <span class="n-card-text"
                                                        >{stringifyPropertyValue(
                                                            val
                                                        )}</span
                                                    >
                                                {/if}
                                            </div>
                                        {/if}
                                    {/each}
                                </div>
                            {/if}
                        </div>
                    {/each}

                    <button
                        type="button"
                        class="n-lane-new-btn"
                        onclick={() =>
                            onCreateRowInGroup(
                                group.key === UNGROUPED ? "" : group.label
                            )}
                    >
                        <span class="n-ico-xs" use:lucide={"plus"}></span>
                        <span>New page</span>
                    </button>
                </div>
            </div>
        {/each}
    </div>
</div>

<style>
    .n-board-wrap {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 8px;
        padding-bottom: 32px;
    }

    .n-board-controls {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        color: var(--n-text-secondary);
    }

    .n-board-select {
        height: 26px;
        font-size: 12.5px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        padding: 0 6px;
    }

    .n-board-lanes {
        display: flex;
        align-items: flex-start;
        gap: 14px;
        overflow-x: auto;
        padding-bottom: 12px;
    }

    .n-lane {
        width: 268px;
        min-width: 268px;
        border-radius: 8px;
        padding: 6px;
        background-color: var(--n-bg-subtle);
        transition: background-color 0.1s ease;
    }

    .n-lane.is-drag-over {
        background-color: var(--n-accent-soft);
        outline: 1.5px dashed var(--n-accent);
    }

    .n-lane-head {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 4px 10px;
    }

    .n-lane-count {
        font-size: 12.5px;
        color: var(--n-text-muted);
    }

    .n-lane-cards {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .n-card {
        background-color: var(--n-bg-elevated);
        border-radius: 6px;
        padding: 10px 11px;
        box-shadow: var(--n-shadow-card);
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 7px;
        transition: background-color 0.1s ease;
    }

    .n-card:hover {
        background-color: var(--n-bg-hover);
    }

    .n-card-title-row {
        display: flex;
        align-items: flex-start;
        gap: 6px;
    }

    .n-card-emoji {
        font-size: 15px;
        line-height: 1.3;
    }

    .n-muted-ico {
        color: var(--n-text-muted);
    }

    .n-card-title {
        font-size: 14px;
        font-weight: 500;
        color: var(--n-text);
        line-height: 1.35;
        word-break: break-word;
    }

    .n-card-props {
        display: flex;
        flex-direction: column;
        gap: 5px;
    }

    .n-card-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
    }

    .n-card-text {
        font-size: 12px;
        color: var(--n-text-secondary);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
    }

    .n-lane-new-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 7px 8px;
        border-radius: 5px;
        font-size: 13px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-lane-new-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-ico-sm :global(svg) {
        width: 14px;
        height: 14px;
        margin-top: 2px;
    }

    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

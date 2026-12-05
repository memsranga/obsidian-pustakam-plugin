<script lang="ts">
    import { Menu } from "obsidian";
    import { EDITABLE_PROPERTY_TYPES } from "src/constants";
    import type {
        DatabasePropertyType,
        DatabaseRow,
        PeekMode,
        PillColorName,
        ResolvedPropertyColumn,
        SortRule,
    } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";
    import CellEditor from "./CellEditor.svelte";

    interface Props {
        columns: ResolvedPropertyColumn[];
        rows: DatabaseRow[];
        sorts: SortRule[];
        supportsPeek?: boolean;
        onOpenRow: (
            row: DatabaseRow,
            mode?: PeekMode,
            newTab?: boolean
        ) => void;
        onDeleteRow: (row: DatabaseRow) => void;
        onUpdateCell: (row: DatabaseRow, key: string, value: unknown) => void;
        onCreateOption?: (
            key: string,
            option: string,
            color: PillColorName
        ) => void;
        onOptionColorChange: (
            key: string,
            option: string,
            color: PillColorName
        ) => void;
        onRenameOption?: (
            key: string,
            oldOption: string,
            newOption: string
        ) => void;
        onDeleteOption?: (key: string, option: string) => void;
        onReorderOptions?: (key: string, nextOrder: string[]) => void;
        onResizeColumn: (key: string, width: number) => void;
        onQuickSort: (key: string) => void;
        onAddProperty?: (name: string, type: DatabasePropertyType) => void;
        onCreateRow: () => void;
    }

    let {
        columns,
        rows,
        sorts,
        supportsPeek = true,
        onOpenRow,
        onDeleteRow,
        onUpdateCell,
        onCreateOption,
        onOptionColorChange,
        onRenameOption,
        onDeleteOption,
        onReorderOptions,
        onResizeColumn,
        onQuickSort,
        onAddProperty,
        onCreateRow,
    }: Props = $props();

    let addColOpen = $state(false);
    let addColName = $state("");
    let addColType = $state<DatabasePropertyType>("text");
    let addColBtnEl = $state<HTMLElement | null>(null);
    let addColInputEl = $state<HTMLInputElement | null>(null);

    function toggleAddCol(): void {
        if (addColOpen) {
            addColOpen = false;
            return;
        }
        addColName = "";
        addColType = "text";
        addColOpen = true;
        queueMicrotask(() => addColInputEl?.focus());
    }

    function submitAddCol(): void {
        const clean = addColName.trim();
        if (!clean || !onAddProperty) return;
        onAddProperty(clean, addColType);
        addColName = "";
        addColOpen = false;
    }

    function openRowMenu(event: MouseEvent, row: DatabaseRow): void {
        event.preventDefault();
        const menu = new Menu();
        if (supportsPeek) {
            menu.addItem((item) =>
                item
                    .setTitle("Open in side peek")
                    .setIcon("panel-right-open")
                    .onClick(() => onOpenRow(row, "side"))
            );
            menu.addItem((item) =>
                item
                    .setTitle("Open in center peek")
                    .setIcon("square")
                    .onClick(() => onOpenRow(row, "center"))
            );
        }
        menu.addItem((item) =>
            item
                .setTitle("Open in split tab")
                .setIcon("columns-2")
                .onClick(() => onOpenRow(row, "split"))
        );
        menu.addItem((item) =>
            item
                .setTitle("Open in new tab")
                .setIcon("file-plus")
                .onClick(() => onOpenRow(row, "tab"))
        );
        menu.addItem((item) =>
            item
                .setTitle(
                    supportsPeek ? "Open as full page" : "Open in current tab"
                )
                .setIcon("maximize-2")
                .onClick(() => onOpenRow(row, "full"))
        );
        menu.addSeparator();
        menu.addItem((item) =>
            item
                .setTitle("Move to Trash")
                .setIcon("trash-2")
                .onClick(() => onDeleteRow(row))
        );
        menu.showAtMouseEvent(event);
    }

    let visibleColumns = $derived(columns.filter((c) => c.visible));
    let resizingKey = $state<string | null>(null);
    let liveWidths = $state<Record<string, number>>({});

    function columnIcon(type: DatabasePropertyType): string {
        switch (type) {
            case "title":
                return "type";
            case "text":
                return "align-left";
            case "number":
                return "hash";
            case "select":
                return "circle-dot";
            case "multi_select":
                return "tags";
            case "date":
                return "calendar";
            case "checkbox":
                return "check-square";
            case "url":
                return "link";
        }
    }

    function sortDirFor(key: string): "ASC" | "DESC" | null {
        const match = sorts.find((s) => s.property === key);
        return match ? match.direction : null;
    }

    function widthOf(col: ResolvedPropertyColumn): number {
        return liveWidths[col.key] ?? col.width;
    }

    function startColumnResize(
        event: MouseEvent,
        col: ResolvedPropertyColumn
    ): void {
        event.preventDefault();
        event.stopPropagation();
        resizingKey = col.key;
        const startX = event.clientX;
        const startW = widthOf(col);

        const onMove = (e: MouseEvent) => {
            const next = Math.max(
                72,
                Math.min(720, startW + (e.clientX - startX))
            );
            liveWidths = { ...liveWidths, [col.key]: next };
        };

        const onUp = () => {
            const finalW = liveWidths[col.key] ?? startW;
            resizingKey = null;
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
            onResizeColumn(col.key, Math.round(finalW));
        };

        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
    }
</script>

<div
    class="n-table-scroll pustakam-scroll"
    class:is-resizing={resizingKey !== null}
>
    <table class="n-table">
        <thead>
            <tr>
                {#each visibleColumns as col (col.key)}
                    {@const dir = sortDirFor(col.key)}
                    <th
                        style:width={`${widthOf(col)}px`}
                        style:min-width={`${widthOf(col)}px`}
                    >
                        <div class="n-th-inner">
                            <button
                                type="button"
                                class="n-th-btn"
                                onclick={() => onQuickSort(col.key)}
                            >
                                <span
                                    class="n-th-ico"
                                    use:lucide={columnIcon(col.type)}
                                ></span>
                                <span class="n-th-label">{col.displayName}</span
                                >
                                {#if dir}
                                    <span
                                        class="n-th-sort"
                                        use:lucide={dir === "ASC"
                                            ? "arrow-up"
                                            : "arrow-down"}
                                    ></span>
                                {/if}
                            </button>
                            <button
                                type="button"
                                class="n-col-resizer"
                                aria-label={`Resize ${col.displayName} column`}
                                tabindex="-1"
                                onmousedown={(e) => startColumnResize(e, col)}
                            ></button>
                        </div>
                    </th>
                {/each}
                <th class="n-th-spacer">
                    {#if onAddProperty}
                        <button
                            bind:this={addColBtnEl}
                            type="button"
                            class="n-add-col-btn"
                            title="Add property"
                            onclick={toggleAddCol}
                        >
                            <span class="n-th-ico" use:lucide={"plus"}></span>
                        </button>
                    {/if}
                </th>
            </tr>
        </thead>

        <tbody>
            {#each rows as row (row.filePath)}
                <tr class="n-tr" oncontextmenu={(e) => openRowMenu(e, row)}>
                    {#each visibleColumns as col (col.key)}
                        <td
                            style:width={`${widthOf(col)}px`}
                            style:max-width={`${widthOf(col)}px`}
                        >
                            {#if col.key === "file.name"}
                                <div class="n-title-cell">
                                    <button
                                        type="button"
                                        class="n-title-link"
                                        onclick={(e) =>
                                            onOpenRow(
                                                row,
                                                undefined,
                                                e.metaKey || e.ctrlKey
                                            )}
                                    >
                                        <span class="n-row-ico">
                                            {#if row.icon?.kind === "emoji"}
                                                <span class="n-row-emoji"
                                                    >{row.icon.value}</span
                                                >
                                            {:else if row.icon?.kind === "lucide"}
                                                <span
                                                    class="n-ico-sm"
                                                    use:lucide={row.icon.value}
                                                ></span>
                                            {:else}
                                                <span
                                                    class="n-ico-sm"
                                                    use:lucide={"file-text"}
                                                ></span>
                                            {/if}
                                        </span>
                                        <span class="n-row-title-text"
                                            >{row.title}</span
                                        >
                                    </button>
                                    <button
                                        type="button"
                                        class="n-open-pill"
                                        onclick={(e) =>
                                            onOpenRow(
                                                row,
                                                undefined,
                                                e.metaKey || e.ctrlKey
                                            )}
                                    >
                                        <span
                                            class="n-ico-xs"
                                            use:lucide={supportsPeek
                                                ? "panel-right-open"
                                                : "columns-2"}
                                        ></span>
                                        <span>OPEN</span>
                                    </button>
                                </div>
                            {:else}
                                <CellEditor
                                    column={col}
                                    value={row.properties[col.key]}
                                    onUpdate={(val) =>
                                        onUpdateCell(row, col.key, val)}
                                    onCreateOption={onCreateOption
                                        ? (opt: string, color: PillColorName) =>
                                              onCreateOption(
                                                  col.key,
                                                  opt,
                                                  color
                                              )
                                        : undefined}
                                    onOptionColorChange={(
                                        opt: string,
                                        color: PillColorName
                                    ) =>
                                        onOptionColorChange(
                                            col.key,
                                            opt,
                                            color
                                        )}
                                    onRenameOption={onRenameOption
                                        ? (oldOpt: string, newOpt: string) =>
                                              onRenameOption(
                                                  col.key,
                                                  oldOpt,
                                                  newOpt
                                              )
                                        : undefined}
                                    onDeleteOption={onDeleteOption
                                        ? (opt: string) =>
                                              onDeleteOption(col.key, opt)
                                        : undefined}
                                    onReorderOptions={onReorderOptions
                                        ? (nextOrder: string[]) =>
                                              onReorderOptions(
                                                  col.key,
                                                  nextOrder
                                              )
                                        : undefined}
                                />
                            {/if}
                        </td>
                    {/each}
                    <td class="n-td-spacer"></td>
                </tr>
            {/each}
        </tbody>

        <tfoot>
            <tr class="n-new-row">
                <td colspan={visibleColumns.length + 1}>
                    <button
                        type="button"
                        class="n-new-row-btn"
                        onclick={onCreateRow}
                    >
                        <span class="n-ico-sm" use:lucide={"plus"}></span>
                        <span>New page</span>
                    </button>
                </td>
            </tr>
            <tr class="n-summary-row">
                <td colspan={visibleColumns.length + 1}>
                    <span class="n-count-label">COUNT</span>
                    <span class="n-count-val">{rows.length}</span>
                </td>
            </tr>
        </tfoot>
    </table>
</div>

<Popover
    open={addColOpen}
    anchor={addColBtnEl}
    align="end"
    width={240}
    ariaLabel="Add property"
    onClose={() => (addColOpen = false)}
>
    <div class="n-add-col-pop">
        <div class="n-add-col-title">Add property</div>
        <input
            bind:this={addColInputEl}
            class="n-add-col-input"
            type="text"
            placeholder="Property name..."
            bind:value={addColName}
            onkeydown={(e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    submitAddCol();
                } else if (e.key === "Escape") {
                    addColOpen = false;
                }
            }}
        />
        <div class="n-add-col-row">
            <select class="n-add-col-select" bind:value={addColType}>
                {#each EDITABLE_PROPERTY_TYPES as pt (pt.value)}
                    <option value={pt.value}>{pt.label}</option>
                {/each}
            </select>
            <button
                type="button"
                class="pustakam-btn pustakam-btn-primary"
                onclick={submitAddCol}
            >
                Add
            </button>
        </div>
    </div>
</Popover>

<style>
    .n-table-scroll {
        width: 100%;
        overflow-x: auto;
        overflow-y: visible;
        padding-bottom: 14px;
    }

    .n-table-scroll.is-resizing {
        user-select: none;
        cursor: col-resize;
    }

    .n-table {
        width: max-content;
        min-width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
        font-family: var(--pustakam-font-sans);
    }

    thead th {
        position: sticky;
        top: 0;
        z-index: 5;
        background-color: var(--n-bg);
        border-bottom: 1px solid var(--n-border);
        border-right: 1px solid var(--n-border);
        padding: 0;
        font-weight: 400;
        text-align: left;
    }

    thead th:last-child,
    tbody td:last-child {
        border-right: none;
    }

    .n-th-spacer,
    .n-td-spacer {
        width: 36px;
        min-width: 36px;
        border-right: none;
    }

    .n-add-col-btn {
        width: 32px;
        height: 33px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
    }

    .n-add-col-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-add-col-pop {
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .n-add-col-title {
        font-size: 12px;
        font-weight: 600;
        color: var(--n-text-muted);
    }

    .n-add-col-input {
        width: 100%;
        height: 30px;
        padding: 0 8px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        font-size: 13px;
    }

    .n-add-col-row {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .n-add-col-select {
        flex: 1;
        height: 28px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        font-size: 12.5px;
        padding: 0 6px;
    }

    .n-th-inner {
        position: relative;
        display: flex;
        align-items: center;
        height: 33px;
    }

    .n-th-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        height: 100%;
        padding: 0 8px;
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        color: var(--n-text-secondary);
        cursor: pointer;
        text-align: left;
    }

    .n-th-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-th-ico,
    .n-th-sort {
        color: var(--n-text-muted);
        display: inline-flex;
        flex-shrink: 0;
    }

    .n-th-ico :global(svg),
    .n-th-sort :global(svg) {
        width: 13px;
        height: 13px;
    }

    .n-th-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        flex: 1;
    }

    .n-col-resizer {
        position: absolute;
        right: -2px;
        top: 0;
        bottom: 0;
        width: 5px;
        height: 100%;
        cursor: col-resize;
        z-index: 6;
    }

    .n-col-resizer:hover {
        background-color: var(--n-accent);
    }

    tbody td {
        border-bottom: 1px solid var(--n-border);
        border-right: 1px solid var(--n-border);
        padding: 0;
        vertical-align: middle;
        overflow: visible;
    }

    .n-tr:hover {
        background-color: var(--n-bg-subtle);
    }

    .n-title-cell {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 33px;
        padding: 0 8px;
        gap: 6px;
    }

    .n-title-link {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        flex: 1;
        min-width: 0;
        padding: 5px 0;
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 7px;
        text-align: left;
        cursor: pointer;
        color: var(--n-text);
    }

    .n-row-ico {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-secondary);
        flex-shrink: 0;
    }

    .n-row-emoji {
        font-size: 15px;
        line-height: 1;
    }

    .n-row-title-text {
        font-size: 13.5px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        border-bottom: 1px solid transparent;
    }

    .n-title-link:hover .n-row-title-text {
        border-bottom-color: var(--n-border-strong);
    }

    .n-open-pill {
        appearance: none;
        border: 1px solid var(--n-border-strong);
        background-color: var(--n-bg-elevated);
        color: var(--n-text-secondary);
        box-shadow: var(--n-shadow-card);
        height: 22px;
        padding: 0 6px;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 10.5px;
        font-weight: 600;
        letter-spacing: 0.04em;
        cursor: pointer;
        opacity: 0;
        flex-shrink: 0;
        transition: opacity 0.1s ease;
    }

    .n-tr:hover .n-open-pill {
        opacity: 1;
    }

    .n-open-pill:hover {
        color: var(--n-text);
        background-color: var(--n-bg-hover);
    }

    .n-new-row td {
        border-bottom: 1px solid var(--n-border);
        padding: 0;
    }

    .n-new-row-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        height: 33px;
        padding: 0 10px;
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 13.5px;
        color: var(--n-text-muted);
        cursor: pointer;
        text-align: left;
    }

    .n-new-row-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-summary-row td {
        padding: 8px 10px;
        font-size: 12px;
        color: var(--n-text-muted);
    }

    .n-count-label {
        font-size: 10.5px;
        letter-spacing: 0.05em;
        margin-right: 6px;
    }

    .n-count-val {
        color: var(--n-text-secondary);
        font-weight: 500;
    }

    .n-ico-sm :global(svg) {
        width: 14px;
        height: 14px;
    }

    .n-ico-xs :global(svg) {
        width: 12px;
        height: 12px;
    }
</style>

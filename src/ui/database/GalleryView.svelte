<script lang="ts">
    import {
        formatDateDisplay,
        isStatusPropertyName,
        pickOptionColor,
        stringifyPropertyValue,
    } from "src/database/propertyTypes";
    import { isCssBackgroundCover } from "src/page/pageMetadata";
    import type {
        CardPreviewMode,
        CardSize,
        DatabaseRow,
        ResolvedPropertyColumn,
    } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";

    interface Props {
        columns: ResolvedPropertyColumn[];
        rows: DatabaseRow[];
        cardSize: CardSize;
        cardPreview: CardPreviewMode;
        onChangeCardSize: (size: CardSize) => void;
        onChangeCardPreview: (mode: CardPreviewMode) => void;
        onOpenRow: (row: DatabaseRow, newTab?: boolean) => void;
        onCreateRow: () => void;
    }

    let {
        columns,
        rows,
        cardSize,
        cardPreview,
        onChangeCardSize,
        onChangeCardPreview,
        onOpenRow,
        onCreateRow,
    }: Props = $props();

    let visibleProps = $derived(
        columns.filter((c) => c.visible && c.key !== "file.name").slice(0, 4)
    );

    let minColWidth = $derived(
        cardSize === "small" ? 200 : cardSize === "large" ? 330 : 260
    );
</script>

<div class="n-gallery-wrap">
    <div class="n-gallery-controls">
        <label class="n-gal-ctrl">
            <span>Card size</span>
            <select
                class="n-gal-select"
                value={cardSize}
                onchange={(e) =>
                    onChangeCardSize(e.currentTarget.value as CardSize)}
            >
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
            </select>
        </label>

        <label class="n-gal-ctrl">
            <span>Preview</span>
            <select
                class="n-gal-select"
                value={cardPreview}
                onchange={(e) =>
                    onChangeCardPreview(
                        e.currentTarget.value as CardPreviewMode
                    )}
            >
                <option value="content">Page content</option>
                <option value="cover">Page cover</option>
                <option value="none">None</option>
            </select>
        </label>
    </div>

    <div
        class="n-gallery-grid"
        style:grid-template-columns={`repeat(auto-fill, minmax(${minColWidth}px, 1fr))`}
    >
        {#each rows as row (row.filePath)}
            <div
                class="n-gcard"
                role="button"
                tabindex="0"
                onclick={(e) => onOpenRow(row, e.metaKey || e.ctrlKey)}
                onkeydown={(e) => {
                    if (e.key === "Enter") onOpenRow(row);
                }}
            >
                {#if cardPreview !== "none"}
                    <div class="n-gcard-preview">
                        {#if cardPreview === "cover" && row.cover}
                            {#if isCssBackgroundCover(row.cover)}
                                <div
                                    class="n-gcard-cover-fill"
                                    style:background={row.cover}
                                ></div>
                            {:else}
                                <img
                                    class="n-gcard-cover-img"
                                    src={row.cover}
                                    alt=""
                                />
                            {/if}
                        {:else if row.cover && !row.excerpt}
                            {#if isCssBackgroundCover(row.cover)}
                                <div
                                    class="n-gcard-cover-fill"
                                    style:background={row.cover}
                                ></div>
                            {:else}
                                <img
                                    class="n-gcard-cover-img"
                                    src={row.cover}
                                    alt=""
                                />
                            {/if}
                        {:else}
                            <div class="n-gcard-excerpt">
                                {row.excerpt || "Empty page"}
                            </div>
                        {/if}
                    </div>
                {/if}

                <div class="n-gcard-body">
                    <div class="n-gcard-title-row">
                        {#if row.icon?.kind === "emoji"}
                            <span class="n-gcard-emoji">{row.icon.value}</span>
                        {:else if row.icon?.kind === "lucide"}
                            <span class="n-ico-sm" use:lucide={row.icon.value}
                            ></span>
                        {:else}
                            <span
                                class="n-ico-sm n-muted"
                                use:lucide={"file-text"}
                            ></span>
                        {/if}
                        <span class="n-gcard-title">{row.title}</span>
                    </div>

                    {#if visibleProps.length > 0}
                        <div class="n-gcard-props">
                            {#each visibleProps as col (col.key)}
                                {@const val = row.properties[col.key]}
                                {#if val !== undefined && val !== null && val !== "" && !(Array.isArray(val) && val.length === 0)}
                                    <div class="n-gcard-prop">
                                        {#if col.type === "multi_select" && Array.isArray(val)}
                                            <div class="n-gcard-pills">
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
                                                stringifyPropertyValue(val)}
                                            {@const isStat =
                                                isStatusPropertyName(col.key)}
                                            <span
                                                class={`pustakam-pill pustakam-pill-${pickOptionColor(strVal, col.optionColors)}`}
                                                class:is-status={isStat}
                                            >
                                                {#if isStat}
                                                    <span
                                                        class="pustakam-status-dot"
                                                    ></span>
                                                {/if}
                                                <span>{strVal}</span>
                                            </span>
                                        {:else if col.type === "date"}
                                            <span class="n-gcard-text"
                                                >{formatDateDisplay(val)}</span
                                            >
                                        {:else}
                                            <span class="n-gcard-text"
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
            </div>
        {/each}

        <button type="button" class="n-gcard-new" onclick={onCreateRow}>
            <span class="n-ico-sm" use:lucide={"plus"}></span>
            <span>New page</span>
        </button>
    </div>
</div>

<style>
    .n-gallery-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-top: 8px;
        padding-bottom: 36px;
    }

    .n-gallery-controls {
        display: flex;
        align-items: center;
        gap: 14px;
    }

    .n-gal-ctrl {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12.5px;
        color: var(--n-text-secondary);
    }

    .n-gal-select {
        height: 26px;
        font-size: 12.5px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        padding: 0 6px;
    }

    .n-gallery-grid {
        display: grid;
        gap: 16px;
    }

    .n-gcard {
        border-radius: 8px;
        overflow: hidden;
        background-color: var(--n-bg-elevated);
        box-shadow: var(--n-shadow-card);
        cursor: pointer;
        display: flex;
        flex-direction: column;
        transition:
            transform 0.1s ease,
            background-color 0.1s ease;
    }

    .n-gcard:hover {
        background-color: var(--n-bg-hover);
    }

    .n-gcard-preview {
        height: 140px;
        border-bottom: 1px solid var(--n-border);
        background-color: var(--n-bg-subtle);
        overflow: hidden;
    }

    .n-gcard-cover-fill,
    .n-gcard-cover-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    .n-gcard-excerpt {
        padding: 12px 14px;
        font-size: 12px;
        line-height: 1.5;
        color: var(--n-text-secondary);
        display: -webkit-box;
        -webkit-line-clamp: 6;
        line-clamp: 6;
        -webkit-box-orient: vertical;
        overflow: hidden;
    }

    .n-gcard-body {
        padding: 10px 12px 12px;
        display: flex;
        flex-direction: column;
        gap: 7px;
    }

    .n-gcard-title-row {
        display: flex;
        align-items: flex-start;
        gap: 6px;
    }

    .n-gcard-emoji {
        font-size: 15px;
        line-height: 1.3;
    }

    .n-muted {
        color: var(--n-text-muted);
    }

    .n-gcard-title {
        font-size: 14px;
        font-weight: 500;
        color: var(--n-text);
        line-height: 1.35;
    }

    .n-gcard-props {
        display: flex;
        flex-direction: column;
        gap: 5px;
    }

    .n-gcard-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
    }

    .n-gcard-text {
        font-size: 12px;
        color: var(--n-text-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        display: block;
    }

    .n-gcard-new {
        appearance: none;
        border: 1px dashed var(--n-border-strong);
        background: transparent;
        box-shadow: none;
        border-radius: 8px;
        min-height: 120px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: 13.5px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-gcard-new:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-ico-sm :global(svg) {
        width: 14px;
        height: 14px;
    }
</style>

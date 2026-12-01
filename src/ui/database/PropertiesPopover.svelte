<script lang="ts">
    import { EDITABLE_PROPERTY_TYPES } from "src/constants";
    import type {
        DatabasePropertyType,
        ResolvedPropertyColumn,
    } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import { stopClick } from "src/ui/actions/stopClick";

    interface Props {
        columns: ResolvedPropertyColumn[];
        onToggleVisibility: (key: string) => void;
        onChangeType: (key: string, type: DatabasePropertyType) => void;
        onMoveColumn: (key: string, delta: -1 | 1) => void;
        onAddProperty: (name: string, type: DatabasePropertyType) => void;
    }

    let {
        columns,
        onToggleVisibility,
        onChangeType,
        onMoveColumn,
        onAddProperty,
    }: Props = $props();

    let newName = $state("");
    let newType = $state<DatabasePropertyType>("select");

    function submitNew(): void {
        const clean = newName.trim();
        if (!clean) return;
        onAddProperty(clean, newType);
        newName = "";
    }
</script>

<div
    class="pustakam-popover n-props-pop"
    role="dialog"
    tabindex="-1"
    aria-label="Database properties"
    use:stopClick
>
    <div class="n-pop-title">Properties</div>

    <div class="n-props-list pustakam-scroll">
        {#each columns as col, idx (col.key)}
            <div class="n-prop-item">
                <div class="n-prop-order-btns">
                    <button
                        type="button"
                        class="n-mini-btn"
                        disabled={idx <= 1}
                        title="Move up"
                        onclick={() => onMoveColumn(col.key, -1)}
                    >
                        <span class="n-ico-xs" use:lucide={"chevron-up"}></span>
                    </button>
                    <button
                        type="button"
                        class="n-mini-btn"
                        disabled={idx === 0 || idx === columns.length - 1}
                        title="Move down"
                        onclick={() => onMoveColumn(col.key, 1)}
                    >
                        <span class="n-ico-xs" use:lucide={"chevron-down"}
                        ></span>
                    </button>
                </div>

                <span class="n-prop-name">{col.displayName}</span>

                {#if col.key !== "file.name"}
                    <select
                        class="n-type-select"
                        value={col.type}
                        onchange={(e) =>
                            onChangeType(
                                col.key,
                                e.currentTarget.value as DatabasePropertyType
                            )}
                    >
                        {#each EDITABLE_PROPERTY_TYPES as pt (pt.value)}
                            <option value={pt.value}>{pt.label}</option>
                        {/each}
                    </select>

                    <button
                        type="button"
                        class="n-vis-btn"
                        class:is-hidden={!col.visible}
                        title={col.visible ? "Hide property" : "Show property"}
                        onclick={() => onToggleVisibility(col.key)}
                    >
                        <span
                            class="n-ico-xs"
                            use:lucide={col.visible ? "eye" : "eye-off"}
                        ></span>
                    </button>
                {:else}
                    <span class="n-title-badge">Title</span>
                {/if}
            </div>
        {/each}
    </div>

    <div class="n-add-prop-bar">
        <input
            class="n-new-prop-input"
            type="text"
            placeholder="New property name..."
            bind:value={newName}
            onkeydown={(e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    submitNew();
                }
            }}
        />
        <select class="n-type-select" bind:value={newType}>
            {#each EDITABLE_PROPERTY_TYPES as pt (pt.value)}
                <option value={pt.value}>{pt.label}</option>
            {/each}
        </select>
        <button
            type="button"
            class="pustakam-btn pustakam-btn-primary"
            onclick={submitNew}
        >
            Add
        </button>
    </div>
</div>

<style>
    .n-props-pop {
        width: 340px;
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

    .n-props-list {
        max-height: 260px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .n-prop-item {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 3px 4px;
        border-radius: 4px;
    }

    .n-prop-item:hover {
        background-color: var(--n-bg-hover);
    }

    .n-prop-order-btns {
        display: flex;
        flex-direction: column;
    }

    .n-mini-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 16px;
        height: 12px;
        padding: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-mini-btn:disabled {
        opacity: 0.25;
        cursor: default;
    }

    .n-prop-name {
        flex: 1;
        min-width: 0;
        font-size: 13px;
        color: var(--n-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .n-type-select {
        height: 24px;
        font-size: 12px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text-secondary);
        padding: 0 4px;
    }

    .n-vis-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 26px;
        height: 24px;
        padding: 0;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-secondary);
        cursor: pointer;
    }

    .n-vis-btn.is-hidden {
        color: var(--n-text-muted);
        opacity: 0.55;
    }

    .n-vis-btn:hover {
        background-color: var(--n-bg-active);
    }

    .n-title-badge {
        font-size: 11px;
        padding: 2px 6px;
        border-radius: 3px;
        background-color: var(--n-bg-hover);
        color: var(--n-text-muted);
    }

    .n-add-prop-bar {
        display: flex;
        align-items: center;
        gap: 6px;
        padding-top: 8px;
        border-top: 1px solid var(--n-border);
    }

    .n-new-prop-input {
        flex: 1;
        min-width: 0;
        height: 26px;
        padding: 0 7px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        font-size: 12.5px;
    }

    .n-ico-xs :global(svg) {
        width: 12px;
        height: 12px;
    }
</style>

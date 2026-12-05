<script lang="ts">
    import {
        getOperatorLabel,
        getOperatorsForPropertyType,
        operatorNeedsValue,
    } from "src/database/filterEngine";
    import {
        isStatusPropertyName,
        pickOptionColor,
    } from "src/database/propertyTypes";
    import type {
        FilterGroup,
        FilterOperator,
        FilterRule,
        ResolvedPropertyColumn,
    } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";

    interface Props {
        columns: ResolvedPropertyColumn[];
        filter: FilterGroup;
        openPickerSignal?: number;
        onChange: (next: FilterGroup) => void;
    }

    let { columns, filter, openPickerSignal = 0, onChange }: Props = $props();

    let activeRuleId = $state<string | null>(null);
    let activeRuleAnchor = $state<HTMLElement | null>(null);
    let addPickerOpen = $state(false);
    let addFilterBtnEl = $state<HTMLButtonElement | null>(null);
    let lastSignal = $state(0);

    function trackRuleAnchor(node: HTMLElement, ruleId: string) {
        if (activeRuleId === ruleId) {
            activeRuleAnchor = node;
        }
        return {
            update(nextId: string) {
                if (activeRuleId === nextId) {
                    activeRuleAnchor = node;
                }
            },
            destroy() {
                if (activeRuleAnchor === node) {
                    activeRuleAnchor = null;
                }
            },
        };
    }

    $effect(() => {
        if (openPickerSignal > lastSignal && addFilterBtnEl) {
            lastSignal = openPickerSignal;
            if (filter.rules.length === 0) {
                activeRuleId = null;
                addPickerOpen = true;
            }
        }
    });

    function findColumn(key: string): ResolvedPropertyColumn | undefined {
        return columns.find((c) => c.key === key);
    }

    function addRuleForProperty(col: ResolvedPropertyColumn): void {
        const ops = getOperatorsForPropertyType(col.type);
        const defaultOp = ops[0]?.operator ?? "contains";
        const newRule: FilterRule = {
            id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            property: col.key,
            operator: defaultOp,
            value: col.options[0] ?? "",
        };
        onChange({
            conjunction: filter.conjunction,
            rules: [...filter.rules, newRule],
        });
        addPickerOpen = false;
        activeRuleId = newRule.id;
    }

    function updateRule(ruleId: string, patch: Partial<FilterRule>): void {
        onChange({
            conjunction: filter.conjunction,
            rules: filter.rules.map((r) =>
                r.id === ruleId ? { ...r, ...patch } : r
            ),
        });
    }

    function removeRule(ruleId: string): void {
        onChange({
            conjunction: filter.conjunction,
            rules: filter.rules.filter((r) => r.id !== ruleId),
        });
        if (activeRuleId === ruleId) activeRuleId = null;
    }

    function toggleConjunction(): void {
        onChange({
            conjunction: filter.conjunction === "and" ? "or" : "and",
            rules: filter.rules,
        });
    }

    function clearAll(): void {
        onChange({ conjunction: "and", rules: [] });
        activeRuleId = null;
    }
</script>

<div class="n-filter-bar">
    {#each filter.rules as rule, idx (rule.id)}
        {@const col = findColumn(rule.property)}
        {#if idx > 0}
            <button
                type="button"
                class="n-conj-btn"
                title="Switch between AND / OR"
                onclick={toggleConjunction}
            >
                {filter.conjunction.toUpperCase()}
            </button>
        {/if}

        <div class="n-rule-anchor">
            <button
                type="button"
                class="n-filter-pill"
                class:is-open={activeRuleId === rule.id}
                use:trackRuleAnchor={rule.id}
                onclick={(e) => {
                    addPickerOpen = false;
                    if (activeRuleId === rule.id) {
                        activeRuleId = null;
                    } else {
                        activeRuleAnchor = e.currentTarget;
                        activeRuleId = rule.id;
                    }
                }}
            >
                <span class="n-pill-prop"
                    >{col?.displayName ?? rule.property}</span
                >
                <span class="n-pill-op">{getOperatorLabel(rule.operator)}</span>
                {#if operatorNeedsValue(rule.operator) && rule.value}
                    <span class="n-pill-val">{rule.value}</span>
                {/if}
                <span class="n-ico-xs" use:lucide={"chevron-down"}></span>
            </button>

            <Popover
                open={activeRuleId === rule.id}
                anchor={activeRuleAnchor}
                align="start"
                width={268}
                ariaLabel={`Filter ${col?.displayName ?? rule.property}`}
                onClose={() => {
                    if (activeRuleId === rule.id) activeRuleId = null;
                }}
            >
                {@const operators = getOperatorsForPropertyType(
                    col?.type ?? "text"
                )}
                <div class="n-rule-popover">
                    <div class="n-rule-pop-head">
                        <span class="n-rule-pop-title"
                            >{col?.displayName ?? rule.property}</span
                        >
                        <select
                            class="n-rule-select"
                            value={rule.operator}
                            onchange={(e) =>
                                updateRule(rule.id, {
                                    operator: e.currentTarget
                                        .value as FilterOperator,
                                })}
                        >
                            {#each operators as op (op.operator)}
                                <option value={op.operator}>{op.label}</option>
                            {/each}
                        </select>
                        <button
                            type="button"
                            class="n-rule-del"
                            title="Delete filter"
                            onclick={() => removeRule(rule.id)}
                        >
                            <span class="n-ico-xs" use:lucide={"trash-2"}
                            ></span>
                        </button>
                    </div>

                    {#if operatorNeedsValue(rule.operator)}
                        {#if col && (col.type === "select" || col.type === "multi_select") && col.options.length > 0}
                            {@const isStat =
                                col.type === "select" &&
                                isStatusPropertyName(col.key)}
                            <div class="n-rule-options pustakam-scroll">
                                {#each col.options as opt (opt)}
                                    {@const color = pickOptionColor(
                                        opt,
                                        col.optionColors
                                    )}
                                    <button
                                        type="button"
                                        class="n-rule-opt-btn"
                                        class:is-selected={rule.value === opt}
                                        onclick={() =>
                                            updateRule(rule.id, { value: opt })}
                                    >
                                        <span
                                            class={`pustakam-pill pustakam-pill-${color}`}
                                            class:is-status={isStat}
                                        >
                                            {#if isStat}
                                                <span
                                                    class="pustakam-status-dot"
                                                ></span>
                                            {/if}
                                            <span>{opt}</span>
                                        </span>
                                        {#if rule.value === opt}
                                            <span
                                                class="n-ico-xs"
                                                use:lucide={"check"}
                                            ></span>
                                        {/if}
                                    </button>
                                {/each}
                            </div>
                        {:else}
                            <input
                                class="n-rule-input"
                                type={col?.type === "date"
                                    ? "date"
                                    : col?.type === "number"
                                      ? "number"
                                      : "text"}
                                placeholder="Type a value..."
                                value={rule.value}
                                oninput={(e) =>
                                    updateRule(rule.id, {
                                        value: e.currentTarget.value,
                                    })}
                            />
                        {/if}
                    {/if}
                </div>
            </Popover>
        </div>
    {/each}

    <div class="n-rule-anchor">
        <button
            bind:this={addFilterBtnEl}
            type="button"
            class="n-add-filter-btn"
            onclick={() => {
                activeRuleId = null;
                addPickerOpen = !addPickerOpen;
            }}
        >
            <span class="n-ico-xs" use:lucide={"plus"}></span>
            <span>Add filter</span>
        </button>

        <Popover
            open={addPickerOpen}
            anchor={addFilterBtnEl}
            align="start"
            width={210}
            ariaLabel="Add filter"
            onClose={() => (addPickerOpen = false)}
        >
            <div class="n-prop-picker pustakam-scroll">
                <div class="n-picker-head">Filter by...</div>
                {#each columns as col (col.key)}
                    <button
                        type="button"
                        class="n-picker-item"
                        onclick={() => addRuleForProperty(col)}
                    >
                        <span>{col.displayName}</span>
                    </button>
                {/each}
            </div>
        </Popover>
    </div>

    {#if filter.rules.length > 0}
        <button type="button" class="n-clear-btn" onclick={clearAll}>
            Clear
        </button>
    {/if}
</div>

<style>
    .n-filter-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 6px 0 8px;
        border-bottom: 1px solid var(--n-border);
    }

    .n-rule-anchor {
        position: relative;
    }

    .n-filter-pill {
        appearance: none;
        border: 1px solid var(--n-accent-border);
        background-color: var(--n-accent-soft);
        color: var(--n-accent);
        box-shadow: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 26px;
        padding: 0 9px;
        border-radius: 999px;
        font-size: 12.5px;
        cursor: pointer;
    }

    .n-filter-pill:hover,
    .n-filter-pill.is-open {
        background-color: color-mix(in srgb, var(--n-accent) 20%, transparent);
    }

    .n-pill-prop {
        font-weight: 600;
    }

    .n-pill-op {
        opacity: 0.85;
    }

    .n-pill-val {
        font-weight: 600;
        max-width: 120px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .n-conj-btn {
        appearance: none;
        border: 1px solid var(--n-border);
        background: transparent;
        box-shadow: none;
        height: 22px;
        padding: 0 6px;
        border-radius: 4px;
        font-size: 11px;
        font-weight: 600;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-conj-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-add-filter-btn,
    .n-clear-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 26px;
        padding: 0 8px;
        border-radius: 999px;
        font-size: 12.5px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-add-filter-btn:hover,
    .n-clear-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-rule-popover {
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .n-rule-pop-head {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .n-rule-pop-title {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--n-text-secondary);
        white-space: nowrap;
    }

    .n-rule-select {
        flex: 1;
        min-width: 0;
        height: 26px;
        font-size: 12.5px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        padding: 0 4px;
    }

    .n-rule-del {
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

    .n-rule-del:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-danger);
    }

    .n-rule-input {
        width: 100%;
        height: 30px;
        padding: 0 8px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        font-size: 13px;
    }

    .n-rule-options {
        max-height: 180px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .n-rule-opt-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 6px;
        border-radius: 4px;
        cursor: pointer;
        color: var(--n-text);
    }

    .n-rule-opt-btn:hover,
    .n-rule-opt-btn.is-selected {
        background-color: var(--n-bg-hover);
    }

    .n-prop-picker {
        max-height: 260px;
        overflow-y: auto;
        padding: 6px;
    }

    .n-picker-head {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--n-text-muted);
        padding: 4px 6px 6px;
    }

    .n-picker-item {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        text-align: left;
        padding: 6px 8px;
        border-radius: 4px;
        font-size: 13px;
        color: var(--n-text);
        cursor: pointer;
    }

    .n-picker-item:hover {
        background-color: var(--n-bg-hover);
    }

    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

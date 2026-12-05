<script lang="ts">
    import type { PageFont } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";

    interface Props {
        font: PageFont;
        smallText: boolean;
        fullWidth: boolean;
        showProperties: boolean;
        locked: boolean;
        wordCount: number;
        lastEditedText: string;
        onFontChange: (font: PageFont) => void;
        onToggleSmallText: () => void;
        onToggleFullWidth?: () => void;
        onToggleShowProperties?: () => void;
        onToggleLocked: () => void;
        onAddSubpage: () => void;
        onDuplicate: () => void;
        onDelete: () => void;
        onClose: () => void;
    }

    let {
        font,
        smallText,
        fullWidth,
        showProperties,
        locked,
        wordCount,
        lastEditedText,
        onFontChange,
        onToggleSmallText,
        onToggleFullWidth,
        onToggleShowProperties,
        onToggleLocked,
        onAddSubpage,
        onDuplicate,
        onDelete,
        onClose,
    }: Props = $props();

    const fontOptions: {
        id: PageFont;
        label: string;
        sampleClass: string;
    }[] = [
        { id: "default", label: "Default", sampleClass: "is-sans" },
        { id: "serif", label: "Serif", sampleClass: "is-serif" },
        { id: "mono", label: "Mono", sampleClass: "is-mono" },
    ];
</script>

<div class="n-style-popover">
    <div class="n-style-section">
        <div class="n-style-label">Font</div>
        <div class="n-font-cards">
            {#each fontOptions as opt (opt.id)}
                <button
                    type="button"
                    class="n-font-card"
                    class:is-active={font === opt.id}
                    onclick={() => onFontChange(opt.id)}
                >
                    <span class={`n-font-glyph ${opt.sampleClass}`}>Ag</span>
                    <span class="n-font-name">{opt.label}</span>
                </button>
            {/each}
        </div>
    </div>

    <div class="n-style-divider"></div>

    <div class="n-style-section">
        <button type="button" class="n-toggle-row" onclick={onToggleSmallText}>
            <span class="n-toggle-label">Small text</span>
            <span class="n-switch" class:is-on={smallText}>
                <span class="n-switch-thumb"></span>
            </span>
        </button>

        {#if onToggleFullWidth}
            <button
                type="button"
                class="n-toggle-row"
                onclick={onToggleFullWidth}
            >
                <span class="n-toggle-label">Full width</span>
                <span class="n-switch" class:is-on={fullWidth}>
                    <span class="n-switch-thumb"></span>
                </span>
            </button>
        {/if}

        {#if onToggleShowProperties}
            <button
                type="button"
                class="n-toggle-row"
                onclick={onToggleShowProperties}
            >
                <span class="n-toggle-label">Show properties</span>
                <span class="n-switch" class:is-on={showProperties}>
                    <span class="n-switch-thumb"></span>
                </span>
            </button>
        {/if}

        <button type="button" class="n-toggle-row" onclick={onToggleLocked}>
            <span class="n-toggle-label"
                >{locked ? "Unlock to edit" : "Lock page"}</span
            >
            <span class="n-switch" class:is-on={locked}>
                <span class="n-switch-thumb"></span>
            </span>
        </button>
    </div>

    <div class="n-style-divider"></div>

    <div class="n-style-section">
        <button
            type="button"
            class="n-action-row"
            onclick={() => {
                onAddSubpage();
                onClose();
            }}
        >
            <span class="n-row-icon" use:lucide={"file-plus-2"}></span>
            <span>Add subpage</span>
        </button>
        <button
            type="button"
            class="n-action-row"
            onclick={() => {
                onDuplicate();
                onClose();
            }}
        >
            <span class="n-row-icon" use:lucide={"copy"}></span>
            <span>Duplicate</span>
        </button>
        <button
            type="button"
            class="n-action-row is-danger"
            onclick={() => {
                onDelete();
                onClose();
            }}
        >
            <span class="n-row-icon" use:lucide={"trash-2"}></span>
            <span>Move to Trash</span>
        </button>
    </div>

    <div class="n-style-divider"></div>

    <div class="n-style-footer">
        <div>Word count: {wordCount.toLocaleString()} words</div>
        {#if lastEditedText}
            <div>Last edited {lastEditedText}</div>
        {/if}
    </div>
</div>

<style>
    .n-style-popover {
        width: 248px;
        padding: 6px 0;
        user-select: none;
    }

    .n-style-section {
        padding: 4px 10px;
    }

    .n-style-label {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--n-text-muted);
        margin: 2px 2px 6px;
    }

    .n-font-cards {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
    }

    .n-font-card {
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        box-shadow: none;
        border-radius: 6px;
        height: 58px;
        padding: 8px 4px 6px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        cursor: pointer;
        color: var(--n-text);
    }

    .n-font-card:hover {
        background-color: var(--n-bg-hover);
    }

    .n-font-card.is-active {
        color: var(--n-accent);
        background-color: var(--n-accent-soft);
        border-color: var(--n-accent-border);
    }

    .n-font-glyph {
        font-size: 21px;
        line-height: 1.1;
        font-weight: 500;
    }

    .n-font-glyph.is-sans {
        font-family: var(--pustakam-font-sans);
    }

    .n-font-glyph.is-serif {
        font-family: var(--pustakam-font-serif);
    }

    .n-font-glyph.is-mono {
        font-family: var(--pustakam-font-mono);
    }

    .n-font-name {
        font-size: 11.5px;
        color: var(--n-text-secondary);
    }

    .n-font-card.is-active .n-font-name {
        color: var(--n-accent);
        font-weight: 500;
    }

    .n-style-divider {
        height: 1px;
        background-color: var(--n-border);
        margin: 6px 0;
    }

    .n-toggle-row,
    .n-action-row {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 100%;
        height: 30px;
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 8px;
        padding: 0 8px;
        border-radius: 5px;
        color: var(--n-text);
        font-size: 13.5px;
        cursor: pointer;
        text-align: left;
    }

    .n-toggle-row {
        justify-content: space-between;
    }

    .n-toggle-row:hover,
    .n-action-row:hover {
        background-color: var(--n-bg-hover);
    }

    .n-action-row.is-danger:hover {
        color: var(--n-danger);
    }

    .n-row-icon {
        width: 16px;
        height: 16px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-secondary);
    }

    .n-row-icon :global(svg) {
        width: 15px;
        height: 15px;
    }

    .n-switch {
        width: 30px;
        height: 17px;
        border-radius: 10px;
        background-color: var(--n-border-strong);
        padding: 2px;
        display: inline-flex;
        align-items: center;
        transition: background-color 0.15s ease;
    }

    .n-switch.is-on {
        background-color: var(--n-accent);
    }

    .n-switch-thumb {
        width: 13px;
        height: 13px;
        border-radius: 50%;
        background-color: #ffffff;
        transition: transform 0.15s ease;
    }

    .n-switch.is-on .n-switch-thumb {
        transform: translateX(13px);
    }

    .n-style-footer {
        padding: 4px 14px 4px;
        font-size: 11.5px;
        color: var(--n-text-muted);
        line-height: 1.5;
    }
</style>

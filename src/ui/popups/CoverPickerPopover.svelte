<script lang="ts">
    import { COVER_PRESETS } from "src/constants";
    import { stopClick } from "src/ui/actions/stopClick";

    interface Props {
        currentCover?: string;
        coverPosition?: number;
        onSelect: (cover: string | undefined) => void;
        onPositionChange?: (position: number) => void;
        onClose: () => void;
    }

    let {
        currentCover,
        coverPosition = 50,
        onSelect,
        onPositionChange,
        onClose,
    }: Props = $props();

    let tab = $state<"gallery" | "link">("gallery");
    let linkDraft = $state("");

    $effect(() => {
        if (currentCover && currentCover.startsWith("http")) {
            linkDraft = currentCover;
        }
    });

    const colors = COVER_PRESETS.filter((p) => p.group === "Color");
    const gradients = COVER_PRESETS.filter((p) => p.group === "Gradient");
</script>

<div
    class="pustakam-popover n-cover-picker"
    role="dialog"
    tabindex="-1"
    aria-label="Choose cover"
    use:stopClick
>
    <div class="n-picker-tabs">
        <button
            type="button"
            class="n-picker-tab"
            class:is-active={tab === "gallery"}
            onclick={() => (tab = "gallery")}
        >
            Gallery
        </button>
        <button
            type="button"
            class="n-picker-tab"
            class:is-active={tab === "link"}
            onclick={() => (tab = "link")}
        >
            Link
        </button>
        <div class="n-picker-spacer"></div>
        {#if currentCover}
            <button
                type="button"
                class="n-picker-remove"
                onclick={() => {
                    onSelect(undefined);
                    onClose();
                }}
            >
                Remove
            </button>
        {/if}
    </div>

    <div class="n-cover-body pustakam-scroll">
        {#if tab === "gallery"}
            <div class="n-group-title">Color &amp; Gradient</div>
            <div class="n-swatch-grid">
                {#each colors as preset (preset.id)}
                    <button
                        type="button"
                        class="n-swatch"
                        class:is-selected={currentCover === preset.value}
                        style:background={preset.value}
                        title={preset.label}
                        onclick={() => {
                            onSelect(preset.value);
                            onClose();
                        }}
                    ></button>
                {/each}
            </div>
            <div class="n-group-title">Gradients</div>
            <div class="n-swatch-grid">
                {#each gradients as preset (preset.id)}
                    <button
                        type="button"
                        class="n-swatch"
                        class:is-selected={currentCover === preset.value}
                        style:background={preset.value}
                        title={preset.label}
                        onclick={() => {
                            onSelect(preset.value);
                            onClose();
                        }}
                    ></button>
                {/each}
            </div>
        {:else}
            <div class="n-link-panel">
                <input
                    type="url"
                    class="n-link-input"
                    placeholder="Paste an image link (https://...)"
                    bind:value={linkDraft}
                    onkeydown={(e) => {
                        if (e.key === "Enter" && linkDraft.trim()) {
                            onSelect(linkDraft.trim());
                            onClose();
                        }
                    }}
                />
                <button
                    type="button"
                    class="pustakam-btn pustakam-btn-primary n-link-submit"
                    onclick={() => {
                        if (linkDraft.trim()) {
                            onSelect(linkDraft.trim());
                            onClose();
                        }
                    }}
                >
                    Submit
                </button>
            </div>
        {/if}

        {#if currentCover && onPositionChange && currentCover.startsWith("http")}
            <div class="n-reposition-row">
                <span>Vertical position</span>
                <input
                    type="range"
                    min="0"
                    max="100"
                    value={coverPosition}
                    oninput={(e) =>
                        onPositionChange(Number(e.currentTarget.value))}
                />
            </div>
        {/if}
    </div>
</div>

<style>
    .n-cover-picker {
        width: 380px;
        max-height: 360px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .n-picker-tabs {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 8px 12px 0;
        border-bottom: 1px solid var(--n-border);
    }

    .n-picker-tab {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 6px 8px 8px;
        font-size: 13px;
        font-weight: 500;
        color: var(--n-text-secondary);
        border-bottom: 2px solid transparent;
        border-radius: 0;
        cursor: pointer;
    }

    .n-picker-tab.is-active {
        color: var(--n-text);
        border-bottom-color: var(--n-text);
    }

    .n-picker-spacer {
        flex: 1;
    }

    .n-picker-remove {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 4px 7px;
        margin-bottom: 4px;
        border-radius: 4px;
        font-size: 12.5px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-picker-remove:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-cover-body {
        padding: 10px 12px 14px;
        overflow-y: auto;
    }

    .n-group-title {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--n-text-muted);
        margin: 4px 0 8px;
    }

    .n-swatch-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 8px;
        margin-bottom: 12px;
    }

    .n-swatch {
        appearance: none;
        border: none;
        box-shadow: none;
        height: 48px;
        border-radius: 5px;
        cursor: pointer;
        transition:
            transform 0.1s ease,
            box-shadow 0.1s ease;
    }

    .n-swatch:hover {
        transform: scale(1.03);
    }

    .n-swatch.is-selected {
        outline: 2px solid var(--n-accent);
        outline-offset: 2px;
    }

    .n-link-panel {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 8px 0;
    }

    .n-link-input {
        width: 100%;
        padding: 7px 10px;
        border-radius: 5px;
        border: 1px solid var(--n-border-strong);
        background: var(--n-bg);
        color: var(--n-text);
        font-size: 13px;
    }

    .n-link-submit {
        align-self: center;
        padding: 7px 20px;
    }

    .n-reposition-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-top: 10px;
        border-top: 1px solid var(--n-border);
        font-size: 12.5px;
        color: var(--n-text-secondary);
    }
</style>

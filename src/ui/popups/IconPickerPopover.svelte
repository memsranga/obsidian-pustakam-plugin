<script lang="ts">
    import { EMOJI_GROUPS, LUCIDE_ICON_CHOICES } from "src/constants";
    import type { PageIcon } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import { stopClick } from "src/ui/actions/stopClick";

    interface Props {
        currentIcon?: PageIcon;
        onSelect: (icon: PageIcon | undefined) => void;
        onClose: () => void;
    }

    let { currentIcon, onSelect, onClose }: Props = $props();

    let tab = $state<"emoji" | "icons">("emoji");
    let query = $state("");

    let filteredLucide = $derived(
        query.trim()
            ? LUCIDE_ICON_CHOICES.filter((name) =>
                  name.toLowerCase().includes(query.trim().toLowerCase())
              )
            : LUCIDE_ICON_CHOICES
    );

    function pickRandom(): void {
        if (tab === "emoji") {
            const all = EMOJI_GROUPS.flatMap((g) => g.emojis);
            const random = all[Math.floor(Math.random() * all.length)] ?? "📄";
            onSelect({ kind: "emoji", value: random });
        } else {
            const random =
                LUCIDE_ICON_CHOICES[
                    Math.floor(Math.random() * LUCIDE_ICON_CHOICES.length)
                ] ?? "file-text";
            onSelect({ kind: "lucide", value: random });
        }
        onClose();
    }
</script>

<div
    class="pustakam-popover n-icon-picker"
    role="dialog"
    tabindex="-1"
    aria-label="Choose icon"
    use:stopClick
>
    <div class="n-picker-tabs">
        <button
            type="button"
            class="n-picker-tab"
            class:is-active={tab === "emoji"}
            onclick={() => (tab = "emoji")}
        >
            Emojis
        </button>
        <button
            type="button"
            class="n-picker-tab"
            class:is-active={tab === "icons"}
            onclick={() => (tab = "icons")}
        >
            Icons
        </button>
        <div class="n-picker-spacer"></div>
        <button type="button" class="n-picker-action" onclick={pickRandom}>
            Random
        </button>
        {#if currentIcon}
            <button
                type="button"
                class="n-picker-action"
                onclick={() => {
                    onSelect(undefined);
                    onClose();
                }}
            >
                Remove
            </button>
        {/if}
    </div>

    <div class="n-picker-search">
        <span class="n-search-ico" use:lucide={"search"}></span>
        <input
            type="text"
            class="n-search-input"
            placeholder={tab === "emoji"
                ? "Paste any emoji or filter..."
                : "Filter icons..."}
            bind:value={query}
            onkeydown={(e) => {
                if (e.key === "Enter" && tab === "emoji" && query.trim()) {
                    onSelect({ kind: "emoji", value: query.trim() });
                    onClose();
                } else if (e.key === "Escape") {
                    onClose();
                }
            }}
        />
    </div>

    <div class="n-picker-body pustakam-scroll">
        {#if tab === "emoji"}
            {#each EMOJI_GROUPS as group (group.name)}
                <div class="n-group-title">{group.name}</div>
                <div class="n-emoji-grid">
                    {#each group.emojis as emoji (emoji)}
                        <button
                            type="button"
                            class="n-emoji-btn"
                            onclick={() => {
                                onSelect({ kind: "emoji", value: emoji });
                                onClose();
                            }}
                        >
                            {emoji}
                        </button>
                    {/each}
                </div>
            {/each}
        {:else}
            <div class="n-lucide-grid">
                {#each filteredLucide as iconName (iconName)}
                    <button
                        type="button"
                        class="n-lucide-btn"
                        title={iconName}
                        onclick={() => {
                            onSelect({ kind: "lucide", value: iconName });
                            onClose();
                        }}
                    >
                        <span class="n-lucide-glyph" use:lucide={iconName}
                        ></span>
                    </button>
                {/each}
            </div>
        {/if}
    </div>
</div>

<style>
    .n-icon-picker {
        width: 340px;
        max-height: 360px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .n-picker-tabs {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 8px 10px 0;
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

    .n-picker-action {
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

    .n-picker-action:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-picker-search {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 8px 10px;
        padding: 5px 8px;
        border-radius: 5px;
        background-color: var(--n-bg-hover);
        border: 1px solid var(--n-border);
    }

    .n-search-ico {
        color: var(--n-text-muted);
        display: inline-flex;
    }

    .n-search-ico :global(svg) {
        width: 14px;
        height: 14px;
    }

    .n-search-input {
        flex: 1;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 0;
        height: 20px;
        font-size: 13px;
        color: var(--n-text);
        outline: none;
    }

    .n-picker-body {
        flex: 1;
        overflow-y: auto;
        padding: 0 10px 10px;
    }

    .n-group-title {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--n-text-muted);
        margin: 8px 0 4px;
    }

    .n-emoji-grid,
    .n-lucide-grid {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        gap: 2px;
    }

    .n-emoji-btn,
    .n-lucide-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        height: 34px;
        padding: 0;
        border-radius: 5px;
        font-size: 20px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        color: var(--n-text-secondary);
    }

    .n-emoji-btn:hover,
    .n-lucide-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-lucide-glyph :global(svg) {
        width: 18px;
        height: 18px;
    }
</style>

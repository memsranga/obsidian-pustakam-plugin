<script lang="ts">
    import type { PageIcon } from "src/types";
    import { autoResize } from "src/ui/actions/autoResize";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";
    import CoverPickerPopover from "src/ui/popups/CoverPickerPopover.svelte";
    import IconPickerPopover from "src/ui/popups/IconPickerPopover.svelte";

    interface Props {
        title: string;
        icon?: PageIcon;
        cover?: string;
        description: string;
        inline: boolean;
        onSelectIcon: (icon: PageIcon | undefined) => void;
        onSelectCover: (cover: string | undefined) => void;
        onCommitTitle: (nextTitle: string) => void;
        onCommitDescription: (nextDescription: string) => void;
        onOpenFullPage?: () => void;
    }

    let {
        title,
        icon,
        cover,
        description,
        inline,
        onSelectIcon,
        onSelectCover,
        onCommitTitle,
        onCommitDescription,
        onOpenFullPage,
    }: Props = $props();

    let titleDraft = $state("");
    let isEditingTitle = $state(false);
    let descDraft = $state("");
    let showDescription = $state(false);
    let descInputEl = $state<HTMLTextAreaElement | null>(null);
    let iconOpen = $state(false);
    let coverOpen = $state(false);
    let iconBtnEl = $state<HTMLButtonElement | null>(null);
    let coverBtnEl = $state<HTMLButtonElement | null>(null);

    $effect(() => {
        if (!isEditingTitle) {
            titleDraft = title;
        }
    });

    $effect(() => {
        descDraft = description;
        if (description.trim().length > 0) {
            showDescription = true;
        }
    });

    function toggleDescription(): void {
        if (showDescription) {
            showDescription = false;
        } else {
            showDescription = true;
            queueMicrotask(() => descInputEl?.focus());
        }
    }
</script>

<div class="n-db-header">
    {#if !inline}
        <div class="n-db-hover-actions">
            <div class="n-pop-anchor">
                <button
                    bind:this={iconBtnEl}
                    type="button"
                    class="n-hover-chip"
                    onclick={() => (iconOpen = !iconOpen)}
                >
                    <span class="n-ico-xs" use:lucide={"smile"}></span>
                    <span>{icon ? "Change icon" : "Add icon"}</span>
                </button>
                <Popover
                    open={iconOpen}
                    anchor={iconBtnEl}
                    align="start"
                    ariaLabel="Choose icon"
                    onClose={() => (iconOpen = false)}
                >
                    <IconPickerPopover
                        currentIcon={icon}
                        onSelect={onSelectIcon}
                        onClose={() => (iconOpen = false)}
                    />
                </Popover>
            </div>

            <div class="n-pop-anchor">
                <button
                    bind:this={coverBtnEl}
                    type="button"
                    class="n-hover-chip"
                    onclick={() => (coverOpen = !coverOpen)}
                >
                    <span class="n-ico-xs" use:lucide={"image"}></span>
                    <span>{cover ? "Change cover" : "Add cover"}</span>
                </button>
                <Popover
                    open={coverOpen}
                    anchor={coverBtnEl}
                    align="start"
                    ariaLabel="Choose cover"
                    onClose={() => (coverOpen = false)}
                >
                    <CoverPickerPopover
                        currentCover={cover}
                        onSelect={onSelectCover}
                        onClose={() => (coverOpen = false)}
                    />
                </Popover>
            </div>

            <button
                type="button"
                class="n-hover-chip"
                onclick={toggleDescription}
            >
                <span class="n-ico-xs" use:lucide={"info"}></span>
                <span
                    >{showDescription
                        ? "Hide description"
                        : "Add description"}</span
                >
            </button>
        </div>
    {/if}

    <div class="n-db-title-line">
        {#if icon?.kind === "emoji"}
            <span class="n-db-emoji" class:is-inline={inline}>{icon.value}</span
            >
        {:else if icon?.kind === "lucide"}
            <span class="n-db-lucide" use:lucide={icon.value}></span>
        {:else}
            <span class="n-db-lucide" use:lucide={"table-2"}></span>
        {/if}

        {#if inline}
            <h1 class="n-db-title is-inline">{title}</h1>
            {#if onOpenFullPage}
                <button
                    type="button"
                    class="pustakam-btn"
                    title="Open as full page"
                    onclick={onOpenFullPage}
                >
                    <span class="n-ico-xs" use:lucide={"maximize-2"}></span>
                </button>
            {/if}
        {:else}
            <textarea
                class="n-db-title-input"
                rows="1"
                use:autoResize={titleDraft}
                value={titleDraft}
                placeholder="Untitled Database"
                onfocus={() => (isEditingTitle = true)}
                oninput={(e) => (titleDraft = e.currentTarget.value)}
                onblur={() => {
                    isEditingTitle = false;
                    onCommitTitle(titleDraft);
                }}
                onkeydown={(e) => {
                    if (e.key === "Enter") {
                        e.preventDefault();
                        e.currentTarget.blur();
                    } else if (e.key === "Escape") {
                        titleDraft = title;
                        e.currentTarget.blur();
                    }
                }}
            ></textarea>
        {/if}
    </div>

    {#if !inline && showDescription}
        <textarea
            bind:this={descInputEl}
            class="n-db-desc-input"
            rows="1"
            use:autoResize={descDraft}
            value={descDraft}
            placeholder="Add a description..."
            oninput={(e) => (descDraft = e.currentTarget.value)}
            onblur={() => onCommitDescription(descDraft)}
            onkeydown={(e) => {
                if (e.key === "Escape") {
                    e.currentTarget.blur();
                }
            }}
        ></textarea>
    {/if}
</div>

<style>
    .n-db-header {
        margin-bottom: 14px;
    }

    .n-db-hover-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        min-height: 24px;
        margin-bottom: 4px;
        opacity: 0;
        transition: opacity 0.12s ease;
    }

    .n-db-header:hover .n-db-hover-actions,
    .n-db-hover-actions:focus-within {
        opacity: 1;
    }

    .n-hover-chip {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 7px;
        border-radius: 4px;
        font-size: 12.5px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-hover-chip:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-db-title-line {
        display: flex;
        align-items: center;
        gap: 10px;
    }

    .n-db-emoji {
        font-size: 34px;
        line-height: 1;
    }

    .n-db-emoji.is-inline {
        font-size: 20px;
    }

    .n-db-lucide {
        color: var(--n-text-secondary);
        display: inline-flex;
    }

    .n-db-lucide :global(svg) {
        width: 28px;
        height: 28px;
    }

    .n-db-title {
        margin: 0;
        font-size: 32px;
        font-weight: 700;
        line-height: 1.2;
        letter-spacing: -0.015em;
        color: var(--n-text);
    }

    .n-db-title.is-inline {
        font-size: 18px;
        font-weight: 600;
    }

    .n-db-title-input {
        flex: 1;
        min-width: 0;
        border: none !important;
        background: transparent !important;
        box-shadow: none !important;
        padding: 0 !important;
        margin: 0 !important;
        resize: none !important;
        overflow: hidden !important;
        font-family: inherit !important;
        font-size: 32px !important;
        font-weight: 700 !important;
        line-height: 1.2 !important;
        letter-spacing: -0.015em;
        color: var(--n-text) !important;
        outline: none !important;
    }

    .n-db-title-input::placeholder {
        color: var(--n-text-faint);
    }

    .n-db-desc-input {
        width: 100%;
        max-width: 720px;
        margin-top: 6px !important;
        padding: 2px 0 !important;
        border: none !important;
        background: transparent !important;
        box-shadow: none !important;
        resize: none !important;
        overflow: hidden !important;
        font-family: inherit !important;
        font-size: 14px !important;
        line-height: 1.45 !important;
        color: var(--n-text-secondary) !important;
        outline: none !important;
    }

    .n-db-desc-input::placeholder {
        color: var(--n-text-faint);
    }

    .n-pop-anchor {
        position: relative;
    }

    .n-ico-xs :global(svg) {
        width: 13px;
        height: 13px;
    }
</style>

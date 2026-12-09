<script lang="ts">
    import { Notice, TFile } from "obsidian";
    import {
        findExistingBySource,
        importArticleToNote,
        importManualNote,
        type ImportMode,
        type ImportPlacement,
    } from "src/ingest/importService";
    import { extractUrlFromFrontmatter } from "src/ingest/toMarkdown";
    import type PustakamPlugin from "src/main";
    import { lucide } from "src/ui/actions/lucideIcon";

    interface Props {
        plugin: PustakamPlugin;
        parentFile: TFile | null;
        defaultPlacement: ImportPlacement;
        initialMode?: ImportMode;
        openTargetInWorkspace: boolean;
        onImported?: (result: {
            file: TFile;
            placement: ImportPlacement;
        }) => void;
        onClose: () => void;
    }

    let {
        plugin,
        parentFile,
        defaultPlacement,
        initialMode = "url",
        openTargetInWorkspace,
        onImported,
        onClose,
    }: Props = $props();

    let modeOverride = $state<ImportMode | null>(null);
    let mode = $derived<ImportMode>(modeOverride ?? initialMode);
    let url = $state("");
    let manualTitle = $state("");
    let manualContent = $state("");
    let placementOverride = $state<ImportPlacement | null>(null);
    let placement = $derived<ImportPlacement>(
        placementOverride ?? (parentFile ? defaultPlacement : "root")
    );
    let openInFocusRead = $state(true);
    let status = $state<string | null>(null);
    let error = $state<string | null>(null);
    let urlInputEl = $state<HTMLInputElement | null>(null);
    let titleInputEl = $state<HTMLInputElement | null>(null);
    let unmounted = false;
    let urlPrefilled = false;

    let busy = $derived(status !== null);
    let trimmedUrl = $derived(url.trim());
    let trimmedContent = $derived(manualContent.trim());
    let canSubmit = $derived(
        mode === "url" ? trimmedUrl !== "" : trimmedContent !== ""
    );
    let existingFile = $derived<TFile | null>(
        mode === "url" && trimmedUrl.length >= 8
            ? findExistingBySource(plugin.app, trimmedUrl, parentFile?.path)
            : null
    );

    $effect(() => {
        return () => {
            unmounted = true;
        };
    });

    $effect(() => {
        if (mode === "url") {
            urlInputEl?.focus();
        } else {
            titleInputEl?.focus();
        }
    });

    $effect(() => {
        if (mode !== "url" || urlPrefilled) return;
        urlPrefilled = true;
        let cancelled = false;
        const currentParent = parentFile;
        if (currentParent) {
            const fm =
                plugin.app.metadataCache.getFileCache(
                    currentParent
                )?.frontmatter;
            const fmUrl = extractUrlFromFrontmatter(fm);
            if (fmUrl) {
                url = fmUrl;
                requestAnimationFrame(() => urlInputEl?.select());
                return;
            }
        }
        if (
            typeof navigator === "undefined" ||
            !navigator.clipboard?.readText
        ) {
            return;
        }
        void navigator.clipboard
            .readText()
            .then((text) => {
                if (cancelled || url.trim() !== "") return;
                const candidate = text.trim();
                if (/^(?:https?:\/\/|arxiv:)/i.test(candidate)) {
                    url = candidate;
                    requestAnimationFrame(() => urlInputEl?.select());
                }
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    });

    function switchMode(next: ImportMode): void {
        if (busy || mode === next) return;
        modeOverride = next;
        error = null;
    }

    async function handleOpenExisting(): Promise<void> {
        if (!existingFile) return;
        const target = existingFile;
        onClose();
        await plugin.openPath(target.path);
        if (openInFocusRead) {
            plugin.focusReaderManager.openFile(
                target,
                plugin.app.workspace.getMostRecentLeaf()
            );
        }
    }

    async function submitForm(): Promise<void> {
        if (busy || !canSubmit) return;
        error = null;
        status = mode === "url" ? "Starting…" : "Saving…";
        const activePlacement: ImportPlacement = parentFile
            ? placement
            : "root";
        try {
            let file: TFile | null = null;
            let importWarning: string | undefined;

            if (mode === "url") {
                const imported = await importArticleToNote(plugin, trimmedUrl, {
                    placement: activePlacement,
                    parentFile,
                    onStatus: (message) => {
                        if (!unmounted) status = message;
                    },
                    isCancelled: () => unmounted,
                });
                if (!imported || unmounted) return;
                file = imported.file;
                importWarning = imported.article.importWarning;
            } else {
                const created = await importManualNote(
                    plugin,
                    { title: manualTitle, content: manualContent },
                    {
                        placement: activePlacement,
                        parentFile,
                        onStatus: (message) => {
                            if (!unmounted) status = message;
                        },
                        isCancelled: () => unmounted,
                    }
                );
                if (!created || unmounted) return;
                file = created.file;
            }

            onImported?.({ file, placement: activePlacement });
            onClose();
            if (openTargetInWorkspace) {
                await plugin.openPath(file.path);
            }
            if (openInFocusRead) {
                plugin.focusReaderManager.openFile(
                    file,
                    plugin.app.workspace.getMostRecentLeaf()
                );
            }
            if (importWarning) {
                new Notice(importWarning);
            }
        } catch (err: unknown) {
            if (unmounted) return;
            error =
                err instanceof Error
                    ? err.message
                    : mode === "url"
                      ? "Could not import that article."
                      : "Could not save that note.";
            status = null;
        }
    }

    function handleSubmit(event: SubmitEvent): void {
        event.preventDefault();
        void submitForm();
    }

    function handleTextareaKeydown(event: KeyboardEvent): void {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            void submitForm();
        }
    }
</script>

<div class="n-import-modal pustakam-scope">
    <div class="n-import-header">
        <div class="n-import-heading">
            <span
                class="n-icon-sm"
                use:lucide={mode === "url" ? "file-down" : "file-pen"}
            ></span>
            <span>{mode === "url" ? "Import article" : "Add manual note"}</span>
        </div>
        <button
            type="button"
            class="n-import-close"
            aria-label="Close"
            disabled={busy}
            onclick={onClose}
        >
            <span class="n-icon-sm" use:lucide={"x"}></span>
        </button>
    </div>

    <form class="n-import-form" onsubmit={handleSubmit}>
        <div class="n-import-segments" role="tablist" aria-label="Source">
            <button
                type="button"
                role="tab"
                aria-selected={mode === "url"}
                class="n-import-seg"
                class:is-active={mode === "url"}
                disabled={busy}
                onclick={() => switchMode("url")}
            >
                <span class="n-icon-xs" use:lucide={"globe"}></span>
                <span class="n-import-seg-text">URL</span>
            </button>
            <button
                type="button"
                role="tab"
                aria-selected={mode === "manual"}
                class="n-import-seg"
                class:is-active={mode === "manual"}
                disabled={busy}
                onclick={() => switchMode("manual")}
            >
                <span class="n-icon-xs" use:lucide={"file-pen"}></span>
                <span class="n-import-seg-text">Manual note</span>
            </button>
        </div>

        {#if mode === "url"}
            <div class="n-import-field">
                <label class="n-import-label" for="pustakam-import-url">
                    Web page or arXiv URL
                </label>
                <input
                    bind:this={urlInputEl}
                    id="pustakam-import-url"
                    class="n-import-input"
                    type="text"
                    inputmode="url"
                    autocomplete="off"
                    spellcheck="false"
                    placeholder="https://example.com/article or https://arxiv.org/abs/..."
                    disabled={busy}
                    bind:value={url}
                />
            </div>

            {#if existingFile && !busy}
                <div class="n-import-existing">
                    <span class="n-import-existing-text">
                        Already imported as <strong
                            >{existingFile.basename}</strong
                        >
                    </span>
                    <button
                        type="button"
                        class="pustakam-btn n-import-open-btn"
                        onclick={() => void handleOpenExisting()}
                    >
                        Open existing
                    </button>
                </div>
            {/if}
        {:else}
            <div class="n-import-field">
                <label class="n-import-label" for="pustakam-import-title">
                    {parentFile && placement === "same-page"
                        ? "Heading (optional)"
                        : "Title (optional)"}
                </label>
                <input
                    bind:this={titleInputEl}
                    id="pustakam-import-title"
                    class="n-import-input"
                    type="text"
                    autocomplete="off"
                    placeholder={parentFile && placement === "same-page"
                        ? "Optional section heading"
                        : "Derived from first line if left blank"}
                    disabled={busy}
                    bind:value={manualTitle}
                />
            </div>

            <div class="n-import-field">
                <label class="n-import-label" for="pustakam-import-content">
                    Markdown or plain text
                </label>
                <textarea
                    id="pustakam-import-content"
                    class="n-import-textarea"
                    rows={8}
                    placeholder="Paste or write Markdown or plain text…"
                    disabled={busy}
                    bind:value={manualContent}
                    onkeydown={handleTextareaKeydown}
                ></textarea>
            </div>
        {/if}

        {#if parentFile}
            <div class="n-import-field">
                <span class="n-import-label">Destination</span>
                <div class="n-import-segments" role="radiogroup">
                    <button
                        type="button"
                        role="radio"
                        aria-checked={placement === "subpage"}
                        class="n-import-seg"
                        class:is-active={placement === "subpage"}
                        disabled={busy}
                        onclick={() => (placementOverride = "subpage")}
                    >
                        <span class="n-icon-xs" use:lucide={"corner-down-right"}
                        ></span>
                        <span class="n-import-seg-text"
                            >New subpage under {parentFile.basename}</span
                        >
                    </button>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={placement === "same-page"}
                        class="n-import-seg"
                        class:is-active={placement === "same-page"}
                        disabled={busy}
                        onclick={() => (placementOverride = "same-page")}
                    >
                        <span class="n-icon-xs" use:lucide={"file-text"}></span>
                        <span class="n-import-seg-text">Same page</span>
                    </button>
                </div>
            </div>
        {/if}

        <label class="n-import-check">
            <input
                type="checkbox"
                disabled={busy}
                bind:checked={openInFocusRead}
            />
            <span>
                {mode === "url"
                    ? "Open in focus read after import"
                    : "Open in focus read after saving"}
            </span>
        </label>

        {#if error}
            <div class="n-import-error" role="alert">{error}</div>
        {/if}

        <div class="n-import-footer">
            <span class="n-import-status">{status ?? ""}</span>
            <div class="n-import-actions">
                <button
                    type="button"
                    class="pustakam-btn"
                    disabled={busy}
                    onclick={onClose}
                >
                    Cancel
                </button>
                <button
                    type="submit"
                    class="pustakam-btn pustakam-btn-primary"
                    disabled={busy || !canSubmit}
                >
                    {#if mode === "url"}
                        {busy ? "Importing…" : "Import"}
                    {:else}
                        {busy ? "Saving…" : "Add note"}
                    {/if}
                </button>
            </div>
        </div>
    </form>
</div>

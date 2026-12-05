<script lang="ts">
    import { Notice, TFile } from "obsidian";
    import {
        findExistingBySource,
        importArticleToNote,
        type ImportPlacement,
    } from "src/ingest/importService";
    import { extractUrlFromFrontmatter } from "src/ingest/toMarkdown";
    import type PustakamPlugin from "src/main";
    import { lucide } from "src/ui/actions/lucideIcon";

    interface Props {
        plugin: PustakamPlugin;
        parentFile: TFile | null;
        defaultPlacement: ImportPlacement;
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
        openTargetInWorkspace,
        onImported,
        onClose,
    }: Props = $props();

    let url = $state("");
    let placementOverride = $state<ImportPlacement | null>(null);
    let placement = $derived<ImportPlacement>(
        placementOverride ?? (parentFile ? defaultPlacement : "root")
    );
    let openInFocusRead = $state(true);
    let status = $state<string | null>(null);
    let error = $state<string | null>(null);
    let inputEl = $state<HTMLInputElement | null>(null);
    let unmounted = false;

    let busy = $derived(status !== null);
    let trimmedUrl = $derived(url.trim());
    let existingFile = $derived<TFile | null>(
        trimmedUrl.length >= 8
            ? findExistingBySource(plugin.app, trimmedUrl, parentFile?.path)
            : null
    );

    $effect(() => {
        return () => {
            unmounted = true;
        };
    });

    $effect(() => {
        inputEl?.focus();
    });

    $effect(() => {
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
                requestAnimationFrame(() => inputEl?.select());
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
                    requestAnimationFrame(() => inputEl?.select());
                }
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    });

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

    async function handleSubmit(event: SubmitEvent): Promise<void> {
        event.preventDefault();
        if (busy || trimmedUrl === "") return;
        error = null;
        status = "Starting…";
        const activePlacement: ImportPlacement = parentFile
            ? placement
            : "root";
        try {
            const imported = await importArticleToNote(plugin, trimmedUrl, {
                placement: activePlacement,
                parentFile,
                onStatus: (message) => {
                    if (!unmounted) status = message;
                },
                isCancelled: () => unmounted,
            });
            if (!imported || unmounted) return;
            const { file, article } = imported;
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
            if (article.importWarning) {
                new Notice(article.importWarning);
            }
        } catch (err: unknown) {
            if (unmounted) return;
            error =
                err instanceof Error
                    ? err.message
                    : "Could not import that article.";
            status = null;
        }
    }
</script>

<div class="n-import-modal pustakam-scope">
    <div class="n-import-header">
        <div class="n-import-heading">
            <span class="n-icon-sm" use:lucide={"file-down"}></span>
            <span>Import article</span>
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

    <form class="n-import-form" onsubmit={(e) => void handleSubmit(e)}>
        <div class="n-import-field">
            <label class="n-import-label" for="pustakam-import-url">
                Web page or arXiv URL
            </label>
            <input
                bind:this={inputEl}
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
                    Already imported as <strong>{existingFile.basename}</strong>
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
            <span>Open in focus read after import</span>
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
                    disabled={busy || trimmedUrl === ""}
                >
                    {busy ? "Importing…" : "Import"}
                </button>
            </div>
        </div>
    </form>
</div>

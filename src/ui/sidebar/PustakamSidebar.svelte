<script lang="ts">
    import { TFile, TFolder } from "obsidian";
    import type PustakamPlugin from "src/main";
    import {
        collectFavoriteNodes,
        findNodeById,
    } from "src/nesting/treeBuilder";
    import {
        parsePageMetaFromFrontmatter,
        splitLeadingEmoji,
    } from "src/page/pageMetadata";
    import type { PageIcon, PageTreeNode } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import TreeNode from "./TreeNode.svelte";

    interface RecentItem {
        path: string;
        title: string;
        icon?: PageIcon;
        isDatabase: boolean;
    }

    interface Props {
        plugin: PustakamPlugin;
    }

    let { plugin }: Props = $props();

    let tree = $state<PageTreeNode[]>([]);
    let recentItems = $state<RecentItem[]>([]);
    let activePath = $state<string | null>(null);
    let expandedSet = $state<Set<string>>(new Set());
    let favoritesOpen = $state(true);
    let recentsOpen = $state(true);
    let pagesOpen = $state(true);
    let supportsPeek = $state(true);
    let isRootDragOver = $state(false);
    let tetherEnabled = $state(false);

    let favoriteNodes = $derived(collectFavoriteNodes(tree));
    let displayedTree = $derived(tree);

    function buildRecentItems(): RecentItem[] {
        const items: RecentItem[] = [];
        const seen = new Set<string>();
        for (const p of plugin.settings.recentPaths) {
            if (items.length >= 5) break;
            if (seen.has(p)) continue;
            seen.add(p);
            const file = plugin.app.vault.getAbstractFileByPath(p);
            if (!(file instanceof TFile)) continue;
            if (file.extension !== "md" && file.extension !== "base") continue;
            const cache = plugin.app.metadataCache.getFileCache(file);
            const fm = cache?.frontmatter;
            const meta =
                file.extension === "md"
                    ? parsePageMetaFromFrontmatter(fm, file.basename)
                    : {};
            const split = splitLeadingEmoji(file.basename);
            const icon =
                meta.icon ??
                (split.emoji
                    ? { kind: "emoji" as const, value: split.emoji }
                    : undefined);
            items.push({
                path: file.path,
                title: split.title,
                icon,
                isDatabase: file.extension === "base",
            });
        }
        return items;
    }

    export function refresh(): void {
        tree = plugin.folderNoteService.buildVaultTree();
        recentItems = buildRecentItems();
        activePath = plugin.app.workspace.getActiveFile()?.path ?? null;
        expandedSet = new Set(plugin.settings.expandedPaths);
        supportsPeek = plugin.supportsPeekDrawers();
        tetherEnabled = plugin.settings.enableTether;
    }

    $effect(() => {
        refresh();
    });

    async function handleSelect(
        node: PageTreeNode,
        newTab = false
    ): Promise<void> {
        if (!node.filePath) return;
        await plugin.openPath(node.filePath, newTab);
    }

    async function handleToggleExpand(nodeId: string): Promise<void> {
        const next = new Set(expandedSet);
        if (next.has(nodeId)) {
            next.delete(nodeId);
        } else {
            next.add(nodeId);
        }
        expandedSet = next;
        plugin.settings.expandedPaths = [...next];
        await plugin.saveSettings(false);
    }

    async function handleAddSubpage(node: PageTreeNode): Promise<void> {
        let target: TFile | TFolder | null = null;
        if (node.filePath) {
            const f = plugin.app.vault.getAbstractFileByPath(node.filePath);
            if (f instanceof TFile) target = f;
        } else if (node.folderPath) {
            const f = plugin.app.vault.getAbstractFileByPath(node.folderPath);
            if (f instanceof TFolder) target = f;
        }
        const { child } = await plugin.folderNoteService.createSubpage(target);
        const next = new Set(expandedSet);
        next.add(node.id);
        expandedSet = next;
        plugin.settings.expandedPaths = [...next];
        await plugin.saveSettings(false);
        refresh();
        await plugin.openPath(child.path);
    }

    async function handleNewRootPage(): Promise<void> {
        const file = await plugin.folderNoteService.createPage("", "Untitled");
        await plugin.openPath(file.path);
        refresh();
    }

    async function handleNewDatabase(): Promise<void> {
        const baseFile = await plugin.folderNoteService.createDatabase(
            "",
            "Untitled Database"
        );
        await plugin.openPath(baseFile.path);
        refresh();
    }

    async function handleRename(
        node: PageTreeNode,
        newTitle: string
    ): Promise<void> {
        const oldPath = node.filePath;
        const newPath = await plugin.folderNoteService.renameNode(
            node,
            newTitle
        );
        if (oldPath && newPath && oldPath !== newPath) {
            await plugin.migrateTrackedPath(oldPath, newPath);
        }
        refresh();
    }

    async function handleToggleFavorite(node: PageTreeNode): Promise<void> {
        if (!node.filePath) return;
        await plugin.toggleFavorite(node.filePath);
        refresh();
    }

    async function handleDuplicate(node: PageTreeNode): Promise<void> {
        const copy = await plugin.folderNoteService.duplicateNode(node);
        refresh();
        if (copy) {
            await plugin.openPath(copy.path);
        }
    }

    async function handleDelete(node: PageTreeNode): Promise<void> {
        await plugin.folderNoteService.deleteNode(node);
        refresh();
    }

    async function handleOpenSidePeek(node: PageTreeNode): Promise<void> {
        if (!node.filePath) return;
        const f = plugin.app.vault.getAbstractFileByPath(node.filePath);
        if (f instanceof TFile) {
            await plugin.sidePeekManager.openFile(
                f,
                supportsPeek ? "side" : "split"
            );
        }
    }

    async function handleMoveNode(
        sourceId: string,
        target: PageTreeNode | null
    ): Promise<void> {
        const source = findNodeById(tree, sourceId);
        if (!source) return;
        await plugin.folderNoteService.moveNode(source, target);
        if (target) {
            const next = new Set(expandedSet);
            next.add(target.id);
            expandedSet = next;
            plugin.settings.expandedPaths = [...next];
            await plugin.saveSettings(false);
        }
        refresh();
    }

    function handleRootDragOver(event: DragEvent): void {
        if (event.dataTransfer?.types.includes("application/x-pustakam-node")) {
            event.preventDefault();
            isRootDragOver = true;
        }
    }

    function handleRootDrop(event: DragEvent): void {
        event.preventDefault();
        isRootDragOver = false;
        const sourceId = event.dataTransfer?.getData(
            "application/x-pustakam-node"
        );
        if (sourceId) {
            void handleMoveNode(sourceId, null);
        }
    }
</script>

<div class="n-sidebar pustakam-scope">
    <div class="n-sidebar-top">
        <button
            type="button"
            class="n-search-pill"
            onclick={() => plugin.openQuickFind()}
        >
            <span class="n-icon-sm n-search-ico" use:lucide={"search"}></span>
            <span class="n-search-placeholder">Search</span>
            <span class="n-nav-kbd">⌘K</span>
        </button>
    </div>

    <div class="n-quick-nav">
        <button type="button" class="n-nav-item" onclick={handleNewRootPage}>
            <span class="n-icon-sm n-nav-ico" use:lucide={"square-pen"}></span>
            <span class="n-nav-label">New page</span>
        </button>
        <button type="button" class="n-nav-item" onclick={handleNewDatabase}>
            <span class="n-icon-sm n-nav-ico" use:lucide={"table-2"}></span>
            <span class="n-nav-label">New database</span>
        </button>
        {#if tetherEnabled}
            <button
                type="button"
                class="n-nav-item"
                onclick={() =>
                    plugin.openImportArticle({
                        parentFile: null,
                        defaultPlacement: "root",
                    })}
            >
                <span class="n-icon-sm n-nav-ico" use:lucide={"file-down"}
                ></span>
                <span class="n-nav-label">Import article</span>
            </button>
        {/if}
    </div>

    <div
        class="n-sidebar-scroll pustakam-scroll"
        class:is-root-drop={isRootDragOver}
        role="region"
        aria-label="Workspace pages"
        ondragover={handleRootDragOver}
        ondragleave={() => (isRootDragOver = false)}
        ondrop={handleRootDrop}
    >
        {#if favoriteNodes.length > 0}
            <div class="n-section">
                <div class="n-section-header">
                    <button
                        type="button"
                        class="n-section-toggle"
                        onclick={() => (favoritesOpen = !favoritesOpen)}
                    >
                        Favorites
                    </button>
                </div>
                {#if favoritesOpen}
                    {#each favoriteNodes as fav (fav.id)}
                        <div
                            class="n-fav-row"
                            class:is-active={fav.filePath === activePath}
                            role="button"
                            tabindex="0"
                            onclick={(e) =>
                                handleSelect(fav, e.metaKey || e.ctrlKey)}
                            onkeydown={(e) => {
                                if (e.key === "Enter") void handleSelect(fav);
                            }}
                        >
                            <span class="n-fav-icon">
                                {#if fav.icon?.kind === "emoji"}
                                    <span class="n-emoji-sm"
                                        >{fav.icon.value}</span
                                    >
                                {:else if fav.icon?.kind === "lucide"}
                                    <span
                                        class="n-icon-sm"
                                        use:lucide={fav.icon.value}
                                    ></span>
                                {:else}
                                    <span
                                        class="n-icon-sm"
                                        use:lucide={fav.kind === "database"
                                            ? "table-2"
                                            : "file-text"}
                                    ></span>
                                {/if}
                            </span>
                            <span class="n-fav-title">{fav.title}</span>
                            <button
                                type="button"
                                class="n-fav-remove"
                                title="Remove from Favorites"
                                onclick={(e) => {
                                    e.stopPropagation();
                                    void handleToggleFavorite(fav);
                                }}
                            >
                                <span class="n-icon-xs" use:lucide={"x"}></span>
                            </button>
                        </div>
                    {/each}
                {/if}
            </div>
        {/if}

        {#if recentItems.length > 0}
            <div class="n-section">
                <div class="n-section-header">
                    <button
                        type="button"
                        class="n-section-toggle"
                        onclick={() => (recentsOpen = !recentsOpen)}
                    >
                        Recents
                    </button>
                </div>
                {#if recentsOpen}
                    {#each recentItems as item (item.path)}
                        <div
                            class="n-fav-row"
                            class:is-active={item.path === activePath}
                            role="button"
                            tabindex="0"
                            onclick={(e) =>
                                void plugin.openPath(
                                    item.path,
                                    e.metaKey || e.ctrlKey
                                )}
                            onkeydown={(e) => {
                                if (e.key === "Enter") {
                                    void plugin.openPath(item.path);
                                }
                            }}
                        >
                            <span class="n-fav-icon">
                                {#if item.icon?.kind === "emoji"}
                                    <span class="n-emoji-sm"
                                        >{item.icon.value}</span
                                    >
                                {:else if item.icon?.kind === "lucide"}
                                    <span
                                        class="n-icon-sm"
                                        use:lucide={item.icon.value}
                                    ></span>
                                {:else}
                                    <span
                                        class="n-icon-sm"
                                        use:lucide={item.isDatabase
                                            ? "table-2"
                                            : "file-text"}
                                    ></span>
                                {/if}
                            </span>
                            <span class="n-fav-title">{item.title}</span>
                        </div>
                    {/each}
                {/if}
            </div>
        {/if}

        <div class="n-section">
            <div class="n-section-header">
                <button
                    type="button"
                    class="n-section-toggle"
                    onclick={() => (pagesOpen = !pagesOpen)}
                >
                    Private
                </button>
                <div class="n-section-actions">
                    <button
                        type="button"
                        class="n-section-btn"
                        title="Add a page"
                        onclick={handleNewRootPage}
                    >
                        <span class="n-icon-xs" use:lucide={"plus"}></span>
                    </button>
                </div>
            </div>

            {#if pagesOpen}
                <div role="tree">
                    {#each displayedTree as node (node.id)}
                        <TreeNode
                            {node}
                            depth={0}
                            {activePath}
                            {expandedSet}
                            {supportsPeek}
                            onSelect={handleSelect}
                            onToggleExpand={handleToggleExpand}
                            onAddSubpage={handleAddSubpage}
                            onRename={handleRename}
                            onToggleFavorite={handleToggleFavorite}
                            onDuplicate={handleDuplicate}
                            onDelete={handleDelete}
                            onOpenSidePeek={handleOpenSidePeek}
                            onMoveNode={(srcId: string, target: PageTreeNode) =>
                                handleMoveNode(srcId, target)}
                        />
                    {/each}
                </div>
            {/if}
        </div>
    </div>
</div>

<style>
    .n-sidebar {
        display: flex;
        flex-direction: column;
        height: 100%;
        width: 100%;
        background-color: var(--n-bg-sidebar);
        color: var(--n-text);
        font-family: var(--pustakam-font-sans);
        user-select: none;
    }

    .n-sidebar-top {
        padding: 4px 10px 8px;
    }

    .n-search-pill {
        width: 100%;
        height: 32px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--n-border);
        background-color: var(--n-bg-elevated);
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--n-text-muted);
        font-size: 13.5px;
        cursor: pointer;
        transition:
            border-color 0.1s ease,
            background-color 0.1s ease;
    }

    .n-search-pill:hover {
        border-color: var(--n-border-strong);
        color: var(--n-text-secondary);
    }

    .n-search-ico {
        color: var(--n-text-muted);
        display: inline-flex;
    }

    .n-search-placeholder {
        flex: 1;
        text-align: left;
    }

    .n-quick-nav {
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding: 0 6px 6px;
    }

    .n-nav-item {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 9px;
        height: 30px;
        padding: 0 10px;
        border-radius: 6px;
        color: var(--n-text-nav);
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        text-align: left;
    }

    .n-nav-item:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-nav-ico {
        color: var(--n-text-secondary);
        display: inline-flex;
    }

    .n-nav-label {
        flex: 1;
    }

    .n-nav-kbd {
        font-size: 11px;
        color: var(--n-text-muted);
        padding: 1px 5px;
        border-radius: 4px;
        background-color: var(--n-bg-hover);
        font-family: var(--pustakam-font-sans);
    }

    .n-sidebar-scroll {
        flex: 1;
        overflow-y: auto;
        padding-bottom: 24px;
    }

    .n-sidebar-scroll.is-root-drop {
        background-color: var(--n-accent-soft);
    }

    .n-section {
        margin-top: 8px;
    }

    .n-section-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 2px 12px 4px;
    }

    .n-section-toggle {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        padding: 2px 4px;
        border-radius: 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-section-toggle:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-section-actions {
        display: flex;
        align-items: center;
    }

    .n-section-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 20px;
        height: 20px;
        padding: 0;
        border-radius: 4px;
        color: var(--n-text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    }

    .n-section-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-fav-row {
        display: flex;
        align-items: center;
        gap: 7px;
        height: 29px;
        padding: 0 8px 0 14px;
        margin: 1px 6px;
        border-radius: 5px;
        font-size: 14px;
        font-weight: 500;
        color: var(--n-text-secondary);
        cursor: pointer;
    }

    .n-fav-row:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-fav-row.is-active {
        background-color: var(--n-bg-active);
        color: var(--n-text);
    }

    .n-fav-icon {
        width: 18px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }

    .n-fav-title {
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .n-fav-remove {
        display: none;
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 18px;
        height: 18px;
        padding: 0;
        border-radius: 4px;
        color: var(--n-text-muted);
        cursor: pointer;
        align-items: center;
        justify-content: center;
    }

    .n-fav-row:hover .n-fav-remove {
        display: inline-flex;
    }

    .n-fav-remove:hover {
        background-color: var(--n-bg-active);
        color: var(--n-text);
    }

    .n-emoji-sm {
        font-size: 15px;
        line-height: 1;
    }

    .n-icon-sm :global(svg) {
        width: 15px;
        height: 15px;
        stroke-width: 1.8;
    }

    .n-icon-xs :global(svg) {
        width: 13px;
        height: 13px;
        stroke-width: 1.9;
    }
</style>

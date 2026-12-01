<script lang="ts">
    import { Menu } from "obsidian";
    import type { PageTreeNode } from "src/types";
    import { lucide } from "src/ui/actions/lucideIcon";
    import SelfTreeNode from "./TreeNode.svelte";

    interface Props {
        node: PageTreeNode;
        depth: number;
        activePath: string | null;
        expandedSet: Set<string>;
        supportsPeek?: boolean;
        onSelect: (node: PageTreeNode, newTab?: boolean) => void;
        onToggleExpand: (nodeId: string) => void;
        onAddSubpage: (node: PageTreeNode) => void;
        onRename: (node: PageTreeNode, newTitle: string) => void;
        onToggleFavorite: (node: PageTreeNode) => void;
        onDuplicate: (node: PageTreeNode) => void;
        onDelete: (node: PageTreeNode) => void;
        onOpenSidePeek: (node: PageTreeNode) => void;
        onMoveNode: (sourceId: string, target: PageTreeNode) => void;
    }

    let {
        node,
        depth,
        activePath,
        expandedSet,
        supportsPeek = true,
        onSelect,
        onToggleExpand,
        onAddSubpage,
        onRename,
        onToggleFavorite,
        onDuplicate,
        onDelete,
        onOpenSidePeek,
        onMoveNode,
    }: Props = $props();

    let isRenaming = $state(false);
    let renameDraft = $state("");
    let isDragOver = $state(false);
    let renameInputEl = $state<HTMLInputElement | null>(null);

    let isExpanded = $derived(expandedSet.has(node.id));
    let isActive = $derived(
        node.filePath !== null && node.filePath === activePath
    );
    let hasChildren = $derived(node.children.length > 0);
    let defaultIcon = $derived(
        node.kind === "database"
            ? "table-2"
            : node.kind === "folder"
              ? "folder"
              : "file-text"
    );

    function startRename(): void {
        renameDraft = node.rawName;
        isRenaming = true;
        queueMicrotask(() => {
            renameInputEl?.focus();
            renameInputEl?.select();
        });
    }

    function commitRename(): void {
        if (!isRenaming) return;
        isRenaming = false;
        const trimmed = renameDraft.trim();
        if (trimmed && trimmed !== node.rawName) {
            onRename(node, trimmed);
        }
    }

    function openContextMenu(event: MouseEvent): void {
        event.preventDefault();
        event.stopPropagation();
        const menu = new Menu();

        if (node.filePath) {
            menu.addItem((item) =>
                item
                    .setTitle(
                        node.isFavorite
                            ? "Remove from Favorites"
                            : "Add to Favorites"
                    )
                    .setIcon("star")
                    .onClick(() => onToggleFavorite(node))
            );
            if (node.kind === "page") {
                menu.addItem((item) =>
                    item
                        .setTitle(
                            supportsPeek
                                ? "Open in side peek"
                                : "Open in split tab"
                        )
                        .setIcon(
                            supportsPeek ? "panel-right-open" : "columns-2"
                        )
                        .onClick(() => onOpenSidePeek(node))
                );
            }
        }

        menu.addItem((item) =>
            item
                .setTitle("Add subpage")
                .setIcon("plus")
                .onClick(() => onAddSubpage(node))
        );
        menu.addItem((item) =>
            item
                .setTitle("Rename")
                .setIcon("pencil")
                .onClick(() => startRename())
        );

        if (node.filePath) {
            menu.addItem((item) =>
                item
                    .setTitle("Duplicate")
                    .setIcon("copy")
                    .onClick(() => onDuplicate(node))
            );
        }

        menu.addSeparator();
        menu.addItem((item) =>
            item
                .setTitle("Move to Trash")
                .setIcon("trash-2")
                .onClick(() => onDelete(node))
        );

        menu.showAtMouseEvent(event);
    }

    function handleDragStart(event: DragEvent): void {
        event.stopPropagation();
        event.dataTransfer?.setData("application/x-pustakam-node", node.id);
        event.dataTransfer?.setData("text/plain", node.filePath ?? node.id);
    }

    function handleDragOver(event: DragEvent): void {
        if (event.dataTransfer?.types.includes("application/x-pustakam-node")) {
            event.preventDefault();
            event.stopPropagation();
            isDragOver = true;
        }
    }

    function handleDragLeave(): void {
        isDragOver = false;
    }

    function handleDrop(event: DragEvent): void {
        event.preventDefault();
        event.stopPropagation();
        isDragOver = false;
        const sourceId = event.dataTransfer?.getData(
            "application/x-pustakam-node"
        );
        if (sourceId && sourceId !== node.id) {
            onMoveNode(sourceId, node);
        }
    }
</script>

<div class="n-tree-branch">
    <div
        class="n-tree-row"
        class:is-active={isActive}
        class:is-drag-over={isDragOver}
        style:padding-left={`${8 + depth * 14}px`}
        role="treeitem"
        aria-selected={isActive}
        aria-expanded={hasChildren ? isExpanded : undefined}
        tabindex="0"
        draggable="true"
        onclick={(e) => {
            if (isRenaming) return;
            if (node.filePath) {
                onSelect(node, e.metaKey || e.ctrlKey);
            } else {
                onToggleExpand(node.id);
            }
        }}
        ondblclick={(e) => {
            e.stopPropagation();
            startRename();
        }}
        oncontextmenu={openContextMenu}
        onkeydown={(e) => {
            if (e.key === "Enter" && !isRenaming) {
                if (node.filePath) onSelect(node);
                else onToggleExpand(node.id);
            }
        }}
        ondragstart={handleDragStart}
        ondragover={handleDragOver}
        ondragleave={handleDragLeave}
        ondrop={handleDrop}
    >
        <button
            type="button"
            class="n-tree-chevron"
            class:is-empty={!hasChildren && node.kind !== "folder"}
            class:is-expanded={isExpanded}
            aria-label={isExpanded ? "Collapse" : "Expand"}
            onclick={(e) => {
                e.stopPropagation();
                onToggleExpand(node.id);
            }}
        >
            <span class="n-icon-xs" use:lucide={"chevron-right"}></span>
        </button>

        <span class="n-tree-icon">
            {#if node.icon?.kind === "emoji"}
                <span class="n-emoji-sm">{node.icon.value}</span>
            {:else if node.icon?.kind === "lucide"}
                <span class="n-icon-sm" use:lucide={node.icon.value}></span>
            {:else}
                <span class="n-icon-sm" use:lucide={defaultIcon}></span>
            {/if}
        </span>

        {#if isRenaming}
            <input
                bind:this={renameInputEl}
                class="n-tree-rename-input"
                type="text"
                bind:value={renameDraft}
                onclick={(e) => e.stopPropagation()}
                onblur={commitRename}
                onkeydown={(e) => {
                    if (e.key === "Enter") {
                        e.preventDefault();
                        commitRename();
                    } else if (e.key === "Escape") {
                        e.preventDefault();
                        isRenaming = false;
                    }
                }}
            />
        {:else}
            <span class="n-tree-label">{node.title}</span>
        {/if}

        <div class="n-tree-actions">
            <button
                type="button"
                class="n-tree-action-btn"
                title="More actions"
                onclick={openContextMenu}
            >
                <span class="n-icon-xs" use:lucide={"more-horizontal"}></span>
            </button>
            <button
                type="button"
                class="n-tree-action-btn"
                title="Add a page inside"
                onclick={(e) => {
                    e.stopPropagation();
                    onAddSubpage(node);
                }}
            >
                <span class="n-icon-xs" use:lucide={"plus"}></span>
            </button>
        </div>
    </div>

    {#if isExpanded}
        {#if hasChildren}
            <div class="n-tree-children" role="group">
                {#each node.children as child (child.id)}
                    <SelfTreeNode
                        node={child}
                        depth={depth + 1}
                        {activePath}
                        {expandedSet}
                        {supportsPeek}
                        {onSelect}
                        {onToggleExpand}
                        {onAddSubpage}
                        {onRename}
                        {onToggleFavorite}
                        {onDuplicate}
                        {onDelete}
                        {onOpenSidePeek}
                        {onMoveNode}
                    />
                {/each}
            </div>
        {:else}
            <div
                class="n-tree-empty-hint"
                style:padding-left={`${34 + depth * 14}px`}
            >
                No pages inside
            </div>
        {/if}
    {/if}
</div>

<style>
    .n-tree-row {
        display: flex;
        align-items: center;
        gap: 5px;
        min-height: 30px;
        padding-right: 6px;
        margin: 1px 6px;
        border-radius: 6px;
        color: var(--n-text-nav);
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        user-select: none;
        position: relative;
        transition: background-color 0.08s ease;
    }

    .n-tree-row:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
    }

    .n-tree-row.is-active {
        background-color: var(--n-bg-hover);
        color: var(--n-text);
        font-weight: 600;
    }

    .n-tree-row.is-drag-over {
        outline: 2px solid var(--n-accent);
        background-color: var(--n-accent-soft);
    }

    .n-tree-chevron {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 20px;
        height: 20px;
        padding: 0;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        flex-shrink: 0;
        cursor: pointer;
        transition:
            transform 0.12s ease,
            background-color 0.08s ease;
    }

    .n-tree-chevron:hover {
        background-color: var(--n-bg-active);
        color: var(--n-text);
    }

    .n-tree-chevron.is-empty {
        opacity: 0;
    }

    .n-tree-row:hover .n-tree-chevron.is-empty {
        opacity: 0.45;
    }

    .n-tree-chevron.is-expanded {
        transform: rotate(90deg);
    }

    .n-tree-icon {
        width: 22px;
        height: 22px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        color: var(--n-text-secondary);
        overflow: visible;
        opacity: 1;
    }

    .n-emoji-sm {
        font-size: 16px;
        line-height: 1.1;
        font-family: "Apple Color Emoji", "Segoe UI Emoji", sans-serif;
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

    .n-tree-label {
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.35;
    }

    .n-tree-rename-input {
        flex: 1;
        min-width: 0;
        height: 22px;
        padding: 0 5px;
        font-size: 13.5px;
        border-radius: 3px;
        border: 1px solid var(--n-accent);
        background: var(--n-bg);
        color: var(--n-text);
        outline: none;
    }

    .n-tree-actions {
        display: none;
        align-items: center;
        gap: 1px;
        flex-shrink: 0;
    }

    .n-tree-row:hover .n-tree-actions {
        display: inline-flex;
    }

    .n-tree-action-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 20px;
        height: 20px;
        padding: 0;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-tree-action-btn:hover {
        background-color: var(--n-bg-active);
        color: var(--n-text);
    }

    .n-tree-empty-hint {
        font-size: 12.5px;
        color: var(--n-text-muted);
        padding-top: 3px;
        padding-bottom: 4px;
        user-select: none;
    }
</style>

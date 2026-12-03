import type { WorkspaceLeaf } from "obsidian";
import { SIDEBAR_VIEW_CONFIG } from "src/constants";

export interface SidebarLeafCandidate {
    leaf: WorkspaceLeaf;
    isInLeftSplit: boolean;
    isDeferred: boolean;
    isLiveInstance: boolean;
}

export function isSidebarLeaf(leaf: WorkspaceLeaf): boolean {
    if (leaf.view?.getViewType() === SIDEBAR_VIEW_CONFIG.type) {
        return true;
    }
    try {
        return leaf.getViewState().type === SIDEBAR_VIEW_CONFIG.type;
    } catch {
        return false;
    }
}

export function partitionSidebarLeaves(
    candidates: readonly SidebarLeafCandidate[]
): {
    keep: WorkspaceLeaf | null;
    duplicates: WorkspaceLeaf[];
} {
    if (candidates.length === 0) {
        return { keep: null, duplicates: [] };
    }

    let bestIndex = 0;
    let bestScore = -1;
    for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!c) continue;
        const score =
            (c.isInLeftSplit ? 4 : 0) +
            (c.isLiveInstance ? 2 : 0) +
            (!c.isDeferred ? 1 : 0);
        if (score > bestScore) {
            bestScore = score;
            bestIndex = i;
        }
    }

    const keep = candidates[bestIndex]?.leaf ?? null;
    const duplicates: WorkspaceLeaf[] = [];
    for (let i = 0; i < candidates.length; i++) {
        if (i === bestIndex) continue;
        const candidate = candidates[i];
        if (candidate && candidate.leaf !== keep) {
            duplicates.push(candidate.leaf);
        }
    }
    return { keep, duplicates };
}

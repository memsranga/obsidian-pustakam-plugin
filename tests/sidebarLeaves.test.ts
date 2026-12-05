import { describe, expect, it } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { SIDEBAR_VIEW_CONFIG } from "src/constants";
import {
    isSidebarLeaf,
    partitionSidebarLeaves,
    type SidebarLeafCandidate,
} from "src/ui/sidebar/sidebarLeaves";

function makeLeaf(
    id: string,
    viewType: string,
    stateType: string = viewType
): WorkspaceLeaf {
    return {
        id,
        view: { getViewType: () => viewType },
        getViewState: () => ({ type: stateType }),
    } as unknown as WorkspaceLeaf;
}

describe("sidebarLeaves", () => {
    it("detects live, deferred, and restoring sidebar leaves", () => {
        expect(isSidebarLeaf(makeLeaf("1", SIDEBAR_VIEW_CONFIG.type))).toBe(
            true
        );
        expect(
            isSidebarLeaf(makeLeaf("2", "deferred", SIDEBAR_VIEW_CONFIG.type))
        ).toBe(true);
        expect(
            isSidebarLeaf(makeLeaf("3", "empty", SIDEBAR_VIEW_CONFIG.type))
        ).toBe(true);
        expect(isSidebarLeaf(makeLeaf("4", "markdown", "markdown"))).toBe(
            false
        );
    });

    it("keeps a single primary leaf in leftSplit and marks duplicates for detachment", () => {
        const deferredLeft = makeLeaf(
            "left-deferred",
            "deferred",
            SIDEBAR_VIEW_CONFIG.type
        );
        const liveLeft = makeLeaf("left-live", SIDEBAR_VIEW_CONFIG.type);
        const strayRight = makeLeaf("right-live", SIDEBAR_VIEW_CONFIG.type);

        const candidates: SidebarLeafCandidate[] = [
            {
                leaf: deferredLeft,
                isInLeftSplit: true,
                isDeferred: true,
                isLiveInstance: false,
            },
            {
                leaf: liveLeft,
                isInLeftSplit: true,
                isDeferred: false,
                isLiveInstance: true,
            },
            {
                leaf: strayRight,
                isInLeftSplit: false,
                isDeferred: false,
                isLiveInstance: true,
            },
        ];

        const { keep, duplicates } = partitionSidebarLeaves(candidates);
        expect(keep).toBe(liveLeft);
        expect(duplicates).toEqual([deferredLeft, strayRight]);
    });

    it("preserves the first leaf when multiple identical leaves exist", () => {
        const first = makeLeaf("first", SIDEBAR_VIEW_CONFIG.type);
        const second = makeLeaf("second", SIDEBAR_VIEW_CONFIG.type);
        const { keep, duplicates } = partitionSidebarLeaves([
            {
                leaf: first,
                isInLeftSplit: true,
                isDeferred: false,
                isLiveInstance: true,
            },
            {
                leaf: second,
                isInLeftSplit: true,
                isDeferred: false,
                isLiveInstance: true,
            },
        ]);
        expect(keep).toBe(first);
        expect(duplicates).toEqual([second]);
    });
});

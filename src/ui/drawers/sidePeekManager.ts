import type { TFile, WorkspaceLeaf } from "obsidian";
import type PustakamPlugin from "src/main";
import type { PeekMode } from "src/types";
import { getLeafContainerEl } from "src/utils/obsidianInternals";
import { mount, unmount } from "svelte";
import SidePeekDrawer from "./SidePeekDrawer.svelte";

interface LeafPeekEntry {
    leaf: WorkspaceLeaf;
    containerEl: HTMLElement;
    hostEl: HTMLElement;
    instance: {
        refreshSettings?: () => void;
        refreshFile?: (nextFile?: TFile) => void;
    };
    file: TFile;
    mode: PeekMode;
}

export class SidePeekManager {
    private entries = new Map<WorkspaceLeaf, LeafPeekEntry>();

    constructor(private plugin: PustakamPlugin) {}

    resolveTargetLeaf(
        preferredLeaf?: WorkspaceLeaf | null,
        anchorEl?: HTMLElement | null
    ): WorkspaceLeaf | null {
        const workspace = this.plugin.app.workspace;

        if (preferredLeaf && preferredLeaf.getRoot() === workspace.rootSplit) {
            return preferredLeaf;
        }

        if (anchorEl) {
            let matched: WorkspaceLeaf | null = null;
            workspace.iterateAllLeaves((leaf) => {
                if (matched) return;
                const container = getLeafContainerEl(leaf);
                if (container && container.contains(anchorEl)) {
                    matched = leaf;
                }
            });
            if (matched) return matched;
        }

        const recent = workspace.getMostRecentLeaf(workspace.rootSplit);
        if (recent) return recent;

        return workspace.getLeaf(false);
    }

    async openFile(
        file: TFile,
        mode?: PeekMode,
        targetLeaf?: WorkspaceLeaf | null,
        anchorEl?: HTMLElement | null
    ): Promise<void> {
        const leaf = this.resolveTargetLeaf(targetLeaf, anchorEl);
        const chosenMode = mode ?? this.plugin.settings.defaultPeekMode;
        if (chosenMode === "full") {
            if (leaf) {
                this.closeForLeaf(leaf);
                await leaf.openFile(file, { active: true });
            } else {
                await this.plugin.openPath(file.path);
            }
            return;
        }

        if (!leaf) return;
        this.renderForLeaf(leaf, file, chosenMode);
    }

    private renderForLeaf(
        leaf: WorkspaceLeaf,
        file: TFile,
        mode: PeekMode
    ): void {
        this.closeForLeaf(leaf);

        const containerEl = getLeafContainerEl(leaf);
        if (!containerEl) return;

        containerEl.addClass("pustakam-leaf-has-peek");
        const hostEl = containerEl.createDiv({ cls: "pustakam-peek-host" });

        const containerWidth = containerEl.clientWidth || window.innerWidth;
        const clampedWidth = Math.min(
            Math.max(420, this.plugin.settings.sidePeekWidthPx),
            Math.max(420, Math.floor(containerWidth * 0.72))
        );

        const instance = mount(SidePeekDrawer, {
            target: hostEl,
            props: {
                plugin: this.plugin,
                file,
                leaf,
                mode,
                widthPx: clampedWidth,
                isVisible: () => hostEl.getClientRects().length > 0,
                onChangeMode: (nextMode: PeekMode) => {
                    this.renderForLeaf(leaf, file, nextMode);
                },
                onResize: (widthPx: number) => {
                    this.plugin.settings.sidePeekWidthPx = widthPx;
                    const panel = hostEl.querySelector<HTMLElement>(
                        ".n-peek-panel.is-side"
                    );
                    if (panel) {
                        panel.style.width = `${widthPx}px`;
                    }
                },
                onResizeCommit: (widthPx: number) => {
                    this.plugin.settings.sidePeekWidthPx = widthPx;
                    void this.plugin.saveSettings(false);
                },
                onOpenFullPage: (newTab = false) => {
                    const targetPath = file.path;
                    if (newTab) {
                        void this.plugin.openPath(targetPath, true);
                        return;
                    }
                    this.closeForLeaf(leaf);
                    void leaf.openFile(file, { active: true });
                },
                onClose: () => {
                    this.closeForLeaf(leaf);
                },
            },
        }) as unknown as {
            refreshSettings?: () => void;
            refreshFile?: (nextFile?: TFile) => void;
        };

        this.entries.set(leaf, {
            leaf,
            containerEl,
            hostEl,
            instance,
            file,
            mode,
        });
    }

    closeForLeaf(leaf: WorkspaceLeaf): void {
        const entry = this.entries.get(leaf);
        if (!entry) return;
        this.entries.delete(leaf);
        void unmount(entry.instance);
        entry.hostEl.remove();
        entry.containerEl.removeClass("pustakam-leaf-has-peek");
    }

    pruneClosedLeaves(): void {
        if (this.entries.size === 0) return;
        const live = new Set<WorkspaceLeaf>();
        this.plugin.app.workspace.iterateAllLeaves((leaf) => {
            live.add(leaf);
        });
        for (const [leaf, entry] of [...this.entries.entries()]) {
            if (!live.has(leaf) || !entry.hostEl.isConnected) {
                this.closeForLeaf(leaf);
            }
        }
    }

    refreshForFile(file: TFile, oldPath?: string): void {
        for (const entry of this.entries.values()) {
            if (
                entry.file === file ||
                entry.file.path === file.path ||
                (oldPath && entry.file.path === oldPath)
            ) {
                entry.file = file;
                entry.instance.refreshFile?.(file);
            }
        }
    }

    syncSettings(): void {
        for (const entry of this.entries.values()) {
            entry.instance.refreshSettings?.();
            if (entry.mode !== "side") continue;
            const panel = entry.hostEl.querySelector<HTMLElement>(
                ".n-peek-panel.is-side"
            );
            if (!panel) continue;
            const containerWidth =
                entry.containerEl.clientWidth || window.innerWidth;
            const clampedWidth = Math.min(
                Math.max(420, this.plugin.settings.sidePeekWidthPx),
                Math.max(420, Math.floor(containerWidth * 0.72))
            );
            panel.style.width = `${clampedWidth}px`;
        }
    }

    getActiveFile(target?: Node | null): TFile | null {
        if (target) {
            for (const entry of this.entries.values()) {
                if (
                    entry.hostEl.isConnected &&
                    entry.hostEl.getClientRects().length > 0 &&
                    entry.hostEl.contains(target)
                ) {
                    return entry.file;
                }
            }
            const doc = target.ownerDocument ?? activeDocument;
            const isNeutralTarget =
                target === doc ||
                target === doc.body ||
                target === doc.documentElement;
            if (!isNeutralTarget) {
                return null;
            }
        }
        const activeLeaf = this.plugin.app.workspace.getMostRecentLeaf();
        if (activeLeaf) {
            const entry = this.entries.get(activeLeaf);
            if (
                entry &&
                entry.hostEl.isConnected &&
                entry.hostEl.getClientRects().length > 0
            ) {
                return entry.file;
            }
        }
        return null;
    }

    close(): void {
        for (const leaf of [...this.entries.keys()]) {
            this.closeForLeaf(leaf);
        }
    }
}

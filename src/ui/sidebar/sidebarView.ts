import { ItemView, type WorkspaceLeaf } from "obsidian";
import { SIDEBAR_VIEW_CONFIG } from "src/constants";
import type PustakamPlugin from "src/main";
import { mount, unmount } from "svelte";
import PustakamSidebar from "./PustakamSidebar.svelte";

interface SidebarComponentExports {
    refresh: () => void;
}

export class PustakamSidebarView extends ItemView {
    private component: SidebarComponentExports | null = null;

    constructor(
        leaf: WorkspaceLeaf,
        private plugin: PustakamPlugin
    ) {
        super(leaf);
    }

    getViewType(): string {
        return SIDEBAR_VIEW_CONFIG.type;
    }

    getDisplayText(): string {
        return SIDEBAR_VIEW_CONFIG.name;
    }

    getIcon(): string {
        return SIDEBAR_VIEW_CONFIG.icon;
    }

    refresh(): void {
        this.component?.refresh();
    }

    async onOpen(): Promise<void> {
        this.contentEl.empty();
        this.component = mount(PustakamSidebar, {
            target: this.contentEl,
            props: { plugin: this.plugin },
        }) as unknown as SidebarComponentExports;
        queueMicrotask(() => {
            if (this.component) {
                this.plugin.deduplicateSidebarLeaves();
            }
        });
        await super.onOpen();
    }

    async onClose(): Promise<void> {
        if (this.component) {
            await unmount(this.component);
            this.component = null;
        }
        await super.onClose();
    }
}

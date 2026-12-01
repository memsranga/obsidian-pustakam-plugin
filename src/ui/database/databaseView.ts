import { FileView, TFile, type WorkspaceLeaf } from "obsidian";
import { DATABASE_VIEW_CONFIG } from "src/constants";
import type PustakamPlugin from "src/main";
import { mount, unmount } from "svelte";
import PustakamDatabase from "./PustakamDatabase.svelte";

interface DatabaseComponentExports {
    reload: () => Promise<void>;
}

export class PustakamDatabaseView extends FileView {
    private component: DatabaseComponentExports | null = null;
    private refreshTimer: number | null = null;

    constructor(
        leaf: WorkspaceLeaf,
        private plugin: PustakamPlugin
    ) {
        super(leaf);
        this.navigation = true;
    }

    getViewType(): string {
        return DATABASE_VIEW_CONFIG.type;
    }

    getDisplayText(): string {
        return this.file?.basename ?? DATABASE_VIEW_CONFIG.name;
    }

    getIcon(): string {
        return DATABASE_VIEW_CONFIG.icon;
    }

    canAcceptExtension(extension: string): boolean {
        return extension === "base";
    }

    async onLoadFile(file: TFile): Promise<void> {
        await super.onLoadFile(file);
        this.containerEl.toggleClass(
            "pustakam-leaf-has-topbar",
            this.plugin.settings.showBreadcrumbs
        );
        await this.mountDatabase(file);
    }

    async onUnloadFile(file: TFile): Promise<void> {
        this.plugin.sidePeekManager.closeForLeaf(this.leaf);
        await this.unmountDatabase();
        await super.onUnloadFile(file);
    }

    syncSettings(): void {
        this.containerEl.toggleClass(
            "pustakam-leaf-has-topbar",
            this.plugin.settings.showBreadcrumbs
        );
        this.scheduleReload();
    }

    scheduleReload(): void {
        if (this.refreshTimer !== null) {
            window.clearTimeout(this.refreshTimer);
        }
        this.refreshTimer = window.setTimeout(() => {
            void this.component?.reload();
        }, 180);
    }

    private async mountDatabase(file: TFile): Promise<void> {
        await this.unmountDatabase();
        this.contentEl.empty();
        this.component = mount(PustakamDatabase, {
            target: this.contentEl,
            props: {
                plugin: this.plugin,
                baseFile: file,
                leaf: this.leaf,
                inline: false,
            },
        }) as unknown as DatabaseComponentExports;
    }

    private async unmountDatabase(): Promise<void> {
        if (this.refreshTimer !== null) {
            window.clearTimeout(this.refreshTimer);
            this.refreshTimer = null;
        }
        if (this.component) {
            await unmount(this.component);
            this.component = null;
        }
    }

    async onClose(): Promise<void> {
        await this.unmountDatabase();
        this.containerEl.removeClass("pustakam-leaf-has-topbar");
        await super.onClose();
    }
}

import { Modal, type TFile } from "obsidian";
import type { ImportMode, ImportPlacement } from "src/ingest/importService";
import type PustakamPlugin from "src/main";
import { mount, unmount } from "svelte";
import ImportArticleContent from "./ImportArticleContent.svelte";

export interface ImportArticleModalOptions {
    parentFile: TFile | null;
    defaultPlacement: ImportPlacement;
    initialMode?: ImportMode;
    openTargetInWorkspace: boolean;
    onImported?: (result: { file: TFile; placement: ImportPlacement }) => void;
}

export class ImportArticleModal extends Modal {
    private instance: Record<string, unknown> | null = null;

    constructor(
        private plugin: PustakamPlugin,
        private options: ImportArticleModalOptions
    ) {
        super(plugin.app);
    }

    onOpen(): void {
        this.modalEl.addClass("pustakam-import-modal");
        this.contentEl.empty();
        this.instance = mount(ImportArticleContent, {
            target: this.contentEl,
            props: {
                plugin: this.plugin,
                parentFile: this.options.parentFile,
                defaultPlacement: this.options.defaultPlacement,
                ...(this.options.initialMode && {
                    initialMode: this.options.initialMode,
                }),
                openTargetInWorkspace: this.options.openTargetInWorkspace,
                ...(this.options.onImported && {
                    onImported: this.options.onImported,
                }),
                onClose: () => this.close(),
            },
        }) as Record<string, unknown>;
    }

    onClose(): void {
        if (this.instance) {
            void unmount(this.instance);
            this.instance = null;
        }
        this.contentEl.empty();
    }
}

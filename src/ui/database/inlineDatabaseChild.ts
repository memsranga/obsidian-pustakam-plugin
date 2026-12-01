import { MarkdownRenderChild, TFile } from "obsidian";
import type PustakamPlugin from "src/main";
import { mount, unmount } from "svelte";
import PustakamDatabase from "./PustakamDatabase.svelte";

export class InlineDatabaseChild extends MarkdownRenderChild {
    private instance: Record<string, unknown> | null = null;

    constructor(
        containerEl: HTMLElement,
        private plugin: PustakamPlugin,
        private baseFile: TFile
    ) {
        super(containerEl);
    }

    onload(): void {
        this.containerEl.empty();
        this.containerEl.addClass("pustakam-inline-db");
        this.instance = mount(PustakamDatabase, {
            target: this.containerEl,
            props: {
                plugin: this.plugin,
                baseFile: this.baseFile,
                anchorEl: this.containerEl,
                inline: true,
            },
        }) as Record<string, unknown>;
    }

    onunload(): void {
        if (this.instance) {
            void unmount(this.instance);
            this.instance = null;
        }
    }
}

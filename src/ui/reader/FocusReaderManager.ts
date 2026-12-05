import type { TFile, WorkspaceLeaf } from "obsidian";
import type PustakamPlugin from "src/main";
import { mount, unmount } from "svelte";
import FocusReaderModal from "./FocusReaderModal.svelte";

interface MountedFocusReader {
    hostEl: HTMLElement;
    instance: Record<string, unknown>;
    opener: Element | null;
}

export class FocusReaderManager {
    private current: MountedFocusReader | null = null;

    constructor(private plugin: PustakamPlugin) {}

    openFile(file: TFile, leaf?: WorkspaceLeaf | null): void {
        if (!this.plugin.settings.enableTether) return;
        this.close();

        const targetDoc =
            leaf?.view?.containerEl?.ownerDocument ?? activeDocument;
        const body = targetDoc.body;
        if (!body) return;

        const opener = targetDoc.activeElement;
        const hostEl = body.createDiv({ cls: "pustakam-focus-reader-host" });

        const instance = mount(FocusReaderModal, {
            target: hostEl,
            props: {
                plugin: this.plugin,
                file,
                onClose: () => this.close(),
            },
        }) as Record<string, unknown>;

        this.current = { hostEl, instance, opener };
    }

    closeForDocument(doc: Document): void {
        if (this.current?.hostEl.ownerDocument === doc) {
            this.close();
        }
    }

    close(): void {
        const entry = this.current;
        if (!entry) return;
        this.current = null;
        void unmount(entry.instance);
        entry.hostEl.remove();
        if (entry.opener?.instanceOf(HTMLElement) && entry.opener.isConnected) {
            entry.opener.focus({ preventScroll: true });
        }
    }
}

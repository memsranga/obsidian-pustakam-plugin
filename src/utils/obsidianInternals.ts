import type { App, WorkspaceLeaf } from "obsidian";

interface InternalAppCommands {
    commands?: {
        executeCommandById?: (commandId: string) => void;
    };
}

interface InternalWorkspaceLeaf {
    containerEl?: HTMLElement;
}

export function executeObsidianCommand(app: App, commandId: string): void {
    (app as unknown as InternalAppCommands).commands?.executeCommandById?.(
        commandId
    );
}

export function getLeafContainerEl(leaf: WorkspaceLeaf): HTMLElement | null {
    const direct = (leaf as unknown as InternalWorkspaceLeaf).containerEl;
    if (direct?.instanceOf(HTMLElement)) return direct;
    const viewEl = leaf.view?.containerEl;
    if (!viewEl) return null;
    return viewEl.closest<HTMLElement>(".workspace-leaf") ?? viewEl;
}

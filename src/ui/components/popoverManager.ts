export const POPOVER_PARENT_CTX = Symbol("pustakam-popover-parent");

export interface PopoverEntry {
    id: string;
    parentId: string | null;
    getContentEl: () => HTMLElement | null;
    getAnchorEl: () => HTMLElement | null;
    close: () => void;
}

const openStack: PopoverEntry[] = [];
let nextId = 1;

export function createPopoverId(): string {
    return `pustakam-pop-${nextId++}`;
}

export function registerPopover(entry: PopoverEntry): void {
    unregisterPopover(entry.id);
    if (entry.parentId === null) {
        const toClose = [...openStack];
        openStack.length = 0;
        for (const existing of toClose) {
            existing.close();
        }
    } else {
        const siblingsToClose: PopoverEntry[] = [];
        for (let i = openStack.length - 1; i >= 0; i--) {
            const current = openStack[i];
            if (!current) continue;
            if (current.id === entry.parentId) break;
            siblingsToClose.push(current);
            openStack.splice(i, 1);
        }
        for (const sibling of siblingsToClose) {
            sibling.close();
        }
    }
    openStack.push(entry);
}

export function unregisterPopover(id: string): void {
    const idx = openStack.findIndex((entry) => entry.id === id);
    if (idx === -1) return;
    const removed = openStack.splice(idx);
    for (let i = removed.length - 1; i >= 1; i--) {
        removed[i]?.close();
    }
}

export function isTopmostPopover(id: string): boolean {
    return openStack.length > 0 && openStack[openStack.length - 1]?.id === id;
}

export function hasOpenPopover(): boolean {
    return openStack.length > 0;
}

export function isNodeInsidePopoverOrDescendants(
    id: string,
    target: Node | null
): boolean {
    if (!target) return false;
    const startIdx = openStack.findIndex((entry) => entry.id === id);
    if (startIdx === -1) return false;
    for (let i = startIdx; i < openStack.length; i++) {
        const entry = openStack[i];
        if (!entry) continue;
        const content = entry.getContentEl();
        if (content && content.contains(target)) {
            return true;
        }
    }
    return false;
}

export function getPopoverLevel(id: string): number {
    const idx = openStack.findIndex((entry) => entry.id === id);
    return idx === -1 ? 0 : idx;
}

export function closeAllPopovers(): void {
    const toClose = [...openStack];
    openStack.length = 0;
    for (let i = toClose.length - 1; i >= 0; i--) {
        toClose[i]?.close();
    }
}

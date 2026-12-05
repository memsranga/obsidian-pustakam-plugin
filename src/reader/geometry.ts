export interface LineAnchor {
    blockId: string;
    line: number;
}

export interface LineBox {
    top: number;
    height: number;
}

export interface BlockLines {
    top: number;
    lineHeight: number;
    count: number;
}

const ATOMIC = new Set(["FIGURE", "TABLE", "IMG", "HR"]);

export function blockLines(el: HTMLElement): BlockLines {
    const rect = el.getBoundingClientRect();
    if (ATOMIC.has(el.tagName)) {
        return {
            top: rect.top,
            lineHeight: Math.max(1, rect.height),
            count: 1,
        };
    }
    const win = el.ownerDocument.defaultView ?? window;
    const style = win.getComputedStyle(el);
    const fontSize = parseFloat(style.fontSize) || 16;
    const parsed = parseFloat(style.lineHeight);
    const lineHeight =
        Number.isFinite(parsed) && parsed > 0 ? parsed : fontSize * 1.2;
    const padTop = parseFloat(style.paddingTop) || 0;
    const padBottom = parseFloat(style.paddingBottom) || 0;
    const contentHeight = Math.max(
        lineHeight,
        rect.height - padTop - padBottom
    );
    return {
        top: rect.top + padTop,
        lineHeight,
        count: Math.max(1, Math.round(contentHeight / lineHeight)),
    };
}

export function lineBox(el: HTMLElement, line: number): LineBox {
    const lines = blockLines(el);
    const index = Math.min(Math.max(0, line), lines.count - 1);
    return {
        top: lines.top + index * lines.lineHeight,
        height: lines.lineHeight,
    };
}

export function blockElements(root: ParentNode): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>("[data-bid]"));
}

export function blockNearY(
    blocks: readonly HTMLElement[],
    y: number
): HTMLElement | null {
    let lo = 0;
    let hi = blocks.length - 1;
    let found: HTMLElement | null = null;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const el = blocks[mid];
        if (!el) break;
        if (el.getBoundingClientRect().bottom >= y) {
            found = el;
            hi = mid - 1;
        } else {
            lo = mid + 1;
        }
    }
    return found ?? blocks[blocks.length - 1] ?? null;
}

export function anchorAtY(
    blocks: readonly HTMLElement[],
    y: number
): LineAnchor | null {
    const el = blockNearY(blocks, y);
    const blockId = el?.dataset["bid"];
    if (!el || !blockId) return null;
    const lines = blockLines(el);
    const line = Math.floor((y - lines.top) / lines.lineHeight);
    return {
        blockId,
        line: Math.min(Math.max(0, line), lines.count - 1),
    };
}

export function moveAnchor(
    blocks: readonly HTMLElement[],
    anchor: LineAnchor,
    delta: number
): LineAnchor {
    let index = blocks.findIndex((b) => b.dataset["bid"] === anchor.blockId);
    if (index < 0) return anchor;
    let line = anchor.line + delta;
    for (;;) {
        const el = blocks[index];
        if (!el) return anchor;
        const count = blockLines(el).count;
        if (line >= count && index < blocks.length - 1) {
            line -= count;
            index++;
        } else if (line < 0 && index > 0) {
            index--;
            const prev = blocks[index];
            if (!prev) return anchor;
            line += blockLines(prev).count;
        } else {
            return {
                blockId: el.dataset["bid"] ?? anchor.blockId,
                line: Math.min(Math.max(0, line), count - 1),
            };
        }
    }
}

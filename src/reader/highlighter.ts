import type { FocusBlock, FocusDocument, FocusDocumentIndex } from "./types";
import type { TextRange } from "./sentences";

export interface HoverHit {
    sentenceId: string;
    word: TextRange | null;
}

function blockForOffset(
    doc: FocusDocument,
    offset: number
): FocusBlock | undefined {
    let lo = 0;
    let hi = doc.blocks.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const block = doc.blocks[mid];
        if (!block) return undefined;
        if (offset < block.start) hi = mid - 1;
        else if (
            offset >= block.end &&
            !(offset === block.end && mid === doc.blocks.length - 1)
        ) {
            lo = mid + 1;
        } else {
            return block;
        }
    }
    return undefined;
}

function leafStart(el: HTMLElement): number {
    return Number(el.dataset["o"]);
}

function leafAt(blockEl: Element, offset: number): HTMLElement | null {
    const leaves = blockEl.querySelectorAll<HTMLElement>("[data-o]");
    let lo = 0;
    let hi = leaves.length - 1;
    let found: HTMLElement | null = null;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const leaf = leaves[mid];
        if (!leaf) break;
        if (leafStart(leaf) <= offset) {
            found = leaf;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return found;
}

export function canonicalToRange(
    root: ParentNode,
    doc: FocusDocument,
    range: TextRange,
    ownerDoc: Document
): Range | null {
    const block = blockForOffset(doc, range.start);
    if (!block) return null;
    const blockEl = root.querySelector(`[data-bid="${block.id}"]`);
    if (!blockEl) return null;
    const startLeaf = leafAt(blockEl, range.start);
    const endLeaf = leafAt(blockEl, Math.max(range.start, range.end - 1));
    if (!startLeaf || !endLeaf) return null;
    const dom = ownerDoc.createRange();
    const startText = startLeaf.firstChild;
    if (!startText || startText.nodeType !== 3) {
        dom.setStartBefore(startLeaf);
    } else {
        const textNode = startText as Text;
        dom.setStart(
            textNode,
            Math.min(
                Math.max(0, range.start - leafStart(startLeaf)),
                textNode.length
            )
        );
    }
    const endText = endLeaf.firstChild;
    if (!endText || endText.nodeType !== 3) {
        dom.setEndAfter(endLeaf);
    } else {
        const textNode = endText as Text;
        dom.setEnd(
            textNode,
            Math.min(
                Math.max(0, range.end - leafStart(endLeaf)),
                textNode.length
            )
        );
    }
    return dom;
}

type CaretDoc = Document & {
    caretPositionFromPoint?: (
        x: number,
        y: number
    ) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
};

export function canonicalAtPoint(
    ownerDoc: Document,
    x: number,
    y: number
): number | null {
    const caretDoc = ownerDoc as CaretDoc;
    let node: Node | null = null;
    let offset = 0;
    if (typeof caretDoc.caretPositionFromPoint === "function") {
        const pos = caretDoc.caretPositionFromPoint(x, y);
        node = pos?.offsetNode ?? null;
        offset = pos?.offset ?? 0;
    } else if (typeof caretDoc.caretRangeFromPoint === "function") {
        const range = caretDoc.caretRangeFromPoint(x, y);
        node = range?.startContainer ?? null;
        offset = range?.startOffset ?? 0;
    }
    if (!node) return null;
    const element =
        node.nodeType === 1 ? (node as Element) : node.parentElement;
    const leaf = element?.closest<HTMLElement>("[data-o]");
    if (!leaf) return null;
    const base = leafStart(leaf);
    return node.nodeType === 3 ? base + offset : base;
}

export function hoverHighlightAtPoint(
    root: HTMLElement,
    index: FocusDocumentIndex,
    x: number,
    y: number
): HoverHit | null {
    const ownerDoc = root.ownerDocument;
    const target = ownerDoc
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>("[data-sid]");
    if (!target || !root.contains(target)) return null;
    const sentence = index.sentenceById.get(target.dataset["sid"] ?? "");
    if (!sentence) return null;
    const offset = canonicalAtPoint(ownerDoc, x, y);
    let word: TextRange | null = null;
    if (offset !== null) {
        const sentenceText = index.doc.text.slice(sentence.start, sentence.end);
        for (const match of sentenceText.matchAll(/\S+/g)) {
            const matchIndex = match.index ?? 0;
            const start = sentence.start + matchIndex;
            const end = start + match[0].length;
            if (offset < start || offset > end) continue;
            const range = canonicalToRange(
                root,
                index.doc,
                { start, end },
                ownerDoc
            );
            if (
                range &&
                Array.from(range.getClientRects()).some(
                    (rect) =>
                        x >= rect.left &&
                        x <= rect.right &&
                        y >= rect.top &&
                        y <= rect.bottom
                )
            ) {
                word = { start, end };
                break;
            }
        }
    }
    return { sentenceId: sentence.id, word };
}

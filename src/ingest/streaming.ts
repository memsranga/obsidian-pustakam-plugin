interface Move {
    kind: "boundary" | "segment";
    target: string;
    source: string;
}

const INLINE_CALL = /\$R([CRS])\(\s*"([^"]+)"\s*,\s*"([^"]+)"/g;

function findMoves(doc: Document): Move[] {
    const moves: Move[] = [];
    for (const script of Array.from(doc.querySelectorAll("script"))) {
        const text = script.textContent ?? "";
        for (const match of text.matchAll(INLINE_CALL)) {
            const fn = match[1];
            const a = match[2];
            const b = match[3];
            if (!a || !b) continue;
            moves.push(
                fn === "S"
                    ? { kind: "segment", target: b, source: a }
                    : { kind: "boundary", target: a, source: b }
            );
        }
    }
    for (const template of Array.from(
        doc.querySelectorAll(
            "template[data-rci], template[data-rri], template[data-rsi]"
        )
    )) {
        const sid = template.getAttribute("data-sid");
        if (!sid) continue;
        if (template.hasAttribute("data-rsi")) {
            const pid = template.getAttribute("data-pid");
            if (pid) moves.push({ kind: "segment", target: pid, source: sid });
        } else {
            const bid = template.getAttribute("data-bid");
            if (bid) moves.push({ kind: "boundary", target: bid, source: sid });
        }
    }
    return moves;
}

function isComment(node: Node | null, data?: string): node is Comment {
    return (
        node !== null &&
        node.nodeType === 8 &&
        (data === undefined || (node as Comment).data === data)
    );
}

function completeBoundary(template: Element, content: Element): boolean {
    const start = template.previousSibling;
    const parent = template.parentNode;
    if (!parent || !isComment(start, "$?")) return false;
    let depth = 0;
    let end: ChildNode | null = template.nextSibling;
    for (; end; end = end.nextSibling) {
        if (!isComment(end)) continue;
        if (end.data === "/$") {
            if (depth === 0) break;
            depth--;
        } else if (end.data === "$" || end.data === "$?" || end.data === "$!") {
            depth++;
        }
    }
    if (!end) return false;
    while (start.nextSibling && start.nextSibling !== end) {
        start.nextSibling.remove();
    }
    while (content.firstChild) parent.insertBefore(content.firstChild, end);
    start.data = "$";
    content.remove();
    return true;
}

function fillSegment(placeholder: Element, content: Element): boolean {
    const parent = placeholder.parentNode;
    if (!parent) return false;
    while (content.firstChild) {
        parent.insertBefore(content.firstChild, placeholder);
    }
    placeholder.remove();
    content.remove();
    return true;
}

export function resolveStreamedContent(doc: Document): void {
    for (const move of findMoves(doc)) {
        const target = doc.getElementById(move.target);
        const source = doc.getElementById(move.source);
        if (!target || !source) continue;
        if (move.kind === "segment") fillSegment(target, source);
        else completeBoundary(target, source);
    }
    for (const div of Array.from(
        doc.querySelectorAll("div[hidden][id^='S:']")
    )) {
        div.removeAttribute("hidden");
    }
}

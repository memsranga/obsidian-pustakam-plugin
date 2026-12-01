export function portal(node: HTMLElement) {
    activeDocument.body.appendChild(node);
    return {
        destroy() {
            node.remove();
        },
    };
}

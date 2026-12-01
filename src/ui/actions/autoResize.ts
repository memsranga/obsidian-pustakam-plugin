export function autoResize(node: HTMLTextAreaElement, _value?: string) {
    const resize = () => {
        node.style.removeProperty("height");
        if (node.scrollHeight > 0) {
            node.setCssProps({ height: `${node.scrollHeight}px` });
        }
    };
    resize();
    queueMicrotask(resize);
    const rafId = window.requestAnimationFrame(resize);
    const ro = new ResizeObserver(resize);
    ro.observe(node);
    return {
        update() {
            resize();
            window.requestAnimationFrame(resize);
        },
        destroy() {
            window.cancelAnimationFrame(rafId);
            ro.disconnect();
        },
    };
}

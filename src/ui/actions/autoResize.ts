export function autoResize(node: HTMLTextAreaElement, _value?: string) {
    const resize = () => {
        node.style.height = "auto";
        if (node.scrollHeight > 0) {
            node.style.height = `${node.scrollHeight}px`;
        }
    };
    resize();
    queueMicrotask(resize);
    const rafId = requestAnimationFrame(resize);
    const ro = new ResizeObserver(resize);
    ro.observe(node);
    return {
        update() {
            resize();
            requestAnimationFrame(resize);
        },
        destroy() {
            cancelAnimationFrame(rafId);
            ro.disconnect();
        },
    };
}

import type { Action } from "svelte/action";

export const stopClick: Action<HTMLElement> = (node) => {
    const handler = (event: MouseEvent) => {
        event.stopPropagation();
    };
    node.addEventListener("click", handler);
    return {
        destroy() {
            node.removeEventListener("click", handler);
        },
    };
};

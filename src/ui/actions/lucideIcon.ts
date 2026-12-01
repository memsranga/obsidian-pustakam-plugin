import { setIcon } from "obsidian";

export function lucide(node: HTMLElement, iconName: string) {
    const apply = (name: string) => {
        node.empty();
        if (name) {
            setIcon(node, name);
        }
    };
    apply(iconName);
    return {
        update(nextName: string) {
            apply(nextName);
        },
    };
}

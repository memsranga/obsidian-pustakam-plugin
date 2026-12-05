<script lang="ts">
    import { getContext, setContext, type Snippet } from "svelte";
    import {
        POPOVER_PARENT_CTX,
        createPopoverId,
        getPopoverLevel,
        isNodeInsidePopoverOrDescendants,
        isTopmostPopover,
        registerPopover,
        unregisterPopover,
    } from "./popoverManager";

    interface Props {
        open: boolean;
        anchor: HTMLElement | null;
        onClose: () => void;
        align?: "start" | "end";
        placement?: "bottom" | "top";
        coverAnchor?: boolean;
        offset?: number;
        width?: number;
        minWidth?: number;
        matchAnchorWidth?: boolean;
        role?: "dialog" | "menu";
        ariaLabel?: string;
        className?: string;
        children: Snippet;
    }

    let {
        open,
        anchor,
        onClose,
        align = "start",
        placement = "bottom",
        coverAnchor = false,
        offset = 6,
        width,
        minWidth,
        matchAnchorWidth = false,
        role = "dialog",
        ariaLabel,
        className = "",
        children,
    }: Props = $props();

    const id = createPopoverId();
    const parentId = getContext<string | undefined>(POPOVER_PARENT_CTX) ?? null;
    setContext(POPOVER_PARENT_CTX, id);

    let contentEl = $state<HTMLElement | null>(null);
    let posLeft = $state(0);
    let posTop = $state(0);
    let resolvedWidth = $state<number | undefined>(undefined);
    let zIndex = $state(200);
    let positioned = $state(false);

    function getOwnerDoc(): Document {
        return (
            anchor?.ownerDocument ??
            (typeof activeDocument !== "undefined" ? activeDocument : document)
        );
    }

    function updatePosition(): void {
        if (!open || !anchor || !contentEl) return;
        const doc = getOwnerDoc();
        const win = doc.defaultView ?? window;

        if (!anchor.isConnected) {
            onClose();
            return;
        }

        const anchorRect = anchor.getBoundingClientRect();

        if (matchAnchorWidth) {
            resolvedWidth = Math.max(
                Math.round(anchorRect.width),
                minWidth ?? 0
            );
        } else {
            resolvedWidth = width;
        }

        const margin = 8;
        const popRect = contentEl.getBoundingClientRect();
        const popW = resolvedWidth ?? (popRect.width || 240);
        const popH = popRect.height || 160;
        const viewW = win.innerWidth || 1024;
        const viewH = win.innerHeight || 768;

        let left = align === "end" ? anchorRect.right - popW : anchorRect.left;
        left = Math.max(margin, Math.min(left, viewW - popW - margin));

        let top: number;
        if (coverAnchor) {
            const aligned = anchorRect.top;
            if (aligned + popH > viewH - margin) {
                top = Math.max(margin, viewH - popH - margin);
            } else {
                top = Math.max(margin, aligned);
            }
        } else if (placement === "top") {
            const above = anchorRect.top - offset - popH;
            const below = anchorRect.bottom + offset;
            top =
                above >= margin || below + popH > viewH - margin
                    ? Math.max(margin, above)
                    : Math.min(below, viewH - popH - margin);
        } else {
            const below = anchorRect.bottom + offset;
            const above = anchorRect.top - offset - popH;
            if (below + popH > viewH - margin && above >= margin) {
                top = above;
            } else {
                top = Math.max(
                    margin,
                    Math.min(below, Math.max(margin, viewH - popH - margin))
                );
            }
        }

        posLeft = Math.round(left);
        posTop = Math.round(top);
        positioned = true;
    }

    function portalToOwnerBody(node: HTMLElement) {
        const doc = getOwnerDoc();
        doc.body.appendChild(node);
        return {
            destroy() {
                node.remove();
            },
        };
    }

    $effect(() => {
        const currentAnchor = anchor;
        const el = contentEl;
        if (!open || !currentAnchor) {
            positioned = false;
            unregisterPopover(id);
            return;
        }

        const doc = getOwnerDoc();
        const win = doc.defaultView ?? window;

        registerPopover({
            id,
            parentId,
            getContentEl: () => contentEl,
            getAnchorEl: () => currentAnchor,
            close: onClose,
        });
        zIndex = 200 + getPopoverLevel(id) * 10;

        updatePosition();
        const rafId = win.requestAnimationFrame(() => {
            updatePosition();
        });

        let resizeObserver: ResizeObserver | null = null;
        if (el && typeof ResizeObserver !== "undefined") {
            resizeObserver = new ResizeObserver(() => {
                updatePosition();
            });
            resizeObserver.observe(el);
        }

        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target as Node | null;
            if (!target) return;
            if (isNodeInsidePopoverOrDescendants(id, target)) return;
            if (currentAnchor.contains(target)) return;
            onClose();
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            if (!isTopmostPopover(id)) return;
            event.preventDefault();
            event.stopPropagation();
            onClose();
        };

        const handleScroll = (event: Event) => {
            const target = event.target as Node | null;
            if (target && contentEl && contentEl.contains(target)) return;
            updatePosition();
        };

        const handleResize = () => {
            updatePosition();
        };

        doc.addEventListener("pointerdown", handlePointerDown, true);
        doc.addEventListener("keydown", handleKeyDown, true);
        doc.addEventListener("scroll", handleScroll, true);
        win.addEventListener("resize", handleResize);

        return () => {
            win.cancelAnimationFrame(rafId);
            resizeObserver?.disconnect();
            doc.removeEventListener("pointerdown", handlePointerDown, true);
            doc.removeEventListener("keydown", handleKeyDown, true);
            doc.removeEventListener("scroll", handleScroll, true);
            win.removeEventListener("resize", handleResize);
            unregisterPopover(id);
        };
    });
</script>

{#if open && anchor}
    <div
        bind:this={contentEl}
        use:portalToOwnerBody
        class={`pustakam-scope pustakam-popover n-floating-popover ${className}`.trim()}
        class:is-positioned={positioned}
        data-pustakam-popover={id}
        {role}
        tabindex="-1"
        aria-label={ariaLabel}
        style:left={`${posLeft}px`}
        style:top={`${posTop}px`}
        style:z-index={zIndex}
        style:width={resolvedWidth ? `${resolvedWidth}px` : undefined}
        style:min-width={minWidth ? `${minWidth}px` : undefined}
    >
        {@render children()}
    </div>
{/if}

<style>
    .n-floating-popover {
        position: fixed;
        opacity: 0;
        pointer-events: auto;
        overflow: hidden;
    }

    .n-floating-popover.is-positioned {
        opacity: 1;
    }
</style>

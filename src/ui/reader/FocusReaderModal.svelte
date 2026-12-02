<script lang="ts">
    import { TFile } from "obsidian";
    import type PustakamPlugin from "src/main";
    import {
        anchorAtY,
        blockElements,
        lineBox,
        moveAnchor,
        type LineAnchor,
        type LineBox,
    } from "src/reader/geometry";
    import { hoverHighlightAtPoint } from "src/reader/highlighter";
    import {
        blockSegments,
        groupBySentence,
        splitWordTokens,
        type InlineSegment,
        type SentenceGroup,
    } from "src/reader/inline";
    import { parseMarkdownDocument } from "src/reader/markdown";
    import type { TextRange } from "src/reader/sentences";
    import {
        indexFocusDocument,
        PEACEFUL_READER_CONFIG,
        type FocusBlock,
        type FocusDocument,
        type FocusDocumentIndex,
        type FocusSentence,
    } from "src/reader/types";
    import { lucide } from "src/ui/actions/lucideIcon";

    interface Props {
        plugin: PustakamPlugin;
        file: TFile;
        onClose: () => void;
    }

    type RenderItem =
        | { kind: "block"; block: FocusBlock }
        | { kind: "list"; id: string; ordered: boolean; items: FocusBlock[] };

    interface RulerGeometry {
        box: LineBox;
        container: DOMRect;
        scrollbar: number;
    }

    let { plugin, file, onClose }: Props = $props();

    let overlayEl = $state<HTMLElement | null>(null);
    let scrollEl = $state<HTMLElement | null>(null);
    let articleEl = $state<HTMLElement | null>(null);

    let doc = $state<FocusDocument | null>(null);
    let loadError = $state<string | null>(null);
    let scrollPercent = $state(0);

    let rulerEnabled = $state<boolean>(PEACEFUL_READER_CONFIG.ruler.enabled);
    let rulerAnchor = $state<LineAnchor | null>(null);
    let rulerGeometry = $state<RulerGeometry | null>(null);
    let hoveredSentenceId = $state<string | null>(null);
    let hoveredWord = $state<TextRange | null>(null);
    let tokenizedSentences = $state<Record<string, true>>({});

    let pointer = $state<{ x: number; y: number } | null>(null);
    let usingMouse = false;
    let suppressScrollAnchorUntil = 0;

    let docIndex = $derived<FocusDocumentIndex | null>(
        doc ? indexFocusDocument(doc) : null
    );
    let renderItems = $derived<RenderItem[]>(
        doc ? groupRenderItems(doc.blocks) : []
    );

    const articleVars = [
        `--fr-font: ${PEACEFUL_READER_CONFIG.fontStack}`,
        `--fr-size: ${PEACEFUL_READER_CONFIG.fontSizePx}px`,
        `--fr-letter: ${PEACEFUL_READER_CONFIG.letterSpacingEm}em`,
        `--fr-word: ${PEACEFUL_READER_CONFIG.wordSpacingEm}em`,
        `--fr-line: ${PEACEFUL_READER_CONFIG.lineHeight}`,
        `--fr-width: ${PEACEFUL_READER_CONFIG.columnWidthCh}ch`,
        `--fr-para: ${PEACEFUL_READER_CONFIG.paragraphSpacingEm}`,
    ].join("; ");

    function groupRenderItems(blocks: readonly FocusBlock[]): RenderItem[] {
        const out: RenderItem[] = [];
        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i];
            if (!block) continue;
            if (block.kind !== "list-item") {
                out.push({ kind: "block", block });
                continue;
            }
            const ordered = block.list?.ordered ?? false;
            const items: FocusBlock[] = [];
            while (
                i < blocks.length &&
                blocks[i]?.kind === "list-item" &&
                (blocks[i]?.list?.ordered ?? false) === ordered
            ) {
                const item = blocks[i];
                if (item) items.push(item);
                i++;
            }
            i--;
            out.push({
                kind: "list",
                id: `list-${block.id}`,
                ordered,
                items,
            });
        }
        return out;
    }

    function sentenceGroupsFor(block: FocusBlock): SentenceGroup[] {
        if (!docIndex) return [];
        const sentences: FocusSentence[] = [];
        for (const id of block.sentenceIds) {
            const sentence = docIndex.sentenceById.get(id);
            if (sentence) sentences.push(sentence);
        }
        return groupBySentence(blockSegments(block, sentences));
    }

    function segmentMarkClasses(segment: InlineSegment): string {
        const classes: string[] = [];
        for (const mark of segment.marks) {
            if (mark.kind === "strong") classes.push("fr-strong");
            else if (mark.kind === "em") classes.push("fr-em");
            else if (mark.kind === "del") classes.push("fr-del");
            else if (mark.kind === "highlight") classes.push("fr-mark");
            else if (mark.kind === "sup") classes.push("fr-sup");
            else if (mark.kind === "sub") classes.push("fr-sub");
        }
        return classes.join(" ");
    }

    function hasCodeMark(segment: InlineSegment): boolean {
        return segment.marks.some((mark) => mark.kind === "code");
    }

    function linkMarkOf(
        segment: InlineSegment
    ): { kind: "link" | "wikilink"; href: string } | null {
        for (const mark of segment.marks) {
            if (
                (mark.kind === "link" || mark.kind === "wikilink") &&
                mark.href
            ) {
                return { kind: mark.kind, href: mark.href };
            }
        }
        return null;
    }

    function overlapsWord(
        word: TextRange | null,
        start: number,
        end: number
    ): boolean {
        return word !== null && word.start < end && word.end > start;
    }

    function resolveFigureSrc(block: FocusBlock): string | null {
        if (block.figure?.src) return block.figure.src;
        const target = block.figure?.embedTarget;
        if (!target) return null;
        const resolved = plugin.app.metadataCache.getFirstLinkpathDest(
            target,
            file.path
        );
        if (!(resolved instanceof TFile)) return null;
        return plugin.app.vault.getResourcePath(resolved);
    }

    function handleLinkClick(
        event: MouseEvent,
        link: { kind: "link" | "wikilink"; href: string }
    ): void {
        event.preventDefault();
        if (link.kind === "wikilink") {
            const newTab = event.metaKey || event.ctrlKey;
            onClose();
            void plugin.app.workspace.openLinkText(
                link.href,
                file.path,
                newTab
            );
            return;
        }
        if (/^(?:https?:|mailto:)/i.test(link.href)) {
            window.open(link.href, "_blank", "noopener,noreferrer");
        }
    }

    function measureRuler(): void {
        if (!rulerEnabled || !scrollEl || !articleEl) {
            rulerGeometry = null;
            return;
        }
        if (!rulerAnchor) {
            rulerGeometry = null;
            return;
        }
        const el = scrollEl.querySelector<HTMLElement>(
            `[data-bid="${rulerAnchor.blockId}"]`
        );
        if (!el) {
            rulerGeometry = null;
            return;
        }
        rulerGeometry = {
            box: lineBox(el, rulerAnchor.line),
            container: scrollEl.getBoundingClientRect(),
            scrollbar: Math.max(0, scrollEl.offsetWidth - scrollEl.clientWidth),
        };
    }

    function updateRulerFromPointer(): void {
        if (!scrollEl || !articleEl || !pointer) return;
        const ownerDoc = scrollEl.ownerDocument;
        const target = ownerDoc.elementFromPoint(pointer.x, pointer.y);
        if (!target || !articleEl.contains(target)) return;
        const anchor = anchorAtY(blockElements(scrollEl), pointer.y);
        if (
            anchor &&
            (anchor.blockId !== rulerAnchor?.blockId ||
                anchor.line !== rulerAnchor.line)
        ) {
            rulerAnchor = anchor;
        }
    }

    function updateHoverFromPointer(): void {
        if (
            !PEACEFUL_READER_CONFIG.highlight.hover ||
            !articleEl ||
            !docIndex
        ) {
            hoveredSentenceId = null;
            hoveredWord = null;
            return;
        }
        const win = articleEl.ownerDocument.defaultView ?? window;
        const selection = win.getSelection();
        if (!pointer || (selection && !selection.isCollapsed)) {
            hoveredSentenceId = null;
            hoveredWord = null;
            return;
        }
        const hit = hoverHighlightAtPoint(
            articleEl,
            docIndex,
            pointer.x,
            pointer.y
        );
        if (!hit) {
            hoveredSentenceId = null;
            hoveredWord = null;
            return;
        }
        if (!tokenizedSentences[hit.sentenceId]) {
            tokenizedSentences[hit.sentenceId] = true;
        }
        if (
            hoveredSentenceId !== hit.sentenceId ||
            hoveredWord?.start !== hit.word?.start ||
            hoveredWord?.end !== hit.word?.end
        ) {
            hoveredSentenceId = hit.sentenceId;
            hoveredWord = hit.word;
        }
    }

    function updateScrollProgress(): void {
        if (!scrollEl) return;
        const max = scrollEl.scrollHeight - scrollEl.clientHeight;
        if (max <= 0) {
            scrollPercent = 100;
            return;
        }
        scrollPercent = Math.min(
            100,
            Math.max(0, Math.round((scrollEl.scrollTop / max) * 100))
        );
    }

    function toggleRuler(): void {
        rulerEnabled = !rulerEnabled;
        if (!rulerEnabled) {
            rulerGeometry = null;
            return;
        }
        if (usingMouse && pointer) {
            updateRulerFromPointer();
        }
        if (!rulerAnchor && scrollEl) {
            const rect = scrollEl.getBoundingClientRect();
            const next = anchorAtY(
                blockElements(scrollEl),
                rect.top + rect.height * 0.3
            );
            if (next) rulerAnchor = next;
        }
        measureRuler();
    }

    function stepRuler(delta: number): void {
        if (!scrollEl || !rulerEnabled) return;
        const blocks = blockElements(scrollEl);
        if (blocks.length === 0) return;
        usingMouse = false;
        pointer = null;
        hoveredSentenceId = null;
        hoveredWord = null;
        const rect = scrollEl.getBoundingClientRect();
        const current =
            rulerAnchor ?? anchorAtY(blocks, rect.top + rect.height * 0.3);
        if (!current) return;
        const next = moveAnchor(blocks, current, delta);
        rulerAnchor = next;
        const el = scrollEl.querySelector<HTMLElement>(
            `[data-bid="${next.blockId}"]`
        );
        if (!el) return;
        const box = lineBox(el, next.line);
        if (
            box.top < rect.top + rect.height * 0.15 ||
            box.top + box.height > rect.bottom - rect.height * 0.15
        ) {
            suppressScrollAnchorUntil = performance.now() + 250;
            scrollEl.scrollBy({
                top: box.top - (rect.top + rect.height * 0.35),
            });
        }
    }

    $effect(() => {
        const currentFile = file;
        let cancelled = false;
        loadError = null;
        void plugin.app.vault
            .cachedRead(currentFile)
            .then((content) => {
                if (cancelled) return;
                doc = parseMarkdownDocument(content, currentFile.basename);
                rulerAnchor = null;
                hoveredSentenceId = null;
                hoveredWord = null;
                tokenizedSentences = {};
                scrollPercent = 0;
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                loadError =
                    err instanceof Error ? err.message : "Could not load page.";
            });
        return () => {
            cancelled = true;
        };
    });

    $effect(() => {
        const overlay = overlayEl;
        if (!overlay) return;
        overlay.focus({ preventScroll: true });
        const ownerWin = overlay.ownerDocument.defaultView ?? window;
        let frame = 0;
        const scheduleMeasure = (): void => {
            ownerWin.cancelAnimationFrame(frame);
            frame = ownerWin.requestAnimationFrame(() => measureRuler());
        };
        const onKeydown = (event: KeyboardEvent): void => {
            if (event.isComposing) return;
            if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                onClose();
                return;
            }
            if (event.metaKey || event.ctrlKey || event.altKey) return;
            if ((event.key === "r" || event.key === "R") && !event.shiftKey) {
                event.preventDefault();
                toggleRuler();
                return;
            }
            if (!rulerEnabled) return;
            if (event.key === "ArrowDown") {
                event.preventDefault();
                stepRuler(1);
                scheduleMeasure();
            } else if (event.key === "ArrowUp") {
                event.preventDefault();
                stepRuler(-1);
                scheduleMeasure();
            }
        };
        ownerWin.addEventListener("keydown", onKeydown, true);
        return () => {
            ownerWin.cancelAnimationFrame(frame);
            ownerWin.removeEventListener("keydown", onKeydown, true);
        };
    });

    $effect(() => {
        const currentDoc = doc;
        const container = scrollEl;
        const article = articleEl;
        if (!currentDoc || !container || !article) return;

        const ownerWin = container.ownerDocument.defaultView ?? window;
        const frame = ownerWin.requestAnimationFrame(() => {
            updateScrollProgress();
            if (!rulerAnchor) {
                const firstBlock = blockElements(container)[0];
                const bid = firstBlock?.dataset["bid"];
                if (bid) {
                    rulerAnchor = { blockId: bid, line: 0 };
                }
            }
            measureRuler();
        });

        return () => ownerWin.cancelAnimationFrame(frame);
    });

    $effect(() => {
        const container = scrollEl;
        const article = articleEl;
        if (!container || !article) return;

        const ownerDoc = container.ownerDocument;
        const ownerWin = ownerDoc.defaultView ?? window;
        let frame = 0;

        const scheduleMeasure = (): void => {
            ownerWin.cancelAnimationFrame(frame);
            frame = ownerWin.requestAnimationFrame(() => {
                measureRuler();
            });
        };

        const onScroll = (): void => {
            ownerWin.cancelAnimationFrame(frame);
            frame = ownerWin.requestAnimationFrame(() => {
                updateScrollProgress();
                if (performance.now() >= suppressScrollAnchorUntil) {
                    if (usingMouse && pointer) {
                        updateRulerFromPointer();
                        updateHoverFromPointer();
                    } else if (!usingMouse && rulerEnabled) {
                        const rect = container.getBoundingClientRect();
                        const next = anchorAtY(
                            blockElements(container),
                            rect.top + rect.height * 0.3
                        );
                        if (next) rulerAnchor = next;
                    }
                }
                measureRuler();
            });
        };

        const onPointerMove = (event: PointerEvent): void => {
            if (event.pointerType !== "mouse") return;
            usingMouse = true;
            suppressScrollAnchorUntil = 0;
            pointer = { x: event.clientX, y: event.clientY };
            ownerWin.cancelAnimationFrame(frame);
            frame = ownerWin.requestAnimationFrame(() => {
                updateRulerFromPointer();
                updateHoverFromPointer();
                measureRuler();
            });
        };

        const onPointerDown = (event: PointerEvent): void => {
            if (event.pointerType === "mouse") return;
            usingMouse = false;
            suppressScrollAnchorUntil = 0;
            pointer = null;
            hoveredSentenceId = null;
            hoveredWord = null;
            const next = anchorAtY(blockElements(container), event.clientY);
            if (next) {
                rulerAnchor = next;
                scheduleMeasure();
            }
        };

        const onPointerLeave = (): void => {
            pointer = null;
            hoveredSentenceId = null;
            hoveredWord = null;
        };

        const onSelectionChange = (): void => {
            if (usingMouse && pointer) {
                scheduleMeasure();
                updateHoverFromPointer();
            }
        };

        const resizeObserver = new ResizeObserver(scheduleMeasure);
        resizeObserver.observe(article);
        resizeObserver.observe(container);

        container.addEventListener("scroll", onScroll, { passive: true });
        container.addEventListener("pointermove", onPointerMove);
        container.addEventListener("pointerdown", onPointerDown);
        container.addEventListener("pointerleave", onPointerLeave);
        ownerDoc.addEventListener("selectionchange", onSelectionChange);
        ownerWin.addEventListener("resize", scheduleMeasure);

        return () => {
            ownerWin.cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            container.removeEventListener("scroll", onScroll);
            container.removeEventListener("pointermove", onPointerMove);
            container.removeEventListener("pointerdown", onPointerDown);
            container.removeEventListener("pointerleave", onPointerLeave);
            ownerDoc.removeEventListener("selectionchange", onSelectionChange);
            ownerWin.removeEventListener("resize", scheduleMeasure);
        };
    });

    $effect(() => {
        void rulerEnabled;
        void rulerAnchor;
        measureRuler();
    });

    let rulerLayout = $derived.by(() => {
        if (!rulerEnabled || !rulerGeometry) return null;
        const { box, container, scrollbar } = rulerGeometry;
        const halfLines = Math.floor(
            PEACEFUL_READER_CONFIG.ruler.lightboxLines / 2
        );
        const topMaskBottom = Math.min(
            container.bottom,
            box.top - halfLines * box.height
        );
        const bottomMaskTop = Math.max(
            container.top,
            box.top + box.height + halfLines * box.height
        );
        const underlineTop = box.top + box.height - 4;
        return {
            underlineTop,
            underlineVisible:
                underlineTop >= container.top &&
                underlineTop <= container.bottom,
            underlineLeft: container.left,
            underlineWidth: Math.max(0, container.width - scrollbar),
            maskLeft: container.left,
            maskWidth: container.width,
            topMaskTop: container.top,
            topMaskHeight: Math.max(0, topMaskBottom - container.top),
            bottomMaskTop,
            bottomMaskHeight: Math.max(0, container.bottom - bottomMaskTop),
        };
    });
</script>

{#snippet renderLeaf(
    segment: InlineSegment,
    activeWord: TextRange | null,
    tokenize: boolean
)}
    {@const segText = doc ? doc.text.slice(segment.start, segment.end) : ""}
    {@const markClass = segmentMarkClasses(segment)}
    {@const link = linkMarkOf(segment)}
    {@const isCode = hasCodeMark(segment)}

    {#snippet innerText()}
        {#if tokenize}
            {#each splitWordTokens(segText, segment.start) as token (token.start)}
                {#if token.isWord}
                    <span
                        data-o={token.start}
                        data-word={overlapsWord(
                            activeWord,
                            token.start,
                            token.end
                        )
                            ? ""
                            : undefined}>{token.text}</span
                    >
                {:else}
                    {token.text}
                {/if}
            {/each}
        {:else}
            <span data-o={segment.start}>{segText}</span>
        {/if}
    {/snippet}

    {#snippet formatted()}
        {#if isCode}
            <code class={markClass || undefined}>{@render innerText()}</code>
        {:else if markClass}
            <span class={markClass}>{@render innerText()}</span>
        {:else}
            {@render innerText()}
        {/if}
    {/snippet}

    {#if link}
        <a
            class="fr-link"
            href={link.kind === "link" ? link.href : "#"}
            onclick={(e) => handleLinkClick(e, link)}
        >
            {@render formatted()}
        </a>
    {:else}
        {@render formatted()}
    {/if}
{/snippet}

{#snippet renderInline(block: FocusBlock)}
    {#each sentenceGroupsFor(block) as group (group.sentenceId ?? `g-${group.segments[0]?.start ?? 0}`)}
        {#if group.sentenceId === null}
            <span>
                {#each group.segments as segment (segment.start)}
                    {@render renderLeaf(segment, null, false)}
                {/each}
            </span>
        {:else}
            {@const isHovered = hoveredSentenceId === group.sentenceId}
            {@const isTokenized = Boolean(tokenizedSentences[group.sentenceId])}
            <span
                data-sid={group.sentenceId}
                data-reading={isHovered ? "" : undefined}
            >
                {#each group.segments as segment (segment.start)}
                    {@render renderLeaf(
                        segment,
                        isHovered ? hoveredWord : null,
                        isTokenized
                    )}
                {/each}
            </span>
        {/if}
    {/each}
{/snippet}

{#snippet renderBlock(block: FocusBlock)}
    {#if block.kind === "heading"}
        {#if block.id === doc?.titleBlockId}
            <h1 id={block.id} data-bid={block.id}>
                {@render renderInline(block)}
            </h1>
        {:else if (block.level ?? 2) <= 2}
            <h2 id={block.id} data-bid={block.id}>
                {@render renderInline(block)}
            </h2>
        {:else if block.level === 3}
            <h3 id={block.id} data-bid={block.id}>
                {@render renderInline(block)}
            </h3>
        {:else}
            <h4 id={block.id} data-bid={block.id}>
                {@render renderInline(block)}
            </h4>
        {/if}
    {:else if block.kind === "paragraph"}
        <p id={block.id} data-bid={block.id}>
            {@render renderInline(block)}
        </p>
    {:else if block.kind === "list-item"}
        <li
            id={block.id}
            data-bid={block.id}
            style:margin-left={`${(block.list?.depth ?? 0) * 1.4}em`}
        >
            {@render renderInline(block)}
        </li>
    {:else if block.kind === "quote"}
        <blockquote id={block.id} data-bid={block.id}>
            {@render renderInline(block)}
        </blockquote>
    {:else if block.kind === "code"}
        <pre id={block.id} data-bid={block.id} aria-label="Code block"><code
                ><span data-o={block.start}
                    >{doc?.text.slice(block.start, block.end) ?? ""}</span
                ></code
            ></pre>
    {:else if block.kind === "figure"}
        {@const imgSrc = resolveFigureSrc(block)}
        <figure id={block.id} data-bid={block.id}>
            {#if imgSrc}
                <img
                    src={imgSrc}
                    alt={block.figure?.alt ?? ""}
                    loading="lazy"
                    decoding="async"
                />
            {/if}
            {#if block.end > block.start}
                <figcaption>{@render renderInline(block)}</figcaption>
            {/if}
        </figure>
    {:else if block.kind === "table"}
        <figure id={block.id} data-bid={block.id}>
            <table>
                <tbody>
                    {#each block.table?.rows ?? [] as row, rIdx (rIdx)}
                        <tr>
                            {#each row as cell, cIdx (cIdx)}
                                {#if rIdx === 0}
                                    <th>{cell}</th>
                                {:else}
                                    <td>{cell}</td>
                                {/if}
                            {/each}
                        </tr>
                    {/each}
                </tbody>
            </table>
        </figure>
    {:else if block.kind === "divider"}
        <hr id={block.id} data-bid={block.id} />
    {/if}
{/snippet}

<div
    bind:this={overlayEl}
    class="pustakam-focus-reader pustakam-scope"
    role="dialog"
    aria-modal="true"
    aria-label={doc?.title ?? file.basename}
    tabindex="-1"
>
    <header class="fr-topbar">
        <span class="fr-title">{doc?.title ?? file.basename}</span>
        <div class="fr-topbar-actions">
            {#if doc && doc.blocks.length > 0}
                <span class="fr-progress">{scrollPercent}%</span>
            {/if}
            <button
                type="button"
                class="fr-action-btn"
                class:is-active={rulerEnabled}
                aria-pressed={rulerEnabled}
                aria-label="Toggle reading ruler"
                title={rulerEnabled
                    ? "Hide reading ruler (R)"
                    : "Show reading ruler (R)"}
                onclick={toggleRuler}
            >
                <span class="fr-icon-sm" use:lucide={"ruler"}></span>
            </button>
            <button
                type="button"
                class="fr-close-btn"
                aria-label="Close focus read"
                title="Close focus read (Esc)"
                onclick={onClose}
            >
                <span class="fr-icon-sm" use:lucide={"x"}></span>
            </button>
        </div>
    </header>

    <div bind:this={scrollEl} class="fr-scroll">
        {#if loadError}
            <div class="fr-status">{loadError}</div>
        {:else if !doc}
            <div class="fr-status">Opening…</div>
        {:else}
            <article
                bind:this={articleEl}
                class="fr-article"
                style={articleVars}
            >
                {#if doc.titleBlockId === null}
                    <h1 class="fr-doc-title" data-bid="title">{doc.title}</h1>
                {/if}
                {#if doc.blocks.length === 0}
                    <p class="fr-empty">This page has no readable text yet.</p>
                {:else}
                    {#each renderItems as item (item.kind === "block" ? item.block.id : item.id)}
                        {#if item.kind === "block"}
                            {@render renderBlock(item.block)}
                        {:else if item.ordered}
                            <ol>
                                {#each item.items as listItem (listItem.id)}
                                    {@render renderBlock(listItem)}
                                {/each}
                            </ol>
                        {:else}
                            <ul>
                                {#each item.items as listItem (listItem.id)}
                                    {@render renderBlock(listItem)}
                                {/each}
                            </ul>
                        {/if}
                    {/each}
                {/if}
            </article>
        {/if}
    </div>

    {#if rulerLayout}
        <div aria-hidden="true" class="fr-ruler-layer">
            {#if rulerLayout.underlineVisible}
                <div
                    class="fr-ruler-underline"
                    style:top={`${rulerLayout.underlineTop}px`}
                    style:left={`${rulerLayout.underlineLeft}px`}
                    style:width={`${rulerLayout.underlineWidth}px`}
                ></div>
            {/if}
            {#if rulerLayout.topMaskHeight > 0}
                <div
                    class="fr-ruler-mask"
                    style:top={`${rulerLayout.topMaskTop}px`}
                    style:height={`${rulerLayout.topMaskHeight}px`}
                    style:left={`${rulerLayout.maskLeft}px`}
                    style:width={`${rulerLayout.maskWidth}px`}
                ></div>
            {/if}
            {#if rulerLayout.bottomMaskHeight > 0}
                <div
                    class="fr-ruler-mask"
                    style:top={`${rulerLayout.bottomMaskTop}px`}
                    style:height={`${rulerLayout.bottomMaskHeight}px`}
                    style:left={`${rulerLayout.maskLeft}px`}
                    style:width={`${rulerLayout.maskWidth}px`}
                ></div>
            {/if}
        </div>
    {/if}
</div>

// @vitest-environment happy-dom

import { TFile } from "obsidian";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type PustakamPlugin from "src/main";
import {
    annotationsFromMarkdown,
    createAnnotation,
} from "src/reader/annotations";
import { splitFrontmatter } from "src/editor/frontmatterSplit";
import { parseMarkdownDocument } from "src/reader/markdown";
import FocusReaderModal from "src/ui/reader/FocusReaderModal.svelte";
import { parse, stringify } from "yaml";

let instance: Record<string, unknown> | null = null;
let host: HTMLDivElement | null = null;

afterEach(async () => {
    if (instance) await unmount(instance);
    instance = null;
    host?.remove();
    host = null;
    document.getSelection()?.removeAllRanges();
});

function readerFixture(
    initial = "---\ntether: true\npustakam-locked: true\n---\n\nA **useful** passage.\n\nAnother paragraph."
) {
    let content = initial;
    const listeners = new Set<(file: TFile) => void>();
    const file = Object.assign(new TFile(), {
        path: "Article.md",
        basename: "Article",
    });
    const processFrontMatter = vi.fn(
        async (
            _file: TFile,
            update: (data: Record<string, unknown>) => void
        ) => {
            const { fm, body } = splitFrontmatter(content);
            const metadata = parse(
                fm.replace(/^---\n/, "").replace(/---\n$/, "")
            ) as Record<string, unknown>;
            update(metadata);
            content = `---\n${stringify(metadata)}---\n${body}`;
            for (const listener of listeners) listener(file);
        }
    );
    const plugin = {
        app: {
            vault: {
                cachedRead: vi.fn(async () => content),
                read: vi.fn(async () => content),
                on: vi.fn((_event: string, listener: (file: TFile) => void) => {
                    listeners.add(listener);
                    return listener;
                }),
                offref: vi.fn((listener: (file: TFile) => void) =>
                    listeners.delete(listener)
                ),
            },
            fileManager: { processFrontMatter },
        },
    } as unknown as PustakamPlugin;

    const open = async () => {
        host = document.createElement("div");
        document.body.appendChild(host);
        instance = mount(FocusReaderModal, {
            target: host,
            props: { plugin, file, onClose: vi.fn() },
        });
        flushSync();
        await vi.waitFor(() =>
            expect(host!.querySelector(".fr-article")).not.toBeNull()
        );
        flushSync();
    };
    return {
        open,
        content: () => content,
        replace: (next: string) => {
            content = next;
            for (const listener of listeners) listener(file);
        },
        processFrontMatter,
    };
}

function button(text: string): HTMLButtonElement {
    const found = Array.from(
        host!.querySelectorAll<HTMLButtonElement>("button")
    ).find((el) => el.textContent?.trim() === text);
    if (!found) throw new Error(`Missing button: ${text}`);
    return found;
}

function selectText(start: number, end: number): void {
    const leaves = Array.from(
        host!.querySelectorAll<HTMLElement>(".fr-article [data-o]")
    );
    const startLeaf = leaves.find((el) => {
        const offset = Number(el.dataset["o"]);
        return (
            offset <= start && offset + (el.textContent?.length ?? 0) > start
        );
    })!;
    const endLeaf = leaves.find((el) => {
        const offset = Number(el.dataset["o"]);
        return offset < end && offset + (el.textContent?.length ?? 0) >= end;
    })!;
    const range = document.createRange();
    range.setStart(
        startLeaf.firstChild!,
        start - Number(startLeaf.dataset["o"])
    );
    range.setEnd(endLeaf.firstChild!, end - Number(endLeaf.dataset["o"]));
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    flushSync();
}

describe("Focus Read annotations", () => {
    it.each([
        ["```ts\nconst answer = 42;\n```", "answer"],
        ["| Name | Role |\n| --- | --- |\n| Ada | Reader |", "Reader"],
        ["Visit [website](https://example.com) now.", "website"],
    ])(
        "highlights text in code, tables, and links: %s",
        async (body, quote) => {
            const fixture = readerFixture(`---\ntether: true\n---\n\n${body}`);
            await fixture.open();
            const text = parseMarkdownDocument(
                fixture.content(),
                "Article"
            ).text;
            const start = text.indexOf(quote);
            selectText(start, start + quote.length);
            button("Highlight").click();
            await vi.waitFor(() =>
                expect(host!.querySelector(".fr-annotation")?.textContent).toBe(
                    quote
                )
            );
            expect(annotationsFromMarkdown(fixture.content())[0]?.quote).toBe(
                quote
            );
            if (quote === "website") {
                expect(
                    host!.querySelector(".fr-annotation")?.getAttribute("href")
                ).toBe("https://example.com/");
            }
        }
    );

    it("persists highlights and comments on a locked article, reloads them, and supports deletion", async () => {
        const fixture = readerFixture();
        const originalBody = splitFrontmatter(fixture.content()).body;
        await fixture.open();
        selectText(2, 8);
        button("Highlight").click();
        await vi.waitFor(() =>
            expect(host!.querySelector(".fr-annotation")).not.toBeNull()
        );
        expect(annotationsFromMarkdown(fixture.content())[0]?.quote).toBe(
            "useful"
        );
        expect(splitFrontmatter(fixture.content()).body).toBe(originalBody);

        host!.querySelector<HTMLButtonElement>(".fr-annotation")!.click();
        flushSync();
        const textarea = host!.querySelector("textarea")!;
        textarea.value = "Remember this point.";
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        const ruler = host!.querySelector(
            '[aria-label="Toggle reading ruler"]'
        )!;
        const rulerState = ruler.getAttribute("aria-pressed");
        const key = new KeyboardEvent("keydown", {
            key: "r",
            bubbles: true,
            cancelable: true,
        });
        textarea.dispatchEvent(key);
        expect(key.defaultPrevented).toBe(false);
        expect(ruler.getAttribute("aria-pressed")).toBe(rulerState);
        textarea
            .closest("form")!
            .dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true })
            );
        await vi.waitFor(() =>
            expect(annotationsFromMarkdown(fixture.content())[0]?.comment).toBe(
                "Remember this point."
            )
        );
        expect(fixture.content()).toContain("pustakam-locked: true");

        await unmount(instance!);
        instance = null;
        host!.remove();
        await fixture.open();
        expect(host!.querySelector(".fr-annotation")?.textContent).toBe(
            "useful"
        );
        host!.querySelector<HTMLButtonElement>(".fr-annotation")!.click();
        flushSync();
        expect(host!.querySelector("textarea")!.value).toBe(
            "Remember this point."
        );
        button("Delete annotation").click();
        await vi.waitFor(() =>
            expect(host!.querySelector(".fr-annotation")).toBeNull()
        );
        expect(annotationsFromMarkdown(fixture.content())).toEqual([]);
        expect(splitFrontmatter(fixture.content()).body).toBe(originalBody);
    });

    it("creates a comment across paragraphs, preserves scroll on metadata changes, and keeps missing anchors visible", async () => {
        const fixture = readerFixture();
        await fixture.open();
        const doc = parseMarkdownDocument(fixture.content(), "Article");
        selectText(9, doc.text.length);
        button("Comment").click();
        flushSync();
        const textarea = host!.querySelector("textarea")!;
        textarea.value = "Across paragraphs.";
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        const scroll = host!.querySelector<HTMLElement>(".fr-scroll")!;
        scroll.scrollTop = 100;
        textarea
            .closest("form")!
            .dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true })
            );
        await vi.waitFor(() =>
            expect(
                host!.querySelectorAll(".fr-annotation").length
            ).toBeGreaterThan(1)
        );
        expect(scroll.scrollTop).toBe(100);
        expect(annotationsFromMarkdown(fixture.content())[0]?.quote).toBe(
            "passage.\n\nAnother paragraph."
        );
        fixture.replace(
            fixture
                .content()
                .replace("\n\nAnother paragraph.", "\n\nReplacement text.")
        );
        await vi.waitFor(() =>
            expect(
                host!.querySelector(".fr-annotation-item small")?.textContent
            ).toContain("could not be located")
        );
        expect(annotationsFromMarkdown(fixture.content())).toHaveLength(1);
    });

    it("leaves unsupported annotation data untouched and surfaces write failures", async () => {
        const fixture = readerFixture(
            "---\ntether_annotations:\n  version: 99\n  items: []\n---\n\nArticle text."
        );
        await fixture.open();
        expect(host!.querySelector('[role="alert"]')?.textContent).toContain(
            "Unsupported"
        );
        selectText(0, 7);
        button("Highlight").click();
        flushSync();
        await vi.waitFor(() =>
            expect(
                host!.querySelector('[role="alert"]')?.textContent
            ).toContain("Unsupported")
        );
        expect(fixture.processFrontMatter).toHaveBeenCalled();
        expect(fixture.content()).toContain("version: 99");
        expect(host!.querySelector('[role="alert"]')?.textContent).toContain(
            "Unsupported"
        );
    });

    it("renders overlapping saved highlights without losing article text", async () => {
        const body = "An overlapping highlight.";
        const first = createAnnotation(body, { start: 3, end: 14 });
        const second = createAnnotation(body, { start: 10, end: 24 });
        const fixture = readerFixture(
            `---\n${stringify({
                tether_annotations: { version: 1, items: [first, second] },
            })}---\n\n${body}`
        );
        await fixture.open();
        const paragraph = host!.querySelector(".fr-article p")!;
        expect(paragraph.textContent).toBe(body);
        expect(
            paragraph.querySelectorAll(".fr-annotation").length
        ).toBeGreaterThan(1);
        host!
            .querySelector<HTMLButtonElement>(
                '[aria-label="Toggle annotations"]'
            )!
            .click();
        flushSync();
        expect(host!.querySelectorAll(".fr-annotation-item")).toHaveLength(2);
    });

    it("clears hover highlighting and skips sentence tokenization while mouse-selecting", async () => {
        const fixture = readerFixture(
            "---\ntether: true\n---\n\nFirst sentence here. Second sentence here."
        );
        await fixture.open();

        const scroll = host!.querySelector<HTMLElement>(".fr-scroll")!;
        const sentences = host!.querySelectorAll<HTMLElement>("[data-sid]");
        const firstSentence = sentences[0]!;
        const secondSentence = sentences[1]!;

        const originalElementFromPoint = document.elementFromPoint;
        let pointed: Element | null = firstSentence;
        document.elementFromPoint = vi.fn(() => pointed);

        try {
            scroll.dispatchEvent(
                new PointerEvent("pointermove", {
                    pointerType: "mouse",
                    buttons: 0,
                    clientX: 10,
                    clientY: 10,
                    bubbles: true,
                })
            );
            await vi.waitFor(() =>
                expect(firstSentence.hasAttribute("data-reading")).toBe(true)
            );
            expect(secondSentence.querySelectorAll("[data-o]").length).toBe(1);

            scroll.dispatchEvent(
                new PointerEvent("pointerdown", {
                    pointerType: "mouse",
                    button: 0,
                    buttons: 1,
                    clientX: 10,
                    clientY: 10,
                    bubbles: true,
                })
            );
            flushSync();
            expect(firstSentence.hasAttribute("data-reading")).toBe(false);

            pointed = secondSentence;
            scroll.dispatchEvent(
                new PointerEvent("pointermove", {
                    pointerType: "mouse",
                    buttons: 1,
                    clientX: 20,
                    clientY: 20,
                    bubbles: true,
                })
            );
            document.dispatchEvent(new Event("selectionchange"));
            await new Promise((resolve) => setTimeout(resolve, 30));
            flushSync();

            expect(secondSentence.hasAttribute("data-reading")).toBe(false);
            expect(secondSentence.querySelectorAll("[data-o]").length).toBe(1);

            window.dispatchEvent(
                new PointerEvent("pointerup", {
                    pointerType: "mouse",
                    button: 0,
                    buttons: 0,
                })
            );
            scroll.dispatchEvent(
                new PointerEvent("pointermove", {
                    pointerType: "mouse",
                    buttons: 0,
                    clientX: 20,
                    clientY: 20,
                    bubbles: true,
                })
            );
            await vi.waitFor(() =>
                expect(secondSentence.hasAttribute("data-reading")).toBe(true)
            );
        } finally {
            document.elementFromPoint = originalElementFromPoint;
        }
    });

    it("positions the selection toolbar near the selection and flips below when near the top", async () => {
        const fixture = readerFixture();
        await fixture.open();

        const overlay = host!.querySelector<HTMLElement>(
            ".pustakam-focus-reader"
        )!;
        const scroll = host!.querySelector<HTMLElement>(".fr-scroll")!;
        overlay.getBoundingClientRect = () => new DOMRect(0, 0, 1200, 800);
        scroll.getBoundingClientRect = () => new DOMRect(0, 44, 1200, 756);

        let selectionRect = new DOMRect(400, 320, 260, 28);
        const origGetRect = Range.prototype.getBoundingClientRect;
        Range.prototype.getBoundingClientRect = function () {
            return selectionRect;
        };

        try {
            selectText(2, 8);
            const toolbar = host!.querySelector<HTMLElement>(
                ".fr-selection-toolbar"
            )!;
            expect(toolbar).not.toBeNull();
            expect(Number.parseInt(toolbar.style.top, 10)).toBeLessThan(320);
            expect(Number.parseInt(toolbar.style.left, 10)).toBe(530);

            selectionRect = new DOMRect(400, 52, 260, 28);
            selectText(2, 8);
            expect(Number.parseInt(toolbar.style.top, 10)).toBeGreaterThan(80);

            scroll.dispatchEvent(
                new PointerEvent("pointerdown", {
                    pointerType: "mouse",
                    button: 0,
                    buttons: 1,
                    bubbles: true,
                })
            );
            flushSync();
            expect(host!.querySelector(".fr-selection-toolbar")).toBeNull();

            window.dispatchEvent(
                new PointerEvent("pointerup", {
                    pointerType: "mouse",
                    button: 0,
                    buttons: 0,
                })
            );
            flushSync();
            expect(host!.querySelector(".fr-selection-toolbar")).not.toBeNull();
        } finally {
            Range.prototype.getBoundingClientRect = origGetRect;
        }
    });
});

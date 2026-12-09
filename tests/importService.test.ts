import { TFile } from "obsidian";
import type PustakamPlugin from "src/main";
import {
    importArticleToNote,
    importManualNote,
} from "src/ingest/importService";
import * as ingest from "src/ingest/url";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.restoreAllMocks());

describe("article import locking", () => {
    it.each([undefined, false, true])(
        "preserves an existing note's lock setting (%s) for same-page imports",
        async (locked) => {
            vi.spyOn(ingest, "ingestUrl").mockResolvedValue({
                title: "Article",
                url: "https://example.com/article",
                method: "readability",
                blocks: [{ kind: "paragraph", text: "Imported body." }],
            });
            const fm: Record<string, unknown> = {};
            if (locked !== undefined) fm["pustakam-locked"] = locked;
            const file = Object.assign(new TFile(), {
                path: "Existing.md",
                basename: "Existing",
            });
            const modify = vi.fn();
            const plugin = {
                app: {
                    vault: {
                        read: vi.fn().mockResolvedValue("My existing notes."),
                        modify,
                    },
                    fileManager: {
                        processFrontMatter: vi.fn(
                            async (
                                _file: TFile,
                                update: (data: Record<string, unknown>) => void
                            ) => update(fm)
                        ),
                    },
                },
                refreshPageLeaf: vi.fn(),
                refreshSidebar: vi.fn(),
            } as unknown as PustakamPlugin;

            await importArticleToNote(plugin, "https://example.com/article", {
                placement: "same-page",
                parentFile: file,
            });
            expect(fm["pustakam-locked"]).toBe(locked);
            expect(modify).toHaveBeenCalledWith(
                file,
                expect.stringContaining("My existing notes.")
            );
            expect(modify).toHaveBeenCalledWith(
                file,
                expect.stringContaining("Imported body.")
            );
        }
    );
});

describe("manual Tether note import", () => {
    it("creates a locked Tether subpage and links it from the parent", async () => {
        const parent = Object.assign(new TFile(), {
            path: "Reading.md",
            basename: "Reading",
        });
        const child = Object.assign(new TFile(), {
            path: "Reading/Field Notes.md",
            basename: "Field Notes",
        });
        const modify = vi.fn();
        const createSubpage = vi.fn().mockResolvedValue({ child, parent });
        const plugin = {
            app: {
                vault: {
                    read: vi.fn().mockResolvedValue("Existing parent content."),
                    modify,
                },
                fileManager: {
                    generateMarkdownLink: vi
                        .fn()
                        .mockReturnValue("[[Field Notes]]"),
                },
            },
            folderNoteService: { createSubpage },
            refreshPageLeaf: vi.fn(),
            refreshSidebar: vi.fn(),
        } as unknown as PustakamPlugin;

        const result = await importManualNote(
            plugin,
            { title: "Field Notes", content: "First paragraph.\n\nSecond." },
            { placement: "subpage", parentFile: parent }
        );

        expect(result?.file).toBe(child);
        expect(createSubpage).toHaveBeenCalledWith(parent, "Field Notes");
        expect(modify).toHaveBeenCalledWith(
            child,
            expect.stringContaining("tether: true")
        );
        expect(modify).toHaveBeenCalledWith(
            child,
            expect.stringContaining("pustakam-locked: true")
        );
        expect(modify).toHaveBeenCalledWith(
            parent,
            "Existing parent content.\n\n[[Field Notes]]\n"
        );
    });

    it("creates a locked root page when placement is root", async () => {
        const created = Object.assign(new TFile(), {
            path: "Quick Note.md",
            basename: "Quick Note",
        });
        const modify = vi.fn();
        const createPage = vi.fn().mockResolvedValue(created);
        const plugin = {
            app: { vault: { modify } },
            folderNoteService: { createPage },
            refreshSidebar: vi.fn(),
        } as unknown as PustakamPlugin;

        const result = await importManualNote(
            plugin,
            { content: "Quick Note\n\nBody text." },
            { placement: "root", parentFile: null }
        );

        expect(result?.file).toBe(created);
        expect(createPage).toHaveBeenCalledWith("", "Quick Note");
        expect(modify).toHaveBeenCalledWith(
            created,
            expect.stringContaining("pustakam-locked: true")
        );
    });

    it("appends to the same page and preserves its existing lock state", async () => {
        const fm: Record<string, unknown> = { "pustakam-locked": false };
        const file = Object.assign(new TFile(), {
            path: "Notes.md",
            basename: "Notes",
        });
        const modify = vi.fn();
        const plugin = {
            app: {
                vault: {
                    read: vi.fn().mockResolvedValue("Existing text."),
                    modify,
                },
                fileManager: {
                    processFrontMatter: vi.fn(
                        async (
                            _file: TFile,
                            update: (data: Record<string, unknown>) => void
                        ) => update(fm)
                    ),
                },
            },
            refreshPageLeaf: vi.fn(),
            refreshSidebar: vi.fn(),
        } as unknown as PustakamPlugin;

        await importManualNote(
            plugin,
            { title: "Extra Section", content: "Appended markdown." },
            { placement: "same-page", parentFile: file }
        );

        expect(fm.tether).toBe(true);
        expect(fm["pustakam-locked"]).toBe(false);
        expect(modify).toHaveBeenCalledWith(
            file,
            "Existing text.\n\n# Extra Section\n\nAppended markdown.\n"
        );
    });

    it("rejects empty manual note content", async () => {
        const plugin = {} as unknown as PustakamPlugin;
        await expect(
            importManualNote(
                plugin,
                { title: "Empty", content: "---\ntitle: Only FM\n---\n   " },
                { placement: "root" }
            )
        ).rejects.toThrow(/Enter some Markdown or plain text/);
    });
});

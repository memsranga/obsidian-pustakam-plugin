import { TFile } from "obsidian";
import type PustakamPlugin from "src/main";
import { importArticleToNote } from "src/ingest/importService";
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

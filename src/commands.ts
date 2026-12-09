import { TFile } from "obsidian";
import { FRONTMATTER_KEYS } from "src/constants";
import type PustakamPlugin from "src/main";
import { parsePageMetaFromFrontmatter } from "src/page/pageMetadata";
import type { PageFont } from "src/types";

const FONT_CYCLE: PageFont[] = ["default", "serif", "mono"];

export function registerPustakamCommands(plugin: PustakamPlugin): void {
    plugin.addCommand({
        id: "open-quick-find",
        name: "Quick find (search pages and databases)",
        callback: () => plugin.openQuickFind(),
    });

    plugin.addCommand({
        id: "open-sidebar",
        name: "Focus sidebar",
        callback: () => {
            void plugin.activateSidebarView();
        },
    });

    plugin.addCommand({
        id: "new-page",
        name: "Create new page",
        callback: async () => {
            const file = await plugin.folderNoteService.createPage(
                "",
                "Untitled"
            );
            plugin.refreshSidebar();
            await plugin.openPath(file.path);
        },
    });

    plugin.addCommand({
        id: "new-subpage",
        name: "Create subpage inside active page",
        callback: async () => {
            const active = plugin.app.workspace.getActiveFile();
            const { child } = await plugin.folderNoteService.createSubpage(
                active,
                "Untitled"
            );
            plugin.refreshSidebar();
            await plugin.openPath(child.path);
        },
    });

    plugin.addCommand({
        id: "new-database",
        name: "Create new database (.base)",
        callback: async () => {
            const active = plugin.app.workspace.getActiveFile();
            const parentFolder =
                active?.parent && !active.parent.isRoot()
                    ? active.parent.path
                    : "";
            const baseFile = await plugin.folderNoteService.createDatabase(
                parentFolder,
                "Untitled Database"
            );
            plugin.refreshSidebar();
            await plugin.openPath(baseFile.path);
        },
    });

    plugin.addCommand({
        id: "toggle-full-width",
        name: "Toggle full width for current page",
        checkCallback: (checking) => {
            const file = plugin.app.workspace.getActiveFile();
            if (!(file instanceof TFile) || file.extension !== "md") {
                return false;
            }
            if (!checking) {
                void mutatePageMeta(plugin, file, (fm, current) => {
                    const next = !(
                        current.fullWidth ?? plugin.settings.defaultFullWidth
                    );
                    fm[FRONTMATTER_KEYS.fullWidth] = next;
                });
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "toggle-small-text",
        name: "Toggle small text for current page",
        checkCallback: (checking) => {
            const file = plugin.app.workspace.getActiveFile();
            if (!(file instanceof TFile) || file.extension !== "md") {
                return false;
            }
            if (!checking) {
                void mutatePageMeta(plugin, file, (fm, current) => {
                    const next = !(
                        current.smallText ?? plugin.settings.defaultSmallText
                    );
                    fm[FRONTMATTER_KEYS.smallText] = next;
                });
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "cycle-page-font",
        name: "Cycle page font (default / serif / mono)",
        checkCallback: (checking) => {
            const file = plugin.app.workspace.getActiveFile();
            if (!(file instanceof TFile) || file.extension !== "md") {
                return false;
            }
            if (!checking) {
                void mutatePageMeta(plugin, file, (fm, current) => {
                    const font = current.font ?? plugin.settings.defaultFont;
                    const idx = FONT_CYCLE.indexOf(font);
                    fm[FRONTMATTER_KEYS.font] =
                        FONT_CYCLE[(idx + 1) % FONT_CYCLE.length] ?? "default";
                });
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "toggle-favorite",
        name: "Toggle favorite for active page",
        checkCallback: (checking) => {
            const file = plugin.app.workspace.getActiveFile();
            if (!file) return false;
            if (!checking) {
                void plugin.toggleFavorite(file.path);
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "open-side-peek",
        name: "Open active page in side peek drawer",
        checkCallback: (checking) => {
            if (!plugin.supportsPeekDrawers()) return false;
            const file = plugin.app.workspace.getActiveFile();
            if (!(file instanceof TFile) || file.extension !== "md") {
                return false;
            }
            if (!checking) {
                void plugin.sidePeekManager.openFile(file, "side");
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "open-center-peek",
        name: "Open active page in center peek modal",
        checkCallback: (checking) => {
            if (!plugin.supportsPeekDrawers()) return false;
            const file = plugin.app.workspace.getActiveFile();
            if (!(file instanceof TFile) || file.extension !== "md") {
                return false;
            }
            if (!checking) {
                void plugin.sidePeekManager.openFile(file, "center");
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "open-split-tab",
        name: "Open active page in split tab",
        checkCallback: (checking) => {
            const file = plugin.app.workspace.getActiveFile();
            if (!(file instanceof TFile)) {
                return false;
            }
            if (!checking) {
                void plugin.sidePeekManager.openFile(file, "split");
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "open-focus-read",
        name: "Open focus read for active page",
        checkCallback: (checking) => {
            if (!plugin.settings.enableTether) return false;
            const file = plugin.app.workspace.getActiveFile();
            if (!(file instanceof TFile) || file.extension !== "md") {
                return false;
            }
            if (!checking) {
                plugin.focusReaderManager.openFile(
                    file,
                    plugin.app.workspace.getMostRecentLeaf()
                );
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "import-article",
        name: "Import article from URL",
        checkCallback: (checking) => {
            if (!plugin.settings.enableTether) return false;
            if (!checking) {
                plugin.openImportArticle();
            }
            return true;
        },
    });

    plugin.addCommand({
        id: "add-manual-tether-note",
        name: "Add manual Tether note",
        checkCallback: (checking) => {
            if (!plugin.settings.enableTether) return false;
            if (!checking) {
                plugin.openImportArticle({ initialMode: "manual" });
            }
            return true;
        },
    });
}

async function mutatePageMeta(
    plugin: PustakamPlugin,
    file: TFile,
    mutator: (
        fm: Record<string, unknown>,
        current: ReturnType<typeof parsePageMetaFromFrontmatter>
    ) => void
): Promise<void> {
    const cache = plugin.app.metadataCache.getFileCache(file);
    const current = parsePageMetaFromFrontmatter(
        cache?.frontmatter,
        file.basename
    );
    await plugin.app.fileManager.processFrontMatter(
        file,
        (fm: Record<string, unknown>) => {
            mutator(fm, current);
        }
    );
    plugin.refreshPageLeaf(file);
}

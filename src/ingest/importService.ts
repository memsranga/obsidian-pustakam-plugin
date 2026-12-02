import type { App, TFile } from "obsidian";
import { FRONTMATTER_KEYS, TETHER_DEFAULT_ICON } from "src/constants";
import type PustakamPlugin from "src/main";
import {
    appendBodyToMarkdown,
    appendLinkToMarkdown,
    articleBodyToMarkdown,
    articleToMarkdown,
    normalizeSourceUrl,
    safeNoteTitle,
} from "./toMarkdown";
import type { ImportedArticle } from "./types";
import { ingestUrl } from "./url";

export type ImportPlacement = "same-page" | "subpage" | "root";

export function findExistingBySource(
    app: App,
    rawUrl: string,
    excludePath?: string
): TFile | null {
    const target = normalizeSourceUrl(rawUrl);
    if (!target) return null;
    for (const file of app.vault.getMarkdownFiles()) {
        if (excludePath && file.path === excludePath) continue;
        const fm = app.metadataCache.getFileCache(file)?.frontmatter;
        if (
            fm &&
            typeof fm.source === "string" &&
            normalizeSourceUrl(fm.source) === target
        ) {
            return file;
        }
    }
    return null;
}

export async function importArticleToNote(
    plugin: PustakamPlugin,
    url: string,
    options: {
        placement: ImportPlacement;
        parentFile?: TFile | null;
        onStatus?: (message: string) => void;
        isCancelled?: () => boolean;
    }
): Promise<{ file: TFile; article: ImportedArticle } | null> {
    const article = await ingestUrl(url, {
        ...(options.onStatus && { onStatus: options.onStatus }),
    });
    if (options.isCancelled?.()) return null;

    if (options.placement === "same-page" && options.parentFile) {
        options.onStatus?.("Updating note…");
        const target = options.parentFile;
        const existing = await plugin.app.vault.read(target);
        if (options.isCancelled?.()) return null;
        const includeTitle =
            safeNoteTitle(article.title).toLowerCase() !==
            target.basename.trim().toLowerCase();
        const body = articleBodyToMarkdown(article, includeTitle);
        const nextContent = appendBodyToMarkdown(existing, body);
        await plugin.app.vault.modify(target, nextContent);
        await plugin.app.fileManager.processFrontMatter(
            target,
            (fm: Record<string, unknown>) => {
                fm[FRONTMATTER_KEYS.tether] = true;
                if (!fm[FRONTMATTER_KEYS.icon]) {
                    fm[FRONTMATTER_KEYS.icon] = TETHER_DEFAULT_ICON;
                }
                if (!fm.source) fm.source = article.url;
                if (article.byline && !fm.author) fm.author = article.byline;
                if (article.siteName && !fm.site) fm.site = article.siteName;
                if (!fm.imported_at) {
                    fm.imported_at = new Date().toISOString();
                }
            }
        );
        plugin.refreshPageLeaf(target);
        plugin.refreshSidebar();
        return { file: target, article };
    }

    options.onStatus?.("Creating note…");
    const fileTitle = safeNoteTitle(article.title);
    const markdown = articleToMarkdown(article);

    let created: TFile;
    if (options.placement === "subpage" && options.parentFile) {
        const { child, parent } = await plugin.folderNoteService.createSubpage(
            options.parentFile,
            fileTitle
        );
        const targetParent = parent ?? options.parentFile;
        created = child;
        await plugin.app.vault.modify(created, markdown);
        const link = plugin.app.fileManager.generateMarkdownLink(
            created,
            targetParent.path
        );
        const parentContent = await plugin.app.vault.read(targetParent);
        await plugin.app.vault.modify(
            targetParent,
            appendLinkToMarkdown(parentContent, link)
        );
        plugin.refreshPageLeaf(targetParent);
    } else {
        created = await plugin.folderNoteService.createPage("", fileTitle);
        await plugin.app.vault.modify(created, markdown);
    }

    plugin.refreshSidebar();
    return { file: created, article };
}

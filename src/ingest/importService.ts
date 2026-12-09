import type { App, TFile } from "obsidian";
import { FRONTMATTER_KEYS, TETHER_DEFAULT_ICON } from "src/constants";
import type PustakamPlugin from "src/main";
import {
    appendBodyToMarkdown,
    appendLinkToMarkdown,
    articleBodyToMarkdown,
    articleToMarkdown,
    manualNoteBodyToMarkdown,
    manualNoteToMarkdown,
    normalizeSourceUrl,
    prepareManualNote,
    safeNoteTitle,
} from "./toMarkdown";
import type { ImportedArticle } from "./types";
import { IngestError, ingestUrl } from "./url";

export type ImportPlacement = "same-page" | "subpage" | "root";
export type ImportMode = "url" | "manual";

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

async function writeTetherNote(
    plugin: PustakamPlugin,
    options: {
        placement: ImportPlacement;
        parentFile?: TFile | null;
        fileTitle: string;
        newPageMarkdown: string;
        samePageBody: (target: TFile) => string;
        updateSamePageFrontmatter?: (fm: Record<string, unknown>) => void;
        onStatus?: (message: string) => void;
        isCancelled?: () => boolean;
    }
): Promise<TFile | null> {
    if (options.placement === "same-page" && options.parentFile) {
        options.onStatus?.("Updating note…");
        const target = options.parentFile;
        const existing = await plugin.app.vault.read(target);
        if (options.isCancelled?.()) return null;
        const nextContent = appendBodyToMarkdown(
            existing,
            options.samePageBody(target)
        );
        await plugin.app.vault.modify(target, nextContent);
        await plugin.app.fileManager.processFrontMatter(
            target,
            (fm: Record<string, unknown>) => {
                fm[FRONTMATTER_KEYS.tether] = true;
                if (!fm[FRONTMATTER_KEYS.icon]) {
                    fm[FRONTMATTER_KEYS.icon] = TETHER_DEFAULT_ICON;
                }
                if (!fm.imported_at) {
                    fm.imported_at = new Date().toISOString();
                }
                options.updateSamePageFrontmatter?.(fm);
            }
        );
        plugin.refreshPageLeaf(target);
        plugin.refreshSidebar();
        return target;
    }

    options.onStatus?.("Creating note…");
    let created: TFile;
    if (options.placement === "subpage" && options.parentFile) {
        const { child, parent } = await plugin.folderNoteService.createSubpage(
            options.parentFile,
            options.fileTitle
        );
        const targetParent = parent ?? options.parentFile;
        created = child;
        await plugin.app.vault.modify(created, options.newPageMarkdown);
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
        created = await plugin.folderNoteService.createPage(
            "",
            options.fileTitle
        );
        await plugin.app.vault.modify(created, options.newPageMarkdown);
    }

    plugin.refreshSidebar();
    return created;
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

    const file = await writeTetherNote(plugin, {
        placement: options.placement,
        parentFile: options.parentFile,
        fileTitle: safeNoteTitle(article.title),
        newPageMarkdown: articleToMarkdown(article),
        samePageBody: (target) => {
            const includeTitle =
                safeNoteTitle(article.title).toLowerCase() !==
                target.basename.trim().toLowerCase();
            return articleBodyToMarkdown(article, includeTitle);
        },
        updateSamePageFrontmatter: (fm) => {
            if (!fm.source) fm.source = article.url;
            if (article.byline && !fm.author) fm.author = article.byline;
            if (article.siteName && !fm.site) fm.site = article.siteName;
        },
        ...(options.onStatus && { onStatus: options.onStatus }),
        ...(options.isCancelled && { isCancelled: options.isCancelled }),
    });
    if (!file) return null;
    return { file, article };
}

export async function importManualNote(
    plugin: PustakamPlugin,
    input: { title?: string; content: string },
    options: {
        placement: ImportPlacement;
        parentFile?: TFile | null;
        onStatus?: (message: string) => void;
        isCancelled?: () => boolean;
    }
): Promise<{ file: TFile } | null> {
    const prepared = prepareManualNote(input);
    if (!prepared.body) {
        throw new IngestError("Enter some Markdown or plain text to save.");
    }
    const { fileTitle, markdown } = manualNoteToMarkdown(input);
    const file = await writeTetherNote(plugin, {
        placement: options.placement,
        parentFile: options.parentFile,
        fileTitle,
        newPageMarkdown: markdown,
        samePageBody: (target) => {
            const includeHeading =
                prepared.explicitTitle !== "" &&
                safeNoteTitle(prepared.explicitTitle).toLowerCase() !==
                    target.basename.trim().toLowerCase()
                    ? prepared.explicitTitle
                    : "";
            return manualNoteBodyToMarkdown(prepared.body, includeHeading);
        },
        ...(options.onStatus && { onStatus: options.onStatus }),
        ...(options.isCancelled && { isCancelled: options.isCancelled }),
    });
    if (!file) return null;
    return { file };
}

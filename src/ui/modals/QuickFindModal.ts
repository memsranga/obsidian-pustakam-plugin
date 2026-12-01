import { FuzzySuggestModal, setIcon, TFile, type FuzzyMatch } from "obsidian";
import type PustakamPlugin from "src/main";
import {
    parsePageMetaFromFrontmatter,
    splitLeadingEmoji,
} from "src/page/pageMetadata";
import type { PageIcon } from "src/types";

interface QuickFindItem {
    file: TFile;
    title: string;
    pathLabel: string;
    icon?: PageIcon;
    isDatabase: boolean;
    isRecent: boolean;
}

export class QuickFindModal extends FuzzySuggestModal<QuickFindItem> {
    constructor(private plugin: PustakamPlugin) {
        super(plugin.app);
        this.modalEl.addClass("pustakam-quick-find-modal");
        this.setPlaceholder("Search pages and databases...");
        this.setInstructions([
            { command: "↑↓", purpose: "navigate" },
            { command: "↵", purpose: "open" },
            { command: "⌘↵", purpose: "new tab" },
            { command: "esc", purpose: "close" },
        ]);
    }

    getItems(): QuickFindItem[] {
        const recentIndex = new Map<string, number>();
        this.plugin.settings.recentPaths.forEach((p, idx) =>
            recentIndex.set(p, idx)
        );
        const hidden = new Set([
            ...this.plugin.settings.hiddenFolders,
            this.app.vault.configDir,
        ]);

        const items: QuickFindItem[] = [];
        for (const file of this.app.vault.getFiles()) {
            if (file.extension !== "md" && file.extension !== "base") continue;
            if (file.path.split("/").some((seg) => hidden.has(seg))) continue;

            const cache = this.app.metadataCache.getFileCache(file);
            const fm = cache?.frontmatter;
            const meta =
                file.extension === "md"
                    ? parsePageMetaFromFrontmatter(fm, file.basename)
                    : {};
            const split = splitLeadingEmoji(file.basename);
            const icon =
                meta.icon ??
                (split.emoji
                    ? { kind: "emoji", value: split.emoji }
                    : undefined);

            const parentDir =
                file.parent && !file.parent.isRoot() ? file.parent.path : "";
            items.push({
                file,
                title: split.title,
                pathLabel: parentDir || "Workspace",
                icon,
                isDatabase: file.extension === "base",
                isRecent: recentIndex.has(file.path),
            });
        }

        items.sort((a, b) => {
            const ra = recentIndex.get(a.file.path);
            const rb = recentIndex.get(b.file.path);
            if (ra !== undefined && rb !== undefined) return ra - rb;
            if (ra !== undefined) return -1;
            if (rb !== undefined) return 1;
            return b.file.stat.mtime - a.file.stat.mtime;
        });

        return items;
    }

    getItemText(item: QuickFindItem): string {
        return `${item.title} ${item.pathLabel}`;
    }

    renderSuggestion(match: FuzzyMatch<QuickFindItem>, el: HTMLElement): void {
        const item = match.item;
        el.empty();
        const row = el.createDiv({ cls: "pustakam-qf-row" });

        const iconEl = row.createSpan({ cls: "pustakam-qf-icon" });
        if (item.icon?.kind === "emoji") {
            iconEl.setText(item.icon.value);
        } else if (item.icon?.kind === "lucide") {
            setIcon(iconEl, item.icon.value);
        } else {
            setIcon(iconEl, item.isDatabase ? "table-2" : "file-text");
        }

        const main = row.createDiv({ cls: "pustakam-qf-main" });
        main.createDiv({ cls: "pustakam-qf-title", text: item.title });
        main.createDiv({ cls: "pustakam-qf-path", text: item.pathLabel });

        if (item.isDatabase) {
            row.createSpan({ cls: "pustakam-qf-badge", text: "Database" });
        } else if (item.isRecent) {
            row.createSpan({ cls: "pustakam-qf-badge", text: "Recent" });
        }
    }

    onChooseItem(item: QuickFindItem, evt: MouseEvent | KeyboardEvent): void {
        void this.plugin.openPath(item.file.path, evt.metaKey || evt.ctrlKey);
    }
}

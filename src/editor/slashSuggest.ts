import {
    EditorSuggest,
    FuzzySuggestModal,
    setIcon,
    TFile,
    type Editor,
    type EditorPosition,
    type EditorSuggestContext,
    type EditorSuggestTriggerInfo,
} from "obsidian";
import { filterSlashCommands } from "src/editor/slashCommands";
import type PustakamPlugin from "src/main";
import type { SlashCommandItem } from "src/types";

class DatabasePickerModal extends FuzzySuggestModal<TFile> {
    constructor(
        private plugin: PustakamPlugin,
        private onPick: (file: TFile) => void
    ) {
        super(plugin.app);
        this.setPlaceholder("Choose a database (.base) to embed...");
    }

    getItems(): TFile[] {
        return this.app.vault
            .getFiles()
            .filter((f) => f.extension === "base")
            .sort((a, b) => a.basename.localeCompare(b.basename));
    }

    getItemText(item: TFile): string {
        return item.path;
    }

    onChooseItem(item: TFile): void {
        this.onPick(item);
    }
}

export class PustakamSlashSuggest extends EditorSuggest<SlashCommandItem> {
    private lastRenderedCategory: string | null = null;

    constructor(private plugin: PustakamPlugin) {
        super(plugin.app);
        this.setInstructions([{ command: "esc", purpose: "Close menu" }]);
    }

    onTrigger(
        cursor: EditorPosition,
        editor: Editor,
        _file: TFile | null
    ): EditorSuggestTriggerInfo | null {
        if (!this.plugin.settings.enableSlashCommands) return null;
        const line = editor.getLine(cursor.line);
        const before = line.slice(0, cursor.ch);
        const match = /(?:^|\s)\/([^\s/]*)$/.exec(before);
        if (!match) return null;

        const query = match[1] ?? "";
        const slashPos = before.lastIndexOf("/");
        if (slashPos < 0) return null;

        return {
            start: { line: cursor.line, ch: slashPos },
            end: cursor,
            query,
        };
    }

    getSuggestions(context: EditorSuggestContext): SlashCommandItem[] {
        this.lastRenderedCategory = null;
        return filterSlashCommands(context.query);
    }

    renderSuggestion(item: SlashCommandItem, el: HTMLElement): void {
        el.empty();
        el.addClass("pustakam-slash-option");
        el.parentElement?.parentElement?.addClass("pustakam-slash-menu");
        el.parentElement?.addClass("pustakam-slash-list");

        if (
            !this.context?.query &&
            item.category !== this.lastRenderedCategory
        ) {
            this.lastRenderedCategory = item.category;
            el.createDiv({
                cls: "pustakam-slash-category",
                text: item.category,
            });
        }

        const row = el.createDiv({ cls: "pustakam-slash-item" });
        const iconEl = row.createSpan({ cls: "pustakam-slash-icon" });
        setIcon(iconEl, item.icon);

        row.createSpan({ cls: "pustakam-slash-title", text: item.title });

        if (item.shortcut) {
            row.createSpan({
                cls: "pustakam-slash-shortcut",
                text: item.shortcut,
            });
        }
    }

    selectSuggestion(item: SlashCommandItem): void {
        const ctx = this.context;
        if (!ctx) return;

        const { editor, start, end, file } = ctx;
        const action = item.action;

        switch (action.kind) {
            case "insert": {
                editor.replaceRange(action.template, start, end);
                if (action.cursorOffset !== undefined) {
                    const textBeforeOffset = action.template.slice(
                        0,
                        action.cursorOffset
                    );
                    const lines = textBeforeOffset.split("\n");
                    const nextLine = start.line + lines.length - 1;
                    const nextCh =
                        lines.length === 1
                            ? start.ch + (lines[0]?.length ?? 0)
                            : (lines[lines.length - 1]?.length ?? 0);
                    editor.setCursor({ line: nextLine, ch: nextCh });
                }
                break;
            }
            case "insert-date": {
                const date = new Date();
                date.setDate(date.getDate() + action.offsetDays);
                const iso = date.toISOString().slice(0, 10);
                editor.replaceRange(iso, start, end);
                break;
            }
            case "create-subpage": {
                editor.replaceRange("", start, end);
                void this.handleCreateSubpage(editor, start, file);
                break;
            }
            case "create-database": {
                editor.replaceRange("", start, end);
                void this.handleCreateDatabase(editor, start, file);
                break;
            }
            case "embed-database": {
                editor.replaceRange("", start, end);
                new DatabasePickerModal(this.plugin, (baseFile) => {
                    const block = `\`\`\`pustakam-db\n${baseFile.path}\n\`\`\`\n`;
                    editor.replaceRange(block, start, start);
                }).open();
                break;
            }
        }
        this.close();
    }

    private async handleCreateSubpage(
        editor: Editor,
        pos: EditorPosition,
        activeFile: TFile | null
    ): Promise<void> {
        const { child } = await this.plugin.folderNoteService.createSubpage(
            activeFile,
            "Untitled"
        );
        editor.replaceRange(`[[${child.basename}]]\n`, pos, pos);
        this.plugin.refreshSidebar();
        await this.plugin.openPath(child.path);
    }

    private async handleCreateDatabase(
        editor: Editor,
        pos: EditorPosition,
        activeFile: TFile | null
    ): Promise<void> {
        const parentFolder =
            activeFile?.parent && !activeFile.parent.isRoot()
                ? activeFile.parent.path
                : "";
        const baseFile = await this.plugin.folderNoteService.createDatabase(
            parentFolder,
            "Untitled Database"
        );
        editor.replaceRange(
            `\`\`\`pustakam-db\n${baseFile.path}\n\`\`\`\n`,
            pos,
            pos
        );
        this.plugin.refreshSidebar();
    }
}

import { normalizePath, TFile, TFolder } from "obsidian";
import type { App } from "obsidian";
import {
    rewriteBaseReferences,
    serializeBaseContent,
} from "src/database/baseParser";
import {
    buildBreadcrumbsForPath,
    buildPageTree,
    findNodeByFilePath,
} from "src/nesting/treeBuilder";
import { parsePageMetaFromFrontmatter } from "src/page/pageMetadata";
import type {
    BreadcrumbItem,
    PageIcon,
    PageTreeNode,
    ParsedBaseFile,
    PustakamSettings,
    TreeSourceFile,
    TreeSourceFolder,
} from "src/types";

export class FolderNoteService {
    private pendingDatabaseRowPaths = new Set<string>();

    constructor(
        private app: App,
        private getSettings: () => PustakamSettings
    ) {}

    private extractFileSource(file: TFile): TreeSourceFile {
        const cache = this.app.metadataCache.getFileCache(file);
        const fm = cache?.frontmatter;
        let icon: PageIcon | undefined;
        let isDatabaseRow = false;

        if (file.extension === "md") {
            const meta = parsePageMetaFromFrontmatter(fm, file.basename);
            icon = meta.icon;
            if (fm && typeof fm.base === "string" && fm.base.trim() !== "") {
                isDatabaseRow = true;
                this.pendingDatabaseRowPaths.delete(file.path);
            } else if (!cache && this.pendingDatabaseRowPaths.has(file.path)) {
                isDatabaseRow = true;
            } else if (cache) {
                this.pendingDatabaseRowPaths.delete(file.path);
            }
        }
        return {
            path: file.path,
            basename: file.basename,
            extension: file.extension,
            icon,
            isDatabaseRow,
        };
    }

    buildVaultTree(): PageTreeNode[] {
        const settings = this.getSettings();
        const folders: TreeSourceFolder[] = [];
        const files: TreeSourceFile[] = [];

        for (const item of this.app.vault.getAllLoadedFiles()) {
            if (item instanceof TFolder) {
                if (!item.isRoot()) {
                    folders.push({ path: item.path, name: item.name });
                }
            } else if (item instanceof TFile) {
                if (item.extension === "md" || item.extension === "base") {
                    files.push(this.extractFileSource(item));
                }
            }
        }

        return buildPageTree(folders, files, {
            collapseFolderNotes: settings.collapseFolderNotes,
            showDatabaseRowsInSidebar: settings.showDatabaseRowsInSidebar,
            favorites: new Set(settings.favorites),
            hiddenFolders: new Set([
                ...settings.hiddenFolders,
                this.app.vault.configDir,
            ]),
        });
    }

    getBreadcrumbs(file: TFile): BreadcrumbItem[] {
        const settings = this.getSettings();
        const lookup = new Map<string, TreeSourceFile>();
        for (const item of this.app.vault.getFiles()) {
            if (item.extension === "md" || item.extension === "base") {
                lookup.set(item.path, this.extractFileSource(item));
            }
        }
        return buildBreadcrumbsForPath(
            file.path,
            lookup,
            settings.collapseFolderNotes
        );
    }

    isFolderNote(file: TFile): boolean {
        const parent = file.parent;
        if (!parent || parent.isRoot()) return false;
        return parent.name === file.basename;
    }

    getChildPages(file: TFile): {
        file: TFile;
        title: string;
        icon?: PageIcon;
        kind: "page" | "database";
    }[] {
        if (!this.isFolderNote(file) || !file.parent) return [];
        const folder = file.parent;
        const hidden = new Set([
            ...this.getSettings().hiddenFolders,
            this.app.vault.configDir,
        ]);
        const results: {
            file: TFile;
            title: string;
            icon?: PageIcon;
            kind: "page" | "database";
        }[] = [];

        for (const child of folder.children) {
            if (child instanceof TFile) {
                if (child.path === file.path) continue;
                if (child.extension !== "md" && child.extension !== "base") {
                    continue;
                }
                const src = this.extractFileSource(child);
                results.push({
                    file: child,
                    title: child.basename,
                    icon: src.icon,
                    kind: child.extension === "base" ? "database" : "page",
                });
            } else if (child instanceof TFolder) {
                if (hidden.has(child.name)) continue;
                const backingBase = this.app.vault.getAbstractFileByPath(
                    normalizePath(`${child.path}/${child.name}.base`)
                );
                const backingNote = this.app.vault.getAbstractFileByPath(
                    normalizePath(`${child.path}/${child.name}.md`)
                );
                const backing =
                    backingBase instanceof TFile
                        ? backingBase
                        : backingNote instanceof TFile
                          ? backingNote
                          : null;
                if (backing) {
                    const src = this.extractFileSource(backing);
                    results.push({
                        file: backing,
                        title: backing.basename,
                        icon: src.icon,
                        kind:
                            backing.extension === "base" ? "database" : "page",
                    });
                }
            }
        }

        results.sort((a, b) => a.title.localeCompare(b.title));
        return results;
    }

    private uniquePath(
        folderPath: string,
        baseName: string,
        ext: string
    ): string {
        const prefix = folderPath ? `${folderPath}/` : "";
        let candidate = normalizePath(`${prefix}${baseName}.${ext}`);
        let counter = 1;
        while (this.app.vault.getAbstractFileByPath(candidate)) {
            candidate = normalizePath(`${prefix}${baseName} ${counter}.${ext}`);
            counter++;
        }
        return candidate;
    }

    private uniqueFolderPath(parentFolderPath: string, name: string): string {
        const prefix = parentFolderPath ? `${parentFolderPath}/` : "";
        let candidate = normalizePath(`${prefix}${name}`);
        let counter = 1;
        while (this.app.vault.getAbstractFileByPath(candidate)) {
            candidate = normalizePath(`${prefix}${name} ${counter}`);
            counter++;
        }
        return candidate;
    }

    private async ensureFolder(folderPath: string): Promise<void> {
        if (!folderPath) return;
        const normalized = normalizePath(folderPath);
        if (!this.app.vault.getAbstractFileByPath(normalized)) {
            await this.app.vault.createFolder(normalized);
        }
    }

    async createPage(
        parentFolderPath = "",
        title = "Untitled"
    ): Promise<TFile> {
        if (parentFolderPath) {
            await this.ensureFolder(parentFolderPath);
        }
        const safeTitle =
            title.replace(/[\\/:*?"<>|]/g, "").trim() || "Untitled";
        const path = this.uniquePath(parentFolderPath, safeTitle, "md");
        return await this.app.vault.create(path, "");
    }

    async promoteToFolderNote(file: TFile): Promise<TFile> {
        if (this.isFolderNote(file)) return file;
        const parentPath =
            file.parent && !file.parent.isRoot() ? file.parent.path : "";
        const targetFolder = normalizePath(
            parentPath ? `${parentPath}/${file.basename}` : file.basename
        );
        await this.ensureFolder(targetFolder);
        const newPath = normalizePath(`${targetFolder}/${file.name}`);
        await this.app.fileManager.renameFile(file, newPath);
        const moved = this.app.vault.getAbstractFileByPath(newPath);
        return moved instanceof TFile ? moved : file;
    }

    async createSubpage(
        target: TFile | TFolder | null,
        title = "Untitled"
    ): Promise<{ child: TFile; parentFolderPath: string; parent?: TFile }> {
        if (!target) {
            const child = await this.createPage("", title);
            return { child, parentFolderPath: "" };
        }
        if (target instanceof TFolder) {
            const child = await this.createPage(target.path, title);
            return { child, parentFolderPath: target.path };
        }
        if (target.extension === "base") {
            const folderPath =
                target.parent && !target.parent.isRoot()
                    ? target.parent.path
                    : "";
            const child = await this.createPage(folderPath, title);
            this.pendingDatabaseRowPaths.add(child.path);
            await this.app.fileManager.processFrontMatter(
                child,
                (fm: Record<string, unknown>) => {
                    fm.base = `[[${target.name}]]`;
                }
            );
            return { child, parentFolderPath: folderPath, parent: target };
        }

        const promoted = await this.promoteToFolderNote(target);
        const folderPath =
            promoted.parent && !promoted.parent.isRoot()
                ? promoted.parent.path
                : "";
        const child = await this.createPage(folderPath, title);
        return { child, parentFolderPath: folderPath, parent: promoted };
    }

    async createDatabase(
        parentFolderPath = "",
        name = "Untitled Database"
    ): Promise<TFile> {
        const cleanName =
            name.replace(/[\\/:*?"<>|]/g, "").trim() || "Untitled Database";
        const dbFolder = this.uniqueFolderPath(parentFolderPath, cleanName);
        await this.ensureFolder(dbFolder);
        const folderBaseName = dbFolder.split("/").pop() ?? cleanName;
        const basePath = normalizePath(`${dbFolder}/${folderBaseName}.base`);

        const starter: ParsedBaseFile = {
            sourceRule: { kind: "base-link", target: `${folderBaseName}.base` },
            properties: {
                "file.name": {
                    key: "file.name",
                    displayName: "Name",
                    type: "title",
                    optionColors: {},
                },
                Status: {
                    key: "Status",
                    displayName: "Status",
                    type: "select",
                    optionColors: {
                        "Not started": "gray",
                        "In progress": "blue",
                        Done: "green",
                    },
                },
                Tags: {
                    key: "Tags",
                    displayName: "Tags",
                    type: "multi_select",
                    optionColors: {},
                },
                Date: {
                    key: "Date",
                    displayName: "Date",
                    type: "date",
                    optionColors: {},
                },
            },
            views: [
                {
                    id: "view-1",
                    type: "table",
                    name: "Table View",
                    order: ["file.name", "Status", "Tags", "Date"],
                    hiddenProperties: [],
                    sort: [],
                    columnSize: { "file.name": 280 },
                    cardSize: "medium",
                    cardPreview: "content",
                    filter: { conjunction: "and", rules: [] },
                },
                {
                    id: "view-2",
                    type: "board",
                    name: "Board",
                    order: ["file.name", "Status", "Tags", "Date"],
                    hiddenProperties: [],
                    sort: [],
                    columnSize: {},
                    groupBy: "Status",
                    cardSize: "medium",
                    cardPreview: "none",
                    filter: { conjunction: "and", rules: [] },
                },
            ],
            extraTopLevel: {},
        };

        const baseFile = await this.app.vault.create(
            basePath,
            serializeBaseContent(starter)
        );

        const rowPath = normalizePath(`${dbFolder}/First item.md`);
        this.pendingDatabaseRowPaths.add(rowPath);
        const today = new Date().toISOString().slice(0, 10);
        await this.app.vault.create(
            rowPath,
            `---\nbase: "[[${folderBaseName}.base]]"\nStatus: Not started\nTags: []\nDate: ${today}\n---\n`
        );

        return baseFile;
    }

    private async updateBaseFileReferences(
        baseFile: TFile,
        oldName: string,
        oldBasename: string,
        oldFolderPath: string | null,
        newFolderPath: string | null
    ): Promise<void> {
        if (baseFile.extension !== "base") return;
        const content = await this.app.vault.read(baseFile);
        const next = rewriteBaseReferences(
            content,
            oldName,
            oldBasename,
            baseFile.name,
            oldFolderPath,
            newFolderPath
        );
        if (next !== content) {
            await this.app.vault.modify(baseFile, next);
        }
    }

    async renameFileOrFolderNote(
        file: TFile,
        newBasename: string
    ): Promise<string | null> {
        const clean = newBasename.replace(/[\\/:*?"<>|]/g, "").trim();
        if (!clean || clean === file.basename) return file.path;

        const node = findNodeByFilePath(this.buildVaultTree(), file.path);
        if (node) {
            return await this.renameNode(node, clean);
        }

        const oldName = file.name;
        const oldBasename = file.basename;
        const parentPath =
            file.parent && !file.parent.isRoot() ? file.parent.path : "";
        const nextPath = normalizePath(
            parentPath
                ? `${parentPath}/${clean}.${file.extension}`
                : `${clean}.${file.extension}`
        );
        await this.app.fileManager.renameFile(file, nextPath);
        const renamed = this.app.vault.getAbstractFileByPath(nextPath);
        if (renamed instanceof TFile) {
            await this.updateBaseFileReferences(
                renamed,
                oldName,
                oldBasename,
                null,
                null
            );
        }
        return nextPath;
    }

    async renameNode(
        node: PageTreeNode,
        newTitle: string
    ): Promise<string | null> {
        const clean = newTitle.replace(/[\\/:*?"<>|]/g, "").trim();
        if (!clean || clean === node.rawName) return node.filePath;

        if (node.folderPath && node.filePath) {
            const folder = this.app.vault.getAbstractFileByPath(
                node.folderPath
            );
            const file = this.app.vault.getAbstractFileByPath(node.filePath);
            if (folder instanceof TFolder && file instanceof TFile) {
                const oldName = file.name;
                const oldBasename = file.basename;
                const oldFolderPath = folder.path;
                const parentPath =
                    folder.parent && !folder.parent.isRoot()
                        ? folder.parent.path
                        : "";
                const nextFolderPath = normalizePath(
                    parentPath ? `${parentPath}/${clean}` : clean
                );
                await this.app.fileManager.renameFile(folder, nextFolderPath);
                const movedFilePath = normalizePath(
                    `${nextFolderPath}/${oldName}`
                );
                const movedFile =
                    this.app.vault.getAbstractFileByPath(movedFilePath);
                if (movedFile instanceof TFile) {
                    const finalFilePath = normalizePath(
                        `${nextFolderPath}/${clean}.${movedFile.extension}`
                    );
                    await this.app.fileManager.renameFile(
                        movedFile,
                        finalFilePath
                    );
                    const renamed =
                        this.app.vault.getAbstractFileByPath(finalFilePath);
                    if (renamed instanceof TFile) {
                        await this.updateBaseFileReferences(
                            renamed,
                            oldName,
                            oldBasename,
                            oldFolderPath,
                            nextFolderPath
                        );
                    }
                    return finalFilePath;
                }
            }
        } else if (node.filePath) {
            const file = this.app.vault.getAbstractFileByPath(node.filePath);
            if (file instanceof TFile) {
                const oldName = file.name;
                const oldBasename = file.basename;
                const parentPath =
                    file.parent && !file.parent.isRoot()
                        ? file.parent.path
                        : "";
                const nextPath = normalizePath(
                    parentPath
                        ? `${parentPath}/${clean}.${file.extension}`
                        : `${clean}.${file.extension}`
                );
                await this.app.fileManager.renameFile(file, nextPath);
                const renamed = this.app.vault.getAbstractFileByPath(nextPath);
                if (renamed instanceof TFile) {
                    await this.updateBaseFileReferences(
                        renamed,
                        oldName,
                        oldBasename,
                        null,
                        null
                    );
                }
                return nextPath;
            }
        } else if (node.folderPath) {
            const folder = this.app.vault.getAbstractFileByPath(
                node.folderPath
            );
            if (folder instanceof TFolder) {
                const parentPath =
                    folder.parent && !folder.parent.isRoot()
                        ? folder.parent.path
                        : "";
                const nextPath = normalizePath(
                    parentPath ? `${parentPath}/${clean}` : clean
                );
                await this.app.fileManager.renameFile(folder, nextPath);
            }
        }
        return null;
    }

    async moveNode(
        source: PageTreeNode,
        target: PageTreeNode | null
    ): Promise<void> {
        if (source.id === target?.id) return;

        let destFolderPath = "";
        if (target) {
            if (target.folderPath) {
                destFolderPath = target.folderPath;
            } else if (target.filePath) {
                const targetFile = this.app.vault.getAbstractFileByPath(
                    target.filePath
                );
                if (
                    targetFile instanceof TFile &&
                    targetFile.extension === "md"
                ) {
                    const promoted = await this.promoteToFolderNote(targetFile);
                    destFolderPath =
                        promoted.parent && !promoted.parent.isRoot()
                            ? promoted.parent.path
                            : "";
                }
            }
        }

        if (source.folderPath) {
            if (
                destFolderPath === source.folderPath ||
                destFolderPath.startsWith(`${source.folderPath}/`)
            ) {
                return;
            }
            const folder = this.app.vault.getAbstractFileByPath(
                source.folderPath
            );
            if (folder instanceof TFolder) {
                const nextPath = normalizePath(
                    destFolderPath
                        ? `${destFolderPath}/${folder.name}`
                        : folder.name
                );
                if (nextPath !== folder.path) {
                    await this.app.fileManager.renameFile(folder, nextPath);
                }
            }
        } else if (source.filePath) {
            const file = this.app.vault.getAbstractFileByPath(source.filePath);
            if (file instanceof TFile) {
                const nextPath = normalizePath(
                    destFolderPath
                        ? `${destFolderPath}/${file.name}`
                        : file.name
                );
                if (nextPath !== file.path) {
                    await this.app.fileManager.renameFile(file, nextPath);
                }
            }
        }
    }

    async duplicateFile(file: TFile): Promise<TFile> {
        const content = await this.app.vault.read(file);
        const parentPath =
            file.parent && !file.parent.isRoot() ? file.parent.path : "";
        const copyPath = this.uniquePath(
            parentPath,
            `${file.basename} copy`,
            file.extension
        );
        return await this.app.vault.create(copyPath, content);
    }

    async duplicateNode(node: PageTreeNode): Promise<TFile | null> {
        if (!node.filePath) return null;
        const file = this.app.vault.getAbstractFileByPath(node.filePath);
        if (!(file instanceof TFile)) return null;
        return await this.duplicateFile(file);
    }

    async deleteNode(node: PageTreeNode): Promise<void> {
        const targetPath = node.folderPath ?? node.filePath;
        if (!targetPath) return;
        const abstract = this.app.vault.getAbstractFileByPath(targetPath);
        if (abstract) {
            await this.app.fileManager.trashFile(abstract);
        }
    }
}

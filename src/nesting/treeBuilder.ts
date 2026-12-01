import { splitLeadingEmoji } from "src/page/pageMetadata";
import type {
    BreadcrumbItem,
    PageIcon,
    PageTreeNode,
    TreeSourceFile,
    TreeSourceFolder,
} from "src/types";

export interface BuildTreeOptions {
    collapseFolderNotes: boolean;
    showDatabaseRowsInSidebar: boolean;
    favorites: Set<string>;
    hiddenFolders: Set<string>;
}

function parentFolderOf(fileOrFolderPath: string): string {
    const idx = fileOrFolderPath.lastIndexOf("/");
    return idx === -1 ? "" : fileOrFolderPath.slice(0, idx);
}

function baseNameOfPath(path: string): string {
    const idx = path.lastIndexOf("/");
    return idx === -1 ? path : path.slice(idx + 1);
}

function isHiddenPath(path: string, hiddenFolders: Set<string>): boolean {
    const segments = path.split("/");
    return segments.some((seg) => hiddenFolders.has(seg));
}

function resolveTitleAndIcon(
    rawName: string,
    explicitIcon?: PageIcon
): { title: string; icon?: PageIcon } {
    if (explicitIcon) {
        return { title: rawName, icon: explicitIcon };
    }
    const split = splitLeadingEmoji(rawName);
    if (split.emoji) {
        return {
            title: split.title,
            icon: { kind: "emoji", value: split.emoji },
        };
    }
    return { title: rawName };
}

function compareNodes(a: PageTreeNode, b: PageTreeNode): number {
    const kindWeight = (k: PageTreeNode["kind"]): number =>
        k === "database" ? 0 : k === "folder" ? 1 : 2;
    const diff = kindWeight(a.kind) - kindWeight(b.kind);
    if (diff !== 0) return diff;
    return a.title.localeCompare(b.title, undefined, {
        numeric: true,
        sensitivity: "base",
    });
}

function sortTreeRecursive(nodes: PageTreeNode[]): void {
    nodes.sort(compareNodes);
    for (const node of nodes) {
        if (node.children.length > 0) {
            sortTreeRecursive(node.children);
        }
    }
}

export function buildPageTree(
    folders: TreeSourceFolder[],
    files: TreeSourceFile[],
    options: BuildTreeOptions
): PageTreeNode[] {
    const visibleFolders = folders.filter(
        (f) => f.path !== "" && !isHiddenPath(f.path, options.hiddenFolders)
    );
    const visibleFiles = files.filter(
        (f) =>
            (f.extension === "md" || f.extension === "base") &&
            !isHiddenPath(f.path, options.hiddenFolders)
    );

    const filesByFolder = new Map<string, TreeSourceFile[]>();
    for (const file of visibleFiles) {
        const parent = parentFolderOf(file.path);
        const list = filesByFolder.get(parent) ?? [];
        list.push(file);
        filesByFolder.set(parent, list);
    }

    const folderNodes = new Map<string, PageTreeNode>();
    const consumedFilePaths = new Set<string>();
    const databaseFolders = new Set<string>();

    const sortedFolders = [...visibleFolders].sort(
        (a, b) => a.path.split("/").length - b.path.split("/").length
    );

    for (const folder of sortedFolders) {
        const directFiles = filesByFolder.get(folder.path) ?? [];
        const baseFile = options.collapseFolderNotes
            ? directFiles.find(
                  (f) => f.extension === "base" && f.basename === folder.name
              )
            : undefined;
        const folderNote =
            options.collapseFolderNotes && !baseFile
                ? directFiles.find(
                      (f) => f.extension === "md" && f.basename === folder.name
                  )
                : undefined;

        const backingFile = baseFile ?? folderNote;
        if (backingFile) {
            consumedFilePaths.add(backingFile.path);
        }
        if (baseFile) {
            databaseFolders.add(folder.path);
        }

        const kind: PageTreeNode["kind"] = baseFile
            ? "database"
            : folderNote
              ? "page"
              : "folder";
        const { title, icon } = resolveTitleAndIcon(
            folder.name,
            backingFile?.icon
        );

        const nodeId = backingFile ? backingFile.path : `folder:${folder.path}`;
        const node: PageTreeNode = {
            id: nodeId,
            title,
            rawName: folder.name,
            icon,
            kind,
            filePath: backingFile ? backingFile.path : null,
            folderPath: folder.path,
            parentId: null,
            children: [],
            isFavorite: backingFile
                ? options.favorites.has(backingFile.path)
                : false,
        };
        folderNodes.set(folder.path, node);
    }

    const roots: PageTreeNode[] = [];

    for (const folder of sortedFolders) {
        const node = folderNodes.get(folder.path);
        if (!node) continue;
        const parentPath = parentFolderOf(folder.path);

        if (
            !options.showDatabaseRowsInSidebar &&
            databaseFolders.has(parentPath)
        ) {
            const backing = node.filePath
                ? visibleFiles.find((f) => f.path === node.filePath)
                : undefined;
            if (backing?.isDatabaseRow) {
                continue;
            }
        }

        if (parentPath && folderNodes.has(parentPath)) {
            const parentNode = folderNodes.get(parentPath)!;
            node.parentId = parentNode.id;
            parentNode.children.push(node);
        } else {
            roots.push(node);
        }
    }

    for (const file of visibleFiles) {
        if (consumedFilePaths.has(file.path)) continue;
        const parentPath = parentFolderOf(file.path);

        if (
            !options.showDatabaseRowsInSidebar &&
            file.isDatabaseRow &&
            databaseFolders.has(parentPath)
        ) {
            continue;
        }

        const kind: PageTreeNode["kind"] =
            file.extension === "base" ? "database" : "page";
        const { title, icon } = resolveTitleAndIcon(file.basename, file.icon);

        const node: PageTreeNode = {
            id: file.path,
            title,
            rawName: file.basename,
            icon,
            kind,
            filePath: file.path,
            folderPath: null,
            parentId: null,
            children: [],
            isFavorite: options.favorites.has(file.path),
        };

        if (parentPath && folderNodes.has(parentPath)) {
            const parentNode = folderNodes.get(parentPath)!;
            node.parentId = parentNode.id;
            parentNode.children.push(node);
        } else {
            roots.push(node);
        }
    }

    sortTreeRecursive(roots);
    return roots;
}

export function findNodeByFilePath(
    nodes: PageTreeNode[],
    filePath: string
): PageTreeNode | null {
    for (const node of nodes) {
        if (node.filePath === filePath) return node;
        if (node.children.length > 0) {
            const found = findNodeByFilePath(node.children, filePath);
            if (found) return found;
        }
    }
    return null;
}

export function buildBreadcrumbsForPath(
    filePath: string,
    fileLookup: Map<string, TreeSourceFile>,
    collapseFolderNotes: boolean
): BreadcrumbItem[] {
    const items: BreadcrumbItem[] = [];
    const parts = filePath.split("/");
    const fileName = parts[parts.length - 1] ?? "";
    const dotIndex = fileName.lastIndexOf(".");
    const fileBasename = dotIndex >= 0 ? fileName.slice(0, dotIndex) : fileName;
    const fileExt = dotIndex >= 0 ? fileName.slice(dotIndex + 1) : "";

    const folderSegments = parts.slice(0, -1);
    const isFolderNote =
        collapseFolderNotes &&
        folderSegments.length > 0 &&
        folderSegments[folderSegments.length - 1] === fileBasename;

    const ancestorFolderCount = isFolderNote
        ? folderSegments.length - 1
        : folderSegments.length;

    let currentFolder = "";
    for (let i = 0; i < ancestorFolderCount; i++) {
        const segment = folderSegments[i] ?? "";
        currentFolder = currentFolder ? `${currentFolder}/${segment}` : segment;
        const basePath = `${currentFolder}/${segment}.base`;
        const notePath = `${currentFolder}/${segment}.md`;
        const backingBase = collapseFolderNotes
            ? fileLookup.get(basePath)
            : undefined;
        const backingNote =
            collapseFolderNotes && !backingBase
                ? fileLookup.get(notePath)
                : undefined;
        const backing = backingBase ?? backingNote;

        const { title, icon } = resolveTitleAndIcon(segment, backing?.icon);
        items.push({
            id: backing ? backing.path : `folder:${currentFolder}`,
            title,
            icon,
            filePath: backing ? backing.path : null,
            kind: backingBase ? "database" : backingNote ? "page" : "folder",
        });
    }

    const currentFile = fileLookup.get(filePath);
    const currentRawName = isFolderNote
        ? baseNameOfPath(folderSegments.join("/"))
        : fileBasename;
    const { title, icon } = resolveTitleAndIcon(
        currentRawName,
        currentFile?.icon
    );
    items.push({
        id: filePath,
        title,
        icon,
        filePath,
        kind: fileExt === "base" ? "database" : "page",
    });

    return items;
}

export function findNodeById(
    nodes: PageTreeNode[],
    id: string
): PageTreeNode | null {
    for (const node of nodes) {
        if (node.id === id) return node;
        const found = findNodeById(node.children, id);
        if (found) return found;
    }
    return null;
}

export function collectFavoriteNodes(nodes: PageTreeNode[]): PageTreeNode[] {
    const result: PageTreeNode[] = [];
    const visit = (list: PageTreeNode[]) => {
        for (const node of list) {
            if (node.isFavorite) {
                result.push(node);
            }
            if (node.children.length > 0) {
                visit(node.children);
            }
        }
    };
    visit(nodes);
    return result;
}

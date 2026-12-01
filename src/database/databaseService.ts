import { normalizePath, TFile, type App } from "obsidian";
import { FRONTMATTER_KEYS } from "src/constants";
import {
    parseBaseContent,
    serializeBaseContent,
} from "src/database/baseParser";
import {
    getDisplayTitle,
    parsePageMetaFromFrontmatter,
} from "src/page/pageMetadata";
import type { DatabaseRow, ParsedBaseFile } from "src/types";

function stripMarkdownForExcerpt(content: string): string {
    const withoutFm = content.replace(/^---[\s\S]*?---\s*/, "");
    return withoutFm
        .replace(/```[\s\S]*?```/g, "")
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(
            /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
            (_, a: string, b?: string) => b ?? a
        )
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/[*_`>~]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 220);
}

function matchesBaseLink(rawBaseProp: unknown, target: string): boolean {
    if (Array.isArray(rawBaseProp)) {
        return rawBaseProp.some((item) => matchesBaseLink(item, target));
    }
    if (typeof rawBaseProp !== "string") return false;
    const cleaned = rawBaseProp.trim().replace(/^["']|["']$/g, "");
    const targetNoExt = target.endsWith(".base")
        ? target.slice(0, -".base".length)
        : target;
    const lower = cleaned.toLowerCase();
    return (
        lower === `[[${target.toLowerCase()}]]` ||
        lower === `[[${targetNoExt.toLowerCase()}]]` ||
        lower.endsWith(`/${target.toLowerCase()}]]`) ||
        lower.endsWith(`/${targetNoExt.toLowerCase()}]]`) ||
        lower === target.toLowerCase() ||
        lower === targetNoExt.toLowerCase()
    );
}

export class DatabaseService {
    constructor(private app: App) {}

    resolveBaseFile(target: string, sourcePath: string): TFile | null {
        const cleaned = target
            .trim()
            .replace(/^\[\[|\]\]$/g, "")
            .trim();
        if (!cleaned) return null;

        const direct = this.app.vault.getAbstractFileByPath(cleaned);
        if (direct instanceof TFile && direct.extension === "base") {
            return direct;
        }

        const linked = this.app.metadataCache.getFirstLinkpathDest(
            cleaned,
            sourcePath
        );
        if (linked instanceof TFile && linked.extension === "base") {
            return linked;
        }

        return (
            this.app.vault
                .getFiles()
                .find(
                    (f) =>
                        f.extension === "base" &&
                        (f.name === cleaned || f.basename === cleaned)
                ) ?? null
        );
    }

    async loadVaultTypes(): Promise<Record<string, string>> {
        try {
            const typesPath = normalizePath(
                `${this.app.vault.configDir}/types.json`
            );
            const exists = await this.app.vault.adapter.exists(typesPath);
            if (!exists) return {};
            const raw = await this.app.vault.adapter.read(typesPath);
            const parsed: unknown = JSON.parse(raw);
            if (
                typeof parsed === "object" &&
                parsed !== null &&
                "types" in parsed &&
                typeof (parsed as { types?: unknown }).types === "object" &&
                (parsed as { types?: unknown }).types !== null
            ) {
                const map = (parsed as { types: Record<string, unknown> })
                    .types;
                const result: Record<string, string> = {};
                for (const [k, v] of Object.entries(map)) {
                    if (typeof v === "string") result[k] = v;
                }
                return result;
            }
        } catch {
            return {};
        }
        return {};
    }

    async loadDatabase(baseFile: TFile): Promise<{
        config: ParsedBaseFile;
        rows: DatabaseRow[];
        vaultTypes: Record<string, string>;
    }> {
        const raw = await this.app.vault.cachedRead(baseFile);
        const config = parseBaseContent(raw, baseFile.path);
        const vaultTypes = await this.loadVaultTypes();
        const rows = await this.collectRows(baseFile, config);
        return { config, rows, vaultTypes };
    }

    async collectRows(
        baseFile: TFile,
        config: ParsedBaseFile
    ): Promise<DatabaseRow[]> {
        const mdFiles = this.app.vault.getMarkdownFiles();
        const matching: TFile[] = [];

        for (const file of mdFiles) {
            const cache = this.app.metadataCache.getFileCache(file);
            const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;

            if (config.sourceRule.kind === "base-link") {
                if (matchesBaseLink(fm.base, config.sourceRule.target)) {
                    matching.push(file);
                }
            } else if (config.sourceRule.kind === "folder") {
                const folderPrefix = config.sourceRule.folderPath
                    ? `${config.sourceRule.folderPath}/`
                    : "";
                if (!folderPrefix || file.path.startsWith(folderPrefix)) {
                    if (file.path !== baseFile.path) {
                        matching.push(file);
                    }
                }
            } else {
                matching.push(file);
            }
        }

        const rows = await Promise.all(
            matching.map(async (file): Promise<DatabaseRow> => {
                const cache = this.app.metadataCache.getFileCache(file);
                const fm = (cache?.frontmatter ?? {}) as Record<
                    string,
                    unknown
                >;
                const meta = parsePageMetaFromFrontmatter(fm, file.basename);
                const content = await this.app.vault.cachedRead(file);
                const isFolderNote =
                    Boolean(file.parent && !file.parent.isRoot()) &&
                    file.parent?.name === file.basename;
                const hasChildren =
                    isFolderNote && (file.parent?.children.length ?? 0) > 1;

                const props: Record<string, unknown> = {};
                for (const [k, v] of Object.entries(fm)) {
                    if (k !== "position") {
                        props[k] = v;
                    }
                }

                return {
                    filePath: file.path,
                    basename: file.basename,
                    title: getDisplayTitle(
                        file.basename,
                        Boolean(fm[FRONTMATTER_KEYS.icon])
                    ),
                    icon: meta.icon,
                    cover: meta.cover,
                    properties: props,
                    excerpt: stripMarkdownForExcerpt(content),
                    mtime: file.stat.mtime,
                    ctime: file.stat.ctime,
                    hasChildren,
                };
            })
        );

        return rows;
    }

    async saveBaseConfig(
        baseFile: TFile,
        config: ParsedBaseFile
    ): Promise<void> {
        const yaml = serializeBaseContent(config);
        await this.app.vault.modify(baseFile, yaml);
    }

    async updateRowProperty(
        rowFilePath: string,
        propertyKey: string,
        value: unknown
    ): Promise<string> {
        const abstract = this.app.vault.getAbstractFileByPath(rowFilePath);
        if (!(abstract instanceof TFile)) return rowFilePath;

        if (propertyKey === "file.name") {
            const rawTitle = typeof value === "string" ? value : "";
            const nextTitle = rawTitle.replace(/[\\/:*?"<>|]/g, "").trim();
            if (!nextTitle || nextTitle === abstract.basename) {
                return rowFilePath;
            }
            const parentPath =
                abstract.parent && !abstract.parent.isRoot()
                    ? abstract.parent.path
                    : "";
            const nextPath = normalizePath(
                parentPath ? `${parentPath}/${nextTitle}.md` : `${nextTitle}.md`
            );
            await this.app.fileManager.renameFile(abstract, nextPath);
            return nextPath;
        }

        await this.app.fileManager.processFrontMatter(
            abstract,
            (fm: Record<string, unknown>) => {
                if (value === undefined || value === null) {
                    delete fm[propertyKey];
                } else {
                    fm[propertyKey] = value;
                }
            }
        );
        return rowFilePath;
    }

    async createRow(
        baseFile: TFile,
        config: ParsedBaseFile,
        initialProps: Record<string, unknown> = {},
        title = "Untitled"
    ): Promise<TFile> {
        const folderPath =
            config.sourceRule.kind === "folder" && config.sourceRule.folderPath
                ? config.sourceRule.folderPath
                : baseFile.parent && !baseFile.parent.isRoot()
                  ? baseFile.parent.path
                  : "";

        const cleanTitle =
            title.replace(/[\\/:*?"<>|]/g, "").trim() || "Untitled";
        const prefix = folderPath ? `${folderPath}/` : "";
        let candidate = normalizePath(`${prefix}${cleanTitle}.md`);
        let idx = 1;
        while (this.app.vault.getAbstractFileByPath(candidate)) {
            candidate = normalizePath(`${prefix}${cleanTitle} ${idx}.md`);
            idx++;
        }

        const file = await this.app.vault.create(candidate, "");
        await this.app.fileManager.processFrontMatter(
            file,
            (fm: Record<string, unknown>) => {
                if (config.sourceRule.kind === "base-link") {
                    fm.base = `[[${config.sourceRule.target}]]`;
                }
                for (const key of Object.keys(config.properties)) {
                    if (key === "file.name") continue;
                    if (key in initialProps) {
                        fm[key] = initialProps[key];
                    } else if (config.properties[key]?.type === "checkbox") {
                        fm[key] = false;
                    } else if (
                        config.properties[key]?.type === "multi_select"
                    ) {
                        fm[key] = [];
                    } else {
                        fm[key] = "";
                    }
                }
                for (const [k, v] of Object.entries(initialProps)) {
                    fm[k] = v;
                }
            }
        );
        return file;
    }

    async deleteRow(rowFilePath: string): Promise<void> {
        const file = this.app.vault.getAbstractFileByPath(rowFilePath);
        if (file) {
            await this.app.fileManager.trashFile(file);
        }
    }
}

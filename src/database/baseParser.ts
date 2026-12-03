import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { parseIconValue, serializeIconValue } from "src/page/pageMetadata";
import type {
    BasePropertyConfig,
    BaseSourceRule,
    CardPreviewMode,
    CardSize,
    DatabasePropertyType,
    DatabaseViewConfig,
    DatabaseViewType,
    FilterGroup,
    FilterOperator,
    FilterRule,
    ParsedBaseFile,
    PillColorName,
    SortRule,
} from "src/types";

const BASE_LINK_FILTER_RE =
    /note\s*\[\s*["']base["']\s*\]\s*==\s*link\s*\(\s*["']([^"']+)["']\s*\)/i;
const FOLDER_FILTER_RE =
    /file\.inFolder\s*\(\s*["']([^"']+)["']\s*\)|file\.folder\s*==\s*["']([^"']+)["']/i;

const VALID_VIEW_TYPES = new Set<DatabaseViewType>([
    "table",
    "board",
    "gallery",
    "list",
]);
const VALID_PROP_TYPES = new Set<DatabasePropertyType>([
    "title",
    "text",
    "number",
    "select",
    "multi_select",
    "date",
    "checkbox",
    "url",
]);
const VALID_OPERATORS = new Set<FilterOperator>([
    "is",
    "is_not",
    "contains",
    "does_not_contain",
    "is_empty",
    "is_not_empty",
    "is_checked",
    "is_unchecked",
    "gt",
    "gte",
    "lt",
    "lte",
    "before",
    "after",
]);
const VALID_COLORS = new Set<PillColorName>([
    "default",
    "gray",
    "brown",
    "orange",
    "yellow",
    "green",
    "blue",
    "purple",
    "pink",
    "red",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectFilterStrings(raw: unknown, out: string[]): void {
    if (typeof raw === "string") {
        out.push(raw);
        return;
    }
    if (Array.isArray(raw)) {
        for (const item of raw) {
            collectFilterStrings(item, out);
        }
        return;
    }
    if (isRecord(raw)) {
        for (const val of Object.values(raw)) {
            collectFilterStrings(val, out);
        }
    }
}

export function rewriteBaseReferences(
    content: string,
    oldName: string,
    oldBasename: string,
    newName: string,
    oldFolderPath?: string | null,
    newFolderPath?: string | null
): string {
    let next = content
        .replaceAll(`link("${oldName}")`, `link("${newName}")`)
        .replaceAll(`link('${oldName}')`, `link('${newName}')`)
        .replaceAll(`link("${oldBasename}")`, `link("${newName}")`)
        .replaceAll(`link('${oldBasename}')`, `link('${newName}')`);
    if (oldFolderPath && newFolderPath && oldFolderPath !== newFolderPath) {
        next = next
            .replaceAll(
                `file.inFolder("${oldFolderPath}")`,
                `file.inFolder("${newFolderPath}")`
            )
            .replaceAll(
                `file.inFolder('${oldFolderPath}')`,
                `file.inFolder('${newFolderPath}')`
            );
    }
    return next;
}

export function extractSourceRule(
    rawFilters: unknown,
    baseFilePath?: string
): BaseSourceRule {
    const expressions: string[] = [];
    collectFilterStrings(rawFilters, expressions);

    for (const expr of expressions) {
        const baseMatch = BASE_LINK_FILTER_RE.exec(expr);
        if (baseMatch && baseMatch[1]) {
            return { kind: "base-link", target: baseMatch[1] };
        }
    }
    for (const expr of expressions) {
        const folderMatch = FOLDER_FILTER_RE.exec(expr);
        const folderPath = folderMatch?.[1] ?? folderMatch?.[2];
        if (folderPath !== undefined) {
            return { kind: "folder", folderPath };
        }
    }
    if (baseFilePath) {
        const slashIdx = baseFilePath.lastIndexOf("/");
        if (slashIdx > 0) {
            return {
                kind: "folder",
                folderPath: baseFilePath.slice(0, slashIdx),
            };
        }
    }
    return { kind: "all" };
}

function normalizeViewType(raw: unknown): DatabaseViewType {
    if (typeof raw === "string") {
        if (raw === "cards") return "gallery";
        if (VALID_VIEW_TYPES.has(raw as DatabaseViewType)) {
            return raw as DatabaseViewType;
        }
    }
    return "table";
}

function parseFilterGroup(raw: unknown): FilterGroup {
    if (!isRecord(raw)) {
        return { conjunction: "and", rules: [] };
    }
    const conjunction = raw.conjunction === "or" ? "or" : "and";
    const rules: FilterRule[] = [];
    if (Array.isArray(raw.rules)) {
        for (let i = 0; i < raw.rules.length; i++) {
            const item: unknown = raw.rules[i];
            if (!isRecord(item)) continue;
            const property =
                typeof item.property === "string" ? item.property : "";
            const operator =
                typeof item.operator === "string" &&
                VALID_OPERATORS.has(item.operator as FilterOperator)
                    ? (item.operator as FilterOperator)
                    : "contains";
            const value = typeof item.value === "string" ? item.value : "";
            const id =
                typeof item.id === "string" && item.id
                    ? item.id
                    : `rule-${i + 1}`;
            if (property) {
                rules.push({ id, property, operator, value });
            }
        }
    }
    return { conjunction, rules };
}

function parseSortRules(raw: unknown): SortRule[] {
    if (!Array.isArray(raw)) return [];
    const rules: SortRule[] = [];
    for (const item of raw) {
        if (!isRecord(item)) continue;
        if (typeof item.property !== "string" || !item.property) continue;
        const direction =
            typeof item.direction === "string" &&
            item.direction.toUpperCase() === "DESC"
                ? "DESC"
                : "ASC";
        rules.push({ property: item.property, direction });
    }
    return rules;
}

function parseColumnSizes(raw: unknown): Record<string, number> {
    const sizes: Record<string, number> = {};
    if (!isRecord(raw)) return sizes;
    for (const [key, value] of Object.entries(raw)) {
        if (typeof value === "number" && Number.isFinite(value) && value > 40) {
            sizes[key] = Math.round(value);
        }
    }
    return sizes;
}

function parseOptionColors(raw: unknown): Record<string, PillColorName> {
    const out: Record<string, PillColorName> = {};
    if (!isRecord(raw)) return out;
    for (const [opt, color] of Object.entries(raw)) {
        if (
            typeof color === "string" &&
            VALID_COLORS.has(color as PillColorName)
        ) {
            out[opt] = color as PillColorName;
        }
    }
    return out;
}

export function createDefaultView(
    order: string[] = ["file.name"],
    type: DatabaseViewType = "table",
    name = "Table View"
): DatabaseViewConfig {
    return {
        id: `view-${Math.random().toString(36).slice(2, 9)}`,
        type,
        name,
        order: order.length > 0 ? [...order] : ["file.name"],
        hiddenProperties: [],
        sort: [],
        columnSize: {},
        cardSize: "medium",
        cardPreview: "content",
        filter: { conjunction: "and", rules: [] },
    };
}

export function parseBaseContent(
    content: string,
    baseFilePath?: string
): ParsedBaseFile {
    let doc: Record<string, unknown> = {};
    const trimmed = content.trim();
    if (trimmed) {
        try {
            const parsed: unknown = parseYaml(trimmed);
            if (isRecord(parsed)) {
                doc = parsed;
            }
        } catch {
            doc = {};
        }
    }

    const pustakamBlock = isRecord(doc.pustakam) ? doc.pustakam : {};
    const propMetaMap = isRecord(pustakamBlock.properties)
        ? pustakamBlock.properties
        : {};
    const viewMetaMap = isRecord(pustakamBlock.views)
        ? pustakamBlock.views
        : {};

    const properties: Record<string, BasePropertyConfig> = {};
    if (isRecord(doc.properties)) {
        for (const [key, rawCfg] of Object.entries(doc.properties)) {
            const cfg = isRecord(rawCfg) ? rawCfg : {};
            const meta = isRecord(propMetaMap[key]) ? propMetaMap[key] : {};
            const displayName =
                typeof cfg.displayName === "string" && cfg.displayName.trim()
                    ? cfg.displayName.trim()
                    : key === "file.name"
                      ? "Name"
                      : key;
            const rawType = meta.type ?? cfg.type;
            const type =
                typeof rawType === "string" &&
                VALID_PROP_TYPES.has(rawType as DatabasePropertyType)
                    ? (rawType as DatabasePropertyType)
                    : undefined;
            const optionColors = parseOptionColors(
                meta.optionColors ?? cfg.optionColors
            );
            const rawOrder = meta.optionOrder ?? cfg.optionOrder;
            const optionOrder = Array.isArray(rawOrder)
                ? rawOrder.filter(
                      (item): item is string =>
                          typeof item === "string" && item.trim().length > 0
                  )
                : undefined;
            properties[key] = {
                key,
                displayName,
                type,
                optionColors,
                ...(optionOrder && optionOrder.length > 0
                    ? { optionOrder }
                    : {}),
            };
        }
    }

    if (!properties["file.name"]) {
        properties["file.name"] = {
            key: "file.name",
            displayName: "Name",
            type: "title",
            optionColors: {},
        };
    }

    const defaultOrder = Object.keys(properties);
    const views: DatabaseViewConfig[] = [];

    if (Array.isArray(doc.views)) {
        for (let i = 0; i < doc.views.length; i++) {
            const rawView: unknown = doc.views[i];
            if (!isRecord(rawView)) continue;
            const name =
                typeof rawView.name === "string" && rawView.name.trim()
                    ? rawView.name.trim()
                    : `View ${i + 1}`;
            const meta = isRecord(viewMetaMap[name]) ? viewMetaMap[name] : {};
            const id =
                typeof meta.id === "string" && meta.id
                    ? meta.id
                    : `view-${i + 1}`;
            const type = normalizeViewType(meta.type ?? rawView.type);
            const order = Array.isArray(rawView.order)
                ? rawView.order.filter(
                      (item): item is string => typeof item === "string"
                  )
                : [...defaultOrder];
            const hiddenProperties = Array.isArray(meta.hiddenProperties)
                ? meta.hiddenProperties.filter(
                      (item): item is string => typeof item === "string"
                  )
                : [];
            const sort = parseSortRules(rawView.sort);
            const columnSize = parseColumnSizes(rawView.columnSize);
            const groupBy =
                typeof meta.groupBy === "string" && meta.groupBy
                    ? meta.groupBy
                    : undefined;
            const cardSize: CardSize =
                meta.cardSize === "small" || meta.cardSize === "large"
                    ? meta.cardSize
                    : "medium";
            const cardPreview: CardPreviewMode =
                meta.cardPreview === "none" || meta.cardPreview === "cover"
                    ? meta.cardPreview
                    : "content";
            const filter = parseFilterGroup(meta.filter);

            views.push({
                id,
                type,
                name,
                order: order.length > 0 ? order : [...defaultOrder],
                hiddenProperties,
                sort,
                columnSize,
                groupBy,
                cardSize,
                cardPreview,
                filter,
            });
        }
    }

    if (views.length === 0) {
        views.push(createDefaultView(defaultOrder, "table", "Table View"));
    }

    const extraTopLevel: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(doc)) {
        if (
            k !== "filters" &&
            k !== "properties" &&
            k !== "views" &&
            k !== "pustakam"
        ) {
            extraTopLevel[k] = v;
        }
    }

    return {
        title:
            typeof pustakamBlock.title === "string"
                ? pustakamBlock.title
                : undefined,
        icon: parseIconValue(pustakamBlock.icon),
        cover:
            typeof pustakamBlock.cover === "string" &&
            pustakamBlock.cover.trim()
                ? pustakamBlock.cover.trim()
                : undefined,
        description:
            typeof pustakamBlock.description === "string"
                ? pustakamBlock.description
                : undefined,
        rawFilters: doc.filters,
        sourceRule: extractSourceRule(doc.filters, baseFilePath),
        properties,
        views,
        extraTopLevel,
    };
}

export function serializeBaseContent(parsed: ParsedBaseFile): string {
    const out: Record<string, unknown> = { ...parsed.extraTopLevel };

    if (parsed.rawFilters !== undefined) {
        out.filters = parsed.rawFilters;
    } else if (parsed.sourceRule.kind === "base-link") {
        out.filters = {
            and: [`note["base"] == link("${parsed.sourceRule.target}")`],
        };
    } else if (parsed.sourceRule.kind === "folder") {
        out.filters = {
            and: [`file.inFolder("${parsed.sourceRule.folderPath}")`],
        };
    }

    const yamlProps: Record<string, { displayName: string }> = {};
    const propMeta: Record<string, Record<string, unknown>> = {};

    for (const [key, prop] of Object.entries(parsed.properties)) {
        yamlProps[key] = { displayName: prop.displayName };
        const meta: Record<string, unknown> = {};
        if (prop.type && !(key === "file.name" && prop.type === "title")) {
            meta.type = prop.type;
        }
        if (Object.keys(prop.optionColors).length > 0) {
            meta.optionColors = prop.optionColors;
        }
        if (prop.optionOrder && prop.optionOrder.length > 0) {
            meta.optionOrder = prop.optionOrder;
        }
        if (Object.keys(meta).length > 0) {
            propMeta[key] = meta;
        }
    }
    out.properties = yamlProps;

    const yamlViews: Record<string, unknown>[] = [];
    const viewMeta: Record<string, Record<string, unknown>> = {};

    for (const view of parsed.views) {
        const baseType =
            view.type === "gallery"
                ? "cards"
                : view.type === "board"
                  ? "table"
                  : view.type;
        const entry: Record<string, unknown> = {
            type: baseType,
            name: view.name,
            order: view.order,
        };
        if (view.sort.length > 0) {
            entry.sort = view.sort.map((s) => ({
                property: s.property,
                direction: s.direction,
            }));
        }
        if (Object.keys(view.columnSize).length > 0) {
            entry.columnSize = view.columnSize;
        }
        yamlViews.push(entry);

        const vMeta: Record<string, unknown> = {};
        if (view.type !== baseType) {
            vMeta.type = view.type;
        }
        if (view.hiddenProperties.length > 0) {
            vMeta.hiddenProperties = view.hiddenProperties;
        }
        if (view.groupBy) {
            vMeta.groupBy = view.groupBy;
        }
        if (view.type === "gallery") {
            vMeta.cardSize = view.cardSize;
            vMeta.cardPreview = view.cardPreview;
        }
        if (view.filter.rules.length > 0) {
            vMeta.filter = view.filter;
        }
        if (Object.keys(vMeta).length > 0) {
            viewMeta[view.name] = vMeta;
        }
    }
    out.views = yamlViews;

    const pustakamBlock: Record<string, unknown> = {};
    if (parsed.title) pustakamBlock.title = parsed.title;
    const iconStr = serializeIconValue(parsed.icon);
    if (iconStr) pustakamBlock.icon = iconStr;
    if (parsed.cover) pustakamBlock.cover = parsed.cover;
    if (parsed.description) pustakamBlock.description = parsed.description;
    if (Object.keys(propMeta).length > 0) {
        pustakamBlock.properties = propMeta;
    }
    if (Object.keys(viewMeta).length > 0) {
        pustakamBlock.views = viewMeta;
    }
    if (Object.keys(pustakamBlock).length > 0) {
        out.pustakam = pustakamBlock;
    }

    return stringifyYaml(out, {
        lineWidth: 0,
        defaultKeyType: "PLAIN",
    });
}

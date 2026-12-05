export type WorkspaceTheme = "notion" | "vscode";

export type PageFont = "default" | "serif" | "mono";

export type PillColorName =
    | "default"
    | "gray"
    | "brown"
    | "orange"
    | "yellow"
    | "green"
    | "blue"
    | "purple"
    | "pink"
    | "red";

export type PeekMode = "side" | "center" | "full" | "tab" | "split";

export type TabOpenMode = "split" | "tab";

export type IconKind = "emoji" | "lucide";

export interface CoverPreset {
    id: string;
    label: string;
    group: "Color" | "Gradient";
    value: string;
}

export interface PageIcon {
    value: string;
    kind: IconKind;
}

export interface PageMeta {
    icon?: PageIcon;
    cover?: string;
    coverPosition?: number;
    font?: PageFont;
    smallText?: boolean;
    fullWidth?: boolean;
    locked?: boolean;
    showProperties?: boolean;
    tether?: boolean;
}

export interface PustakamSettings {
    enablePustakamTheme: boolean;
    theme: WorkspaceTheme;
    defaultFont: PageFont;
    defaultSmallText: boolean;
    defaultFullWidth: boolean;
    standardPageWidthPx: number;
    hideObsidianRibbon: boolean;
    showSidebarOnStartup: boolean;
    collapseFolderNotes: boolean;
    showDatabaseRowsInSidebar: boolean;
    showBreadcrumbs: boolean;
    showPageHeader: boolean;
    showPageProperties: boolean;
    showSubpageList: boolean;
    enableSlashCommands: boolean;
    slashCommandsByTheme: Partial<Record<WorkspaceTheme, boolean>>;
    interceptBaseFiles: boolean;
    enableTether: boolean;
    defaultPeekMode: PeekMode;
    tabRowOpenMode: TabOpenMode;
    sidePeekWidthPx: number;
    favorites: string[];
    expandedPaths: string[];
    recentPaths: string[];
    hiddenFolders: string[];
    propertyOptionColors: Record<string, Record<string, PillColorName>>;
    propertyOptionOrder: Record<string, string[]>;
    propertyTypes: Record<string, DatabasePropertyType>;
}

export type TreeNodeKind = "page" | "database" | "folder";

export interface TreeSourceFile {
    path: string;
    basename: string;
    extension: string;
    icon?: PageIcon;
    isDatabaseRow?: boolean;
}

export interface TreeSourceFolder {
    path: string;
    name: string;
}

export interface PageTreeNode {
    id: string;
    title: string;
    rawName: string;
    icon?: PageIcon;
    kind: TreeNodeKind;
    filePath: string | null;
    folderPath: string | null;
    parentId: string | null;
    children: PageTreeNode[];
    isFavorite: boolean;
}

export interface BreadcrumbItem {
    id: string;
    title: string;
    icon?: PageIcon;
    filePath: string | null;
    kind: TreeNodeKind;
}

export type DatabasePropertyType =
    | "title"
    | "text"
    | "number"
    | "select"
    | "multi_select"
    | "date"
    | "checkbox"
    | "url";

export type DatabaseViewType = "table" | "board" | "gallery" | "list";

export type FilterOperator =
    | "is"
    | "is_not"
    | "contains"
    | "does_not_contain"
    | "is_empty"
    | "is_not_empty"
    | "is_checked"
    | "is_unchecked"
    | "gt"
    | "gte"
    | "lt"
    | "lte"
    | "before"
    | "after";

export interface FilterRule {
    id: string;
    property: string;
    operator: FilterOperator;
    value: string;
}

export interface FilterGroup {
    conjunction: "and" | "or";
    rules: FilterRule[];
}

export interface SortRule {
    property: string;
    direction: "ASC" | "DESC";
}

export type CardSize = "small" | "medium" | "large";
export type CardPreviewMode = "none" | "cover" | "content";

export interface DatabaseViewConfig {
    id: string;
    type: DatabaseViewType;
    name: string;
    order: string[];
    hiddenProperties: string[];
    sort: SortRule[];
    columnSize: Record<string, number>;
    groupBy?: string;
    cardSize: CardSize;
    cardPreview: CardPreviewMode;
    filter: FilterGroup;
}

export interface BasePropertyConfig {
    key: string;
    displayName: string;
    type?: DatabasePropertyType;
    optionColors: Record<string, PillColorName>;
    optionOrder?: string[];
}

export type BaseSourceRule =
    | { kind: "base-link"; target: string }
    | { kind: "folder"; folderPath: string }
    | { kind: "all" };

export interface ParsedBaseFile {
    title?: string;
    icon?: PageIcon;
    cover?: string;
    description?: string;
    rawFilters?: unknown;
    sourceRule: BaseSourceRule;
    properties: Record<string, BasePropertyConfig>;
    views: DatabaseViewConfig[];
    extraTopLevel: Record<string, unknown>;
}

export interface DatabaseRow {
    filePath: string;
    basename: string;
    title: string;
    icon?: PageIcon;
    cover?: string;
    properties: Record<string, unknown>;
    excerpt: string;
    mtime: number;
    ctime: number;
    hasChildren: boolean;
}

export interface ResolvedPropertyColumn {
    key: string;
    displayName: string;
    type: DatabasePropertyType;
    options: string[];
    optionColors: Record<string, PillColorName>;
    width: number;
    visible: boolean;
}

export type SlashCategory =
    | "Basic blocks"
    | "Lists & toggles"
    | "Callouts & colors"
    | "Pages & databases";

export interface SlashCommandItem {
    id: string;
    title: string;
    subtitle: string;
    category: SlashCategory;
    keywords: string[];
    icon: string;
    shortcut?: string;
    action:
        | { kind: "insert"; template: string; cursorOffset?: number }
        | { kind: "create-subpage" }
        | { kind: "create-database" }
        | { kind: "embed-database" }
        | { kind: "insert-date"; offsetDays: number };
}

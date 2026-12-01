import type { DatabaseViewType } from "src/types";

export interface DatabaseViewDescriptor {
    type: DatabaseViewType;
    label: string;
    defaultName: string;
    icon: string;
    supportsGrouping: boolean;
    supportsCardSettings: boolean;
}

export const DATABASE_VIEW_REGISTRY: readonly DatabaseViewDescriptor[] = [
    {
        type: "table",
        label: "Table",
        defaultName: "Table View",
        icon: "table-2",
        supportsGrouping: false,
        supportsCardSettings: false,
    },
    {
        type: "board",
        label: "Board",
        defaultName: "Board",
        icon: "kanban",
        supportsGrouping: true,
        supportsCardSettings: false,
    },
    {
        type: "gallery",
        label: "Gallery",
        defaultName: "Gallery",
        icon: "layout-grid",
        supportsGrouping: false,
        supportsCardSettings: true,
    },
    {
        type: "list",
        label: "List",
        defaultName: "List",
        icon: "list",
        supportsGrouping: false,
        supportsCardSettings: false,
    },
] as const;

const VIEW_DESCRIPTOR_MAP = new Map<DatabaseViewType, DatabaseViewDescriptor>(
    DATABASE_VIEW_REGISTRY.map((d) => [d.type, d])
);

export function getViewDescriptor(
    type: DatabaseViewType
): DatabaseViewDescriptor {
    return VIEW_DESCRIPTOR_MAP.get(type) ?? DATABASE_VIEW_REGISTRY[0]!;
}

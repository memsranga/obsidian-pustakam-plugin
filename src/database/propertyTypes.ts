import { PILL_COLOR_ORDER } from "src/constants";
import type {
    BasePropertyConfig,
    DatabasePropertyType,
    DatabaseRow,
    PillColorName,
    ResolvedPropertyColumn,
} from "src/types";

const SELECT_NAME_HINTS = new Set([
    "status",
    "stage",
    "priority",
    "type",
    "format",
    "source",
    "area",
    "platform",
    "reproducible",
    "category",
    "state",
    "severity",
]);

const MULTI_SELECT_NAME_HINTS = new Set([
    "tags",
    "tag",
    "topics",
    "topic",
    "labels",
    "label",
    "keywords",
    "authors",
    "categories",
]);

const URL_NAME_HINTS = new Set([
    "url",
    "source url",
    "link",
    "website",
    "homepage",
]);

const DATE_NAME_HINTS = new Set([
    "date",
    "captured",
    "added",
    "created",
    "updated",
    "due",
    "last edited",
    "published",
]);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?/;
const URL_VALUE_RE = /^https?:\/\/\S+/i;

const SEMANTIC_OPTION_COLORS: Record<string, PillColorName> = {
    done: "green",
    complete: "green",
    completed: "green",
    published: "green",
    shipped: "green",
    read: "green",
    yes: "green",
    low: "green",
    "in progress": "blue",
    exploring: "blue",
    drafting: "purple",
    active: "blue",
    blog: "purple",
    tool: "blue",
    pdf: "orange",
    post: "gray",
    unread: "gray",
    raw: "yellow",
    spotted: "orange",
    medium: "yellow",
    high: "red",
    urgent: "red",
    bug: "red",
    "ux issue": "orange",
    blocked: "red",
    unknown: "gray",
    undecided: "gray",
};

const PALETTE_CYCLE: PillColorName[] = [
    "blue",
    "purple",
    "green",
    "orange",
    "pink",
    "yellow",
    "brown",
    "red",
    "gray",
];

export function pickOptionColor(
    option: string,
    overrides?: Record<string, PillColorName>
): PillColorName {
    const custom = overrides?.[option];
    if (custom) return custom;

    const normalized = option.trim().toLowerCase();
    const semantic = SEMANTIC_OPTION_COLORS[normalized];
    if (semantic) return semantic;

    let hash = 0;
    for (let i = 0; i < normalized.length; i++) {
        hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
    }
    return PALETTE_CYCLE[hash % PALETTE_CYCLE.length] ?? "gray";
}

export function nextPillColor(current: PillColorName): PillColorName {
    const idx = PILL_COLOR_ORDER.indexOf(current);
    return PILL_COLOR_ORDER[(idx + 1) % PILL_COLOR_ORDER.length] ?? "gray";
}

export function inferPropertyType(
    key: string,
    explicitType: DatabasePropertyType | undefined,
    vaultTypeHint: string | undefined,
    rows: DatabaseRow[]
): DatabasePropertyType {
    if (key === "file.name") return "title";
    if (explicitType) return explicitType;

    const values: unknown[] = [];
    for (const row of rows) {
        const val = row.properties[key];
        if (val !== undefined && val !== null && val !== "") {
            values.push(val);
        }
    }

    if (vaultTypeHint === "checkbox") return "checkbox";
    if (vaultTypeHint === "number") return "number";
    if (vaultTypeHint === "date" || vaultTypeHint === "datetime") return "date";
    if (vaultTypeHint === "multitext" || vaultTypeHint === "tags") {
        return "multi_select";
    }

    const lowerKey = key.trim().toLowerCase();
    if (URL_NAME_HINTS.has(lowerKey)) return "url";

    if (values.length > 0) {
        if (values.every((v) => typeof v === "boolean")) return "checkbox";
        if (values.every((v) => Array.isArray(v))) return "multi_select";
        if (values.every((v) => typeof v === "number")) return "number";

        const strValues = values
            .filter((v): v is string => typeof v === "string")
            .map((v) => v.trim())
            .filter(Boolean);

        if (strValues.length === values.length && strValues.length > 0) {
            if (strValues.every((v) => URL_VALUE_RE.test(v))) return "url";
            if (strValues.every((v) => ISO_DATE_RE.test(v))) return "date";

            const maxLen = Math.max(...strValues.map((s) => s.length));
            const unique = new Set(strValues);
            if (
                SELECT_NAME_HINTS.has(lowerKey) ||
                (strValues.length >= 2 &&
                    maxLen <= 32 &&
                    unique.size <=
                        Math.min(12, Math.ceil(strValues.length * 0.75)))
            ) {
                return "select";
            }
        }
    }

    if (MULTI_SELECT_NAME_HINTS.has(lowerKey)) return "multi_select";
    if (SELECT_NAME_HINTS.has(lowerKey)) return "select";
    if (DATE_NAME_HINTS.has(lowerKey) || lowerKey.includes("date")) {
        return "date";
    }
    return "text";
}

export function inferStandalonePropertyType(
    key: string,
    value: unknown,
    vaultTypeHint?: string
): DatabasePropertyType {
    const lower = key.trim().toLowerCase();
    if (vaultTypeHint === "checkbox") return "checkbox";
    if (vaultTypeHint === "number") return "number";
    if (vaultTypeHint === "date" || vaultTypeHint === "datetime") return "date";
    if (vaultTypeHint === "multitext" || vaultTypeHint === "tags") {
        return "multi_select";
    }
    if (typeof value === "boolean") return "checkbox";
    if (Array.isArray(value)) return "multi_select";
    if (typeof value === "number") return "number";
    if (
        URL_NAME_HINTS.has(lower) ||
        lower.includes("url") ||
        (typeof value === "string" && URL_VALUE_RE.test(value.trim()))
    ) {
        return "url";
    }
    if (
        (typeof value === "string" && ISO_DATE_RE.test(value.trim())) ||
        DATE_NAME_HINTS.has(lower) ||
        lower.includes("date")
    ) {
        return "date";
    }
    if (MULTI_SELECT_NAME_HINTS.has(lower)) return "multi_select";
    if (SELECT_NAME_HINTS.has(lower)) return "select";
    return "text";
}

export function orderOptions(
    options: Iterable<string>,
    preferredOrder?: readonly string[]
): string[] {
    const all = new Set<string>();
    for (const opt of options) {
        const trimmed = opt.trim();
        if (trimmed) all.add(trimmed);
    }
    const ordered: string[] = [];
    if (preferredOrder) {
        for (const item of preferredOrder) {
            const trimmed = item.trim();
            if (trimmed && all.has(trimmed)) {
                ordered.push(trimmed);
                all.delete(trimmed);
            }
        }
    }
    const remaining = [...all].sort((a, b) => a.localeCompare(b));
    return [...ordered, ...remaining];
}

export function collectOptionsForProperty(
    key: string,
    type: DatabasePropertyType,
    rows: DatabaseRow[],
    optionColors: Record<string, PillColorName>,
    optionOrder?: readonly string[]
): string[] {
    if (type !== "select" && type !== "multi_select") return [];
    const seen = new Set<string>([
        ...(optionOrder ?? []),
        ...Object.keys(optionColors),
    ]);
    for (const row of rows) {
        const val = row.properties[key];
        if (Array.isArray(val)) {
            for (const item of val) {
                const str = String(item).trim();
                if (str) seen.add(str);
            }
        } else if (typeof val === "string" && val.trim()) {
            seen.add(val.trim());
        }
    }
    return orderOptions(seen, optionOrder);
}

export function defaultColumnWidth(type: DatabasePropertyType): number {
    switch (type) {
        case "title":
            return 300;
        case "checkbox":
            return 90;
        case "number":
            return 110;
        case "select":
            return 140;
        case "multi_select":
            return 190;
        case "date":
            return 150;
        case "url":
            return 210;
        case "text":
            return 220;
    }
}

export function resolveColumns(
    properties: Record<string, BasePropertyConfig>,
    order: string[],
    hiddenProperties: string[],
    columnSize: Record<string, number>,
    vaultTypes: Record<string, string>,
    rows: DatabaseRow[]
): ResolvedPropertyColumn[] {
    const hiddenSet = new Set(hiddenProperties);
    const orderedKeys: string[] = [];
    const seen = new Set<string>();

    for (const key of order) {
        if (!seen.has(key)) {
            orderedKeys.push(key);
            seen.add(key);
        }
    }
    for (const key of Object.keys(properties)) {
        if (!seen.has(key)) {
            orderedKeys.push(key);
            seen.add(key);
        }
    }
    if (!seen.has("file.name")) {
        orderedKeys.unshift("file.name");
    }

    return orderedKeys.map((key) => {
        const cfg = properties[key] ?? {
            key,
            displayName: key === "file.name" ? "Name" : key,
            optionColors: {},
        };
        const type = inferPropertyType(key, cfg.type, vaultTypes[key], rows);
        const options = collectOptionsForProperty(
            key,
            type,
            rows,
            cfg.optionColors,
            cfg.optionOrder
        );
        const optionColors: Record<string, PillColorName> = {};
        for (const opt of options) {
            optionColors[opt] = pickOptionColor(opt, cfg.optionColors);
        }
        return {
            key,
            displayName: cfg.displayName,
            type,
            options,
            optionColors,
            width: columnSize[key] ?? defaultColumnWidth(type),
            visible: key === "file.name" ? true : !hiddenSet.has(key),
        };
    });
}

export function formatDateDisplay(value: unknown): string {
    if (typeof value !== "string" || !value.trim()) return "";
    const trimmed = value.trim();
    const date = new Date(trimmed);
    if (Number.isNaN(date.getTime())) return trimmed;
    const months = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
    ];
    const hasTime = trimmed.includes("T") && !trimmed.endsWith("T00:00:00");
    const month = months[date.getMonth()] ?? "";
    const day = date.getDate();
    const year = date.getFullYear();
    if (!hasTime) {
        return `${month} ${day}, ${year}`;
    }
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${month} ${day}, ${year} ${hh}:${mm}`;
}

export function formatDateLong(value: unknown): string {
    if (typeof value !== "string" || !value.trim()) return "";
    const trimmed = value.trim();
    const date = new Date(trimmed);
    if (Number.isNaN(date.getTime())) return trimmed;
    const months = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ];
    const hasTime = trimmed.includes("T") && !trimmed.endsWith("T00:00:00");
    const month = months[date.getMonth()] ?? "";
    const day = date.getDate();
    const year = date.getFullYear();
    if (!hasTime) {
        return `${month} ${day}, ${year}`;
    }
    const rawHours = date.getHours();
    const ampm = rawHours >= 12 ? "PM" : "AM";
    const h12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${month} ${day}, ${year} ${h12}:${mm} ${ampm}`;
}

export function isStatusPropertyName(key: string): boolean {
    const lower = key.trim().toLowerCase();
    return lower === "status" || lower === "stage" || lower === "state";
}

export function formatUrlShort(value: string): string {
    const stripped = value.replace(/^https?:\/\/(www\.)?/i, "");
    if (stripped.length <= 42) return stripped;
    return `${stripped.slice(0, 26)}...${stripped.slice(-10)}`;
}

export function stringifyPropertyValue(value: unknown): string {
    if (value === null || value === undefined) return "";
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return String(value);
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
        return value.map((item) => String(item)).join(", ");
    }
    return "";
}

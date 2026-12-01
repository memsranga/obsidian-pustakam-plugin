import { stringifyPropertyValue } from "src/database/propertyTypes";
import type {
    DatabasePropertyType,
    DatabaseRow,
    FilterGroup,
    FilterOperator,
    FilterRule,
    SortRule,
} from "src/types";

export function getRowValue(row: DatabaseRow, propertyKey: string): unknown {
    if (propertyKey === "file.name") return row.title;
    if (propertyKey === "file.mtime") return row.mtime;
    if (propertyKey === "file.ctime") return row.ctime;
    return row.properties[propertyKey];
}

function isEmptyValue(value: unknown): boolean {
    if (value === null || value === undefined) return true;
    if (typeof value === "string") return value.trim() === "";
    if (Array.isArray(value)) return value.length === 0;
    return false;
}

function toTimestamp(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value !== "string" || !value.trim()) return null;
    const ms = Date.parse(value.trim());
    return Number.isNaN(ms) ? null : ms;
}

function toNumber(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value.trim());
        return Number.isNaN(parsed) ? null : parsed;
    }
    return null;
}

export function evaluateFilterRule(
    row: DatabaseRow,
    rule: FilterRule
): boolean {
    const raw = getRowValue(row, rule.property);
    const target = rule.value.trim().toLowerCase();

    switch (rule.operator) {
        case "is_empty":
            return isEmptyValue(raw);
        case "is_not_empty":
            return !isEmptyValue(raw);
        case "is_checked":
            return raw === true || raw === "true";
        case "is_unchecked":
            return raw !== true && raw !== "true";
        case "is": {
            if (Array.isArray(raw)) {
                return raw.some(
                    (item) => String(item).trim().toLowerCase() === target
                );
            }
            return stringifyPropertyValue(raw).trim().toLowerCase() === target;
        }
        case "is_not": {
            if (Array.isArray(raw)) {
                return !raw.some(
                    (item) => String(item).trim().toLowerCase() === target
                );
            }
            return stringifyPropertyValue(raw).trim().toLowerCase() !== target;
        }
        case "contains": {
            if (!target) return true;
            return stringifyPropertyValue(raw).toLowerCase().includes(target);
        }
        case "does_not_contain": {
            if (!target) return true;
            return !stringifyPropertyValue(raw).toLowerCase().includes(target);
        }
        case "gt": {
            const left = toNumber(raw);
            const right = toNumber(rule.value);
            return left !== null && right !== null && left > right;
        }
        case "gte": {
            const left = toNumber(raw);
            const right = toNumber(rule.value);
            return left !== null && right !== null && left >= right;
        }
        case "lt": {
            const left = toNumber(raw);
            const right = toNumber(rule.value);
            return left !== null && right !== null && left < right;
        }
        case "lte": {
            const left = toNumber(raw);
            const right = toNumber(rule.value);
            return left !== null && right !== null && left <= right;
        }
        case "before": {
            const left = toTimestamp(raw);
            const right = toTimestamp(rule.value);
            return left !== null && right !== null && left < right;
        }
        case "after": {
            const left = toTimestamp(raw);
            const right = toTimestamp(rule.value);
            return left !== null && right !== null && left > right;
        }
    }
}

export function evaluateFilterGroup(
    row: DatabaseRow,
    group: FilterGroup
): boolean {
    if (group.rules.length === 0) return true;
    if (group.conjunction === "or") {
        return group.rules.some((rule) => evaluateFilterRule(row, rule));
    }
    return group.rules.every((rule) => evaluateFilterRule(row, rule));
}

export function matchesSearchQuery(row: DatabaseRow, query: string): boolean {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return true;
    if (row.title.toLowerCase().includes(trimmed)) return true;
    for (const val of Object.values(row.properties)) {
        if (stringifyPropertyValue(val).toLowerCase().includes(trimmed)) {
            return true;
        }
    }
    return false;
}

function compareValues(a: unknown, b: unknown): number {
    const aEmpty = isEmptyValue(a);
    const bEmpty = isEmptyValue(b);
    if (aEmpty && bEmpty) return 0;
    if (aEmpty) return 1;
    if (bEmpty) return -1;

    if (typeof a === "boolean" && typeof b === "boolean") {
        return Number(a) - Number(b);
    }

    const aNum = toNumber(a);
    const bNum = toNumber(b);
    if (aNum !== null && bNum !== null) {
        return aNum - bNum;
    }

    const aDate = toTimestamp(a);
    const bDate = toTimestamp(b);
    if (
        aDate !== null &&
        bDate !== null &&
        typeof a === "string" &&
        typeof b === "string" &&
        /^\d{4}-\d{2}-\d{2}/.test(a) &&
        /^\d{4}-\d{2}-\d{2}/.test(b)
    ) {
        return aDate - bDate;
    }

    return stringifyPropertyValue(a).localeCompare(
        stringifyPropertyValue(b),
        undefined,
        { numeric: true, sensitivity: "base" }
    );
}

export function filterAndSortRows(
    rows: DatabaseRow[],
    filter: FilterGroup,
    sorts: SortRule[],
    searchQuery: string
): DatabaseRow[] {
    const filtered = rows.filter(
        (row) =>
            evaluateFilterGroup(row, filter) &&
            matchesSearchQuery(row, searchQuery)
    );

    if (sorts.length === 0) return filtered;

    return [...filtered].sort((a, b) => {
        for (const sort of sorts) {
            const left = getRowValue(a, sort.property);
            const right = getRowValue(b, sort.property);
            const cmp = compareValues(left, right);
            if (cmp !== 0) {
                return sort.direction === "DESC" ? -cmp : cmp;
            }
        }
        return a.title.localeCompare(b.title);
    });
}

export function getOperatorsForPropertyType(
    type: DatabasePropertyType
): { operator: FilterOperator; label: string; needsValue: boolean }[] {
    switch (type) {
        case "checkbox":
            return [
                {
                    operator: "is_checked",
                    label: "Is checked",
                    needsValue: false,
                },
                {
                    operator: "is_unchecked",
                    label: "Is unchecked",
                    needsValue: false,
                },
            ];
        case "number":
            return [
                { operator: "is", label: "=", needsValue: true },
                { operator: "is_not", label: "!=", needsValue: true },
                { operator: "gt", label: ">", needsValue: true },
                { operator: "gte", label: ">=", needsValue: true },
                { operator: "lt", label: "<", needsValue: true },
                { operator: "lte", label: "<=", needsValue: true },
                { operator: "is_empty", label: "Is empty", needsValue: false },
                {
                    operator: "is_not_empty",
                    label: "Is not empty",
                    needsValue: false,
                },
            ];
        case "date":
            return [
                { operator: "is", label: "Is", needsValue: true },
                { operator: "before", label: "Before", needsValue: true },
                { operator: "after", label: "After", needsValue: true },
                { operator: "is_empty", label: "Is empty", needsValue: false },
                {
                    operator: "is_not_empty",
                    label: "Is not empty",
                    needsValue: false,
                },
            ];
        case "select":
        case "multi_select":
            return [
                { operator: "is", label: "Is", needsValue: true },
                { operator: "is_not", label: "Is not", needsValue: true },
                { operator: "contains", label: "Contains", needsValue: true },
                {
                    operator: "does_not_contain",
                    label: "Does not contain",
                    needsValue: true,
                },
                { operator: "is_empty", label: "Is empty", needsValue: false },
                {
                    operator: "is_not_empty",
                    label: "Is not empty",
                    needsValue: false,
                },
            ];
        case "title":
        case "text":
        case "url":
            return [
                { operator: "contains", label: "Contains", needsValue: true },
                {
                    operator: "does_not_contain",
                    label: "Does not contain",
                    needsValue: true,
                },
                { operator: "is", label: "Is", needsValue: true },
                { operator: "is_not", label: "Is not", needsValue: true },
                { operator: "is_empty", label: "Is empty", needsValue: false },
                {
                    operator: "is_not_empty",
                    label: "Is not empty",
                    needsValue: false,
                },
            ];
    }
}

export function operatorNeedsValue(operator: FilterOperator): boolean {
    return (
        operator !== "is_empty" &&
        operator !== "is_not_empty" &&
        operator !== "is_checked" &&
        operator !== "is_unchecked"
    );
}

export function getOperatorLabel(operator: FilterOperator): string {
    switch (operator) {
        case "is":
            return "is";
        case "is_not":
            return "is not";
        case "contains":
            return "contains";
        case "does_not_contain":
            return "does not contain";
        case "is_empty":
            return "is empty";
        case "is_not_empty":
            return "is not empty";
        case "is_checked":
            return "is checked";
        case "is_unchecked":
            return "is unchecked";
        case "gt":
            return ">";
        case "gte":
            return ">=";
        case "lt":
            return "<";
        case "lte":
            return "<=";
        case "before":
            return "before";
        case "after":
            return "after";
    }
}

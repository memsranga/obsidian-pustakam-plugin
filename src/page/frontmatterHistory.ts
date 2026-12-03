export interface FrontmatterKeyChange {
    key: string;
    hadBefore: boolean;
    beforeValue: unknown;
    hasAfter: boolean;
    afterValue: unknown;
}

export interface FrontmatterHistoryEntry {
    changes: FrontmatterKeyChange[];
    label: string;
    bodyEditSeq: number;
}

const MAX_HISTORY_PER_FILE = 50;

function cloneValue(value: unknown): unknown {
    if (value === null || value === undefined || typeof value !== "object") {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map((item) => cloneValue(item));
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out[k] = cloneValue(v);
    }
    return out;
}

function valuesEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (
        a === null ||
        b === null ||
        typeof a !== "object" ||
        typeof b !== "object"
    ) {
        return false;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
            return false;
        }
        return a.every((item, idx) => valuesEqual(item, b[idx]));
    }
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every(
        (key) =>
            Object.prototype.hasOwnProperty.call(b, key) &&
            valuesEqual(
                (a as Record<string, unknown>)[key],
                (b as Record<string, unknown>)[key]
            )
    );
}

export function snapshotFrontmatter(
    fm: Record<string, unknown>
): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(fm)) {
        if (key === "position") continue;
        out[key] = cloneValue(val);
    }
    return out;
}

export function diffFrontmatter(
    before: Record<string, unknown>,
    after: Record<string, unknown>
): FrontmatterKeyChange[] {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const changes: FrontmatterKeyChange[] = [];
    for (const key of keys) {
        if (key === "position") continue;
        const hadBefore = Object.prototype.hasOwnProperty.call(before, key);
        const hasAfter = Object.prototype.hasOwnProperty.call(after, key);
        const beforeValue = before[key];
        const afterValue = after[key];
        if (hadBefore === hasAfter && valuesEqual(beforeValue, afterValue)) {
            continue;
        }
        changes.push({
            key,
            hadBefore,
            beforeValue: hadBefore ? cloneValue(beforeValue) : undefined,
            hasAfter,
            afterValue: hasAfter ? cloneValue(afterValue) : undefined,
        });
    }
    return changes;
}

export function applyFrontmatterChanges(
    fm: Record<string, unknown>,
    changes: readonly FrontmatterKeyChange[],
    direction: "undo" | "redo"
): void {
    for (const change of changes) {
        if (direction === "undo") {
            if (change.hadBefore) {
                fm[change.key] = cloneValue(change.beforeValue);
            } else {
                delete fm[change.key];
            }
        } else {
            if (change.hasAfter) {
                fm[change.key] = cloneValue(change.afterValue);
            } else {
                delete fm[change.key];
            }
        }
    }
}

interface FileHistoryState {
    undoStack: FrontmatterHistoryEntry[];
    redoStack: FrontmatterHistoryEntry[];
    bodyEditSeq: number;
}

export class FrontmatterHistory {
    private files = new Map<string, FileHistoryState>();

    private ensure(filePath: string): FileHistoryState {
        let state = this.files.get(filePath);
        if (!state) {
            state = { undoStack: [], redoStack: [], bodyEditSeq: 0 };
            this.files.set(filePath, state);
        }
        return state;
    }

    recordBodyEdit(filePath: string): void {
        const state = this.files.get(filePath);
        if (!state) return;
        state.bodyEditSeq += 1;
    }

    push(
        filePath: string,
        changes: FrontmatterKeyChange[],
        label: string
    ): void {
        if (changes.length === 0) return;
        const state = this.ensure(filePath);
        state.undoStack.push({
            changes,
            label,
            bodyEditSeq: state.bodyEditSeq,
        });
        if (state.undoStack.length > MAX_HISTORY_PER_FILE) {
            state.undoStack.shift();
        }
        state.redoStack.length = 0;
    }

    canUndo(filePath: string, focusInEditorBody: boolean): boolean {
        const state = this.files.get(filePath);
        if (!state || state.undoStack.length === 0) return false;
        if (!focusInEditorBody) return true;
        const top = state.undoStack[state.undoStack.length - 1];
        return top !== undefined && top.bodyEditSeq === state.bodyEditSeq;
    }

    canRedo(filePath: string, focusInEditorBody: boolean): boolean {
        const state = this.files.get(filePath);
        if (!state || state.redoStack.length === 0) return false;
        if (!focusInEditorBody) return true;
        const top = state.redoStack[state.redoStack.length - 1];
        return top !== undefined && top.bodyEditSeq === state.bodyEditSeq;
    }

    popUndo(filePath: string): FrontmatterHistoryEntry | null {
        const state = this.files.get(filePath);
        if (!state || state.undoStack.length === 0) return null;
        const entry = state.undoStack.pop();
        if (!entry) return null;
        state.redoStack.push({ ...entry, bodyEditSeq: state.bodyEditSeq });
        return entry;
    }

    popRedo(filePath: string): FrontmatterHistoryEntry | null {
        const state = this.files.get(filePath);
        if (!state || state.redoStack.length === 0) return null;
        const entry = state.redoStack.pop();
        if (!entry) return null;
        state.undoStack.push({ ...entry, bodyEditSeq: state.bodyEditSeq });
        return entry;
    }

    restorePopped(
        filePath: string,
        direction: "undo" | "redo",
        entry: FrontmatterHistoryEntry
    ): void {
        const state = this.ensure(filePath);
        if (direction === "undo") {
            state.redoStack.pop();
            state.undoStack.push(entry);
        } else {
            state.undoStack.pop();
            state.redoStack.push(entry);
        }
    }

    migratePath(oldPath: string, newPath: string): void {
        if (oldPath === newPath) return;
        const existing = this.files.get(oldPath);
        if (!existing) return;
        this.files.delete(oldPath);
        this.files.set(newPath, existing);
    }

    clearPath(filePath: string): void {
        this.files.delete(filePath);
    }
}

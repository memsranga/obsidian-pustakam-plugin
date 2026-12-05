import { Component, type App, type Editor, type TFile } from "obsidian";
import { setEditorLocked } from "./pageLock";

interface InternalMarkdownEditor extends Component {
    editor: Editor;
    editorEl: HTMLElement;
    sourceMode: boolean;
    set(text: string, clear: boolean): void;
    destroy(): void;
}

type InternalEditorCtor = new (
    app: App,
    containerEl: HTMLElement,
    owner: unknown
) => InternalMarkdownEditor;

interface EmbedRegistryLike {
    embedByExtension?: Record<
        string,
        (ctx: unknown, file: TFile | null, subpath: string) => unknown
    >;
}

interface ProbeEmbed extends Component {
    editable: boolean;
    showEditor(): void;
    editMode?: { destroy?: () => void };
}

let cachedEditorCtor: InternalEditorCtor | null | undefined;

function resolveEditorCtor(app: App): InternalEditorCtor | null {
    if (cachedEditorCtor !== undefined) return cachedEditorCtor;
    cachedEditorCtor = null;
    try {
        const registry = (
            app as unknown as { embedRegistry?: EmbedRegistryLike }
        ).embedRegistry;
        const createMd = registry?.embedByExtension?.md;
        if (typeof createMd !== "function") return null;

        const probeEl = createDiv();
        const embed = createMd(
            { app, containerEl: probeEl, state: {} },
            null,
            ""
        ) as ProbeEmbed;
        embed.load();
        embed.editable = true;
        embed.showEditor();

        const editMode = embed.editMode;
        const proto: unknown = editMode
            ? Object.getPrototypeOf(Object.getPrototypeOf(editMode))
            : undefined;
        const ctor = (proto as { constructor?: unknown } | undefined)
            ?.constructor;

        editMode?.destroy?.();
        embed.unload();
        probeEl.remove();

        if (typeof ctor === "function") {
            cachedEditorCtor = ctor as InternalEditorCtor;
        }
    } catch {
        cachedEditorCtor = null;
    }
    return cachedEditorCtor;
}

export interface EmbeddedLiveEditor {
    el: HTMLElement;
    getValue(): string;
    setValue(text: string): void;
    setReadOnly(locked: boolean): void;
    focus(): void;
    destroy(): void;
}

export function createEmbeddedLiveEditor(
    app: App,
    container: HTMLElement,
    file: TFile,
    initialText: string,
    onChange: (value: string) => void,
    locked = false
): EmbeddedLiveEditor | null {
    const resolved = resolveEditorCtor(app);
    if (!resolved) return null;
    const Base: InternalEditorCtor = resolved;

    let suppressChange = true;
    const owner = {
        app,
        get file() {
            return file;
        },
        get path() {
            return file.path;
        },
        getFile: () => file,
        getMode: () => "source" as const,
        editMode: null as InternalMarkdownEditor | null,
        get editor() {
            return owner.editMode?.editor;
        },
        hoverPopover: null,
        showSearch: () => {},
        toggleMode: () => {},
        syncScroll: () => {},
        onMarkdownScroll: () => {},
        onMarkdownFold: () => {},
        onFoldChange: () => {},
        getFoldInfo: () => null,
    };

    class PeekLiveEditor extends Base {
        updateBottomPadding(): void {}

        onUpdate(update: { docChanged: boolean }, changed: boolean): void {
            (
                Base.prototype as unknown as {
                    onUpdate(u: unknown, c: boolean): void;
                }
            ).onUpdate.call(this, update, changed);
            if (!suppressChange && update.docChanged) {
                onChange(this.editor.getValue());
            }
        }
    }

    const comp = new Component();
    let instance: InternalMarkdownEditor;
    try {
        instance = new PeekLiveEditor(app, container, owner);
        owner.editMode = instance;
        comp.load();
        comp.addChild(instance);
        instance.sourceMode = false;
        instance.set(initialText, true);
        setEditorLocked(instance.editor, locked);
        suppressChange = false;
    } catch {
        comp.unload();
        container.empty();
        return null;
    }

    let prevActive: typeof app.workspace.activeEditor = null;
    const onFocusIn = () => {
        if (app.workspace.activeEditor === owner) return;
        prevActive = app.workspace.activeEditor;
        app.workspace.activeEditor = owner;
    };
    const onFocusOut = (event: FocusEvent) => {
        const nextTarget = event.relatedTarget as Node | null;
        if (nextTarget && instance.editorEl.contains(nextTarget)) return;
        if (app.workspace.activeEditor === owner) {
            app.workspace.activeEditor = prevActive;
        }
    };
    instance.editorEl.addEventListener("focusin", onFocusIn);
    instance.editorEl.addEventListener("focusout", onFocusOut);

    return {
        el: instance.editorEl,
        getValue: () => instance.editor.getValue(),
        setValue: (text: string) => {
            if (instance.editor.getValue() === text) return;
            suppressChange = true;
            instance.set(text, true);
            suppressChange = false;
        },
        focus: () => instance.editor.focus(),
        setReadOnly: (nextLocked: boolean) =>
            setEditorLocked(instance.editor, nextLocked),
        destroy: () => {
            instance.editorEl.removeEventListener("focusin", onFocusIn);
            instance.editorEl.removeEventListener("focusout", onFocusOut);
            if (app.workspace.activeEditor === owner) {
                app.workspace.activeEditor = prevActive;
            }
            try {
                instance.destroy();
            } catch {
                // ignore teardown errors
            }
            comp.unload();
            container.empty();
        },
    };
}

// @vitest-environment happy-dom

import { EditorState, Prec, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { Editor } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setEditorLocked, setTaskCheckboxesLocked } from "src/editor/pageLock";

let view: EditorView | null = null;

afterEach(() => {
    view?.destroy();
    view = null;
    document.body.replaceChildren();
});

describe("page locking", () => {
    it("blocks typing, paste, deletion and undo while preserving selection and external updates", () => {
        view = new EditorView({
            state: EditorState.create({
                doc: "Original article",
                extensions: [Prec.highest(EditorView.editable.of(true))],
            }),
            parent: document.body,
        });
        const editor = { cm: view } as unknown as Editor;
        setEditorLocked(editor, true);
        expect(view.state.readOnly).toBe(true);
        expect(view.contentDOM.getAttribute("contenteditable")).toBe("false");

        for (const userEvent of [
            "input.type",
            "input.paste",
            "input.drop",
            "delete.backward",
            "undo",
            "redo",
        ]) {
            view.dispatch({
                changes: { from: 0, to: 8, insert: "Changed" },
                userEvent,
            });
            expect(view.state.doc.toString()).toBe("Original article");
        }
        view.dispatch({ selection: { anchor: 0, head: 8 } });
        expect(view.state.sliceDoc(0, view.state.selection.main.to)).toBe(
            "Original"
        );
        view.dispatch({
            changes: {
                from: 0,
                to: view.state.doc.length,
                insert: "Externally updated article",
            },
        });
        expect(view.state.doc.toString()).toBe("Externally updated article");
        view.dispatch({
            changes: {
                from: 0,
                to: view.state.doc.length,
                insert: "Remote update",
            },
            userEvent: "input",
            annotations: Transaction.remote.of(true),
        });
        expect(view.state.doc.toString()).toBe("Remote update");
        view.dispatch({
            changes: {
                from: 0,
                to: view.state.doc.length,
                insert: "Frontmatter sync update",
            },
            userEvent: "set",
        });
        expect(view.state.doc.toString()).toBe("Frontmatter sync update");

        setEditorLocked(editor, false);
        expect(view.state.readOnly).toBe(false);
        expect(view.contentDOM.getAttribute("contenteditable")).toBe("true");
        view.dispatch({
            changes: { from: 0, to: 11, insert: "Manual" },
            userEvent: "input.type",
        });
        expect(view.state.doc.toString()).toBe("Manual sync update");
    });

    it("reapplies locking after the host replaces the editor state", () => {
        view = new EditorView({ parent: document.body });
        const editor = { cm: view } as unknown as Editor;
        setEditorLocked(editor, true);
        view.setState(EditorState.create({ doc: "Reopened article" }));
        setEditorLocked(editor, true);
        expect(view.state.readOnly).toBe(true);
        view.dispatch({
            changes: { from: 0, insert: "X" },
            userEvent: "input",
        });
        expect(view.state.doc.toString()).toBe("Reopened article");
    });

    it("blocks shortcut commands without user-event tags but allows later vault updates", async () => {
        view = new EditorView({
            state: EditorState.create({ doc: "Article" }),
            parent: document.body,
        });
        const editor = { cm: view } as unknown as Editor;
        setEditorLocked(editor, true);
        const shortcut = (): void => {
            view!.dispatch({ changes: { from: 0, insert: "**" } });
        };
        view.dom.addEventListener("keydown", shortcut);
        view.contentDOM.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "b",
                metaKey: true,
                bubbles: true,
            })
        );
        expect(view.state.doc.toString()).toBe("Article");
        await Promise.resolve();
        view.dispatch({ changes: { from: 0, insert: "Updated " } });
        expect(view.state.doc.toString()).toBe("Updated Article");
        setEditorLocked(editor, false);
        view.contentDOM.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "b",
                metaKey: true,
                bubbles: true,
            })
        );
        expect(view.state.doc.toString()).toBe("**Updated Article");
    });

    it("blocks task checkbox changes in reading view and restores them on unlock", () => {
        const root = document.createElement("div");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "task-list-item-checkbox";
        root.appendChild(checkbox);
        document.body.appendChild(root);
        const change = vi.fn();
        checkbox.addEventListener("click", change);
        setTaskCheckboxesLocked(root, true);
        checkbox.click();
        expect(checkbox.checked).toBe(false);
        expect(change).not.toHaveBeenCalled();
        setTaskCheckboxesLocked(root, false);
        checkbox.click();
        expect(checkbox.checked).toBe(true);
        expect(change).toHaveBeenCalledOnce();
    });
});

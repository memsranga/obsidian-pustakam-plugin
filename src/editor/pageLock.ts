import {
    Compartment,
    EditorState,
    Prec,
    StateEffect,
    Transaction,
} from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";
import type { Editor } from "obsidian";

const locks = new WeakMap<
    EditorView,
    { compartment: Compartment; locked: boolean }
>();
const checkboxLocks = new WeakMap<HTMLElement, (event: MouseEvent) => void>();

export function setTaskCheckboxesLocked(
    root: HTMLElement,
    locked: boolean
): void {
    const listener = checkboxLocks.get(root);
    if (listener && !locked) {
        root.removeEventListener("click", listener, true);
        checkboxLocks.delete(root);
    } else if (!listener && locked) {
        const block = (event: MouseEvent): void => {
            const target = event.target as Element | null;
            if (!target?.closest("input.task-list-item-checkbox")) return;
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        root.addEventListener("click", block, true);
        checkboxLocks.set(root, block);
    }
}

export function setEditorLocked(editor: Editor, locked: boolean): void {
    const view = (editor as Editor & { cm?: EditorView }).cm;
    if (!view) return;
    setTaskCheckboxesLocked(view.dom, locked);
    const current = locks.get(view);
    const configured = current?.compartment.get(view.state) !== undefined;
    if ((configured && current?.locked === locked) || (!current && !locked))
        return;
    const compartment = current?.compartment ?? new Compartment();
    let handlingInput = false;
    const extension = locked
        ? [
              Prec.highest(EditorState.readOnly.of(true)),
              Prec.highest(EditorView.editable.of(false)),
              Prec.highest(
                  EditorView.contentAttributes.of({ contenteditable: "false" })
              ),
              ViewPlugin.define((lockedView) => {
                  const win = lockedView.dom.ownerDocument.defaultView;
                  const events = [
                      "keydown",
                      "beforeinput",
                      "paste",
                      "cut",
                      "drop",
                  ];
                  const onInput = (event: Event): void => {
                      const target = event.target as Node | null;
                      if (!target?.nodeType || !lockedView.dom.contains(target))
                          return;
                      handlingInput = true;
                      queueMicrotask(() => {
                          handlingInput = false;
                      });
                  };
                  for (const event of events)
                      win?.addEventListener(event, onInput, true);
                  return {
                      destroy: () => {
                          for (const event of events)
                              win?.removeEventListener(event, onInput, true);
                      },
                  };
              }),
              EditorState.transactionFilter.of((transaction) => {
                  if (!locked || !transaction.docChanged) return transaction;
                  if (transaction.annotation(Transaction.remote))
                      return transaction;
                  const userEvent = transaction.annotation(
                      Transaction.userEvent
                  );
                  if (userEvent === "set") return transaction;
                  return handlingInput || userEvent !== undefined
                      ? []
                      : transaction;
              }),
          ]
        : [];
    locks.set(view, { compartment, locked });
    view.dispatch({
        effects: configured
            ? compartment.reconfigure(extension)
            : StateEffect.appendConfig.of(compartment.of(extension)),
    });
}

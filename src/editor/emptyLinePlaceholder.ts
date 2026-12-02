import { RangeSetBuilder, type Extension } from "@codemirror/state";
import {
    Decoration,
    EditorView,
    ViewPlugin,
    WidgetType,
    type DecorationSet,
    type ViewUpdate,
} from "@codemirror/view";

class PlaceholderWidget extends WidgetType {
    constructor(
        private text: string,
        private cls: string
    ) {
        super();
    }

    eq(other: PlaceholderWidget): boolean {
        return other.text === this.text && other.cls === this.cls;
    }

    toDOM(): HTMLElement {
        return createSpan({
            cls: this.cls,
            text: this.text,
            attr: { "aria-hidden": "true" },
        });
    }

    ignoreEvent(): boolean {
        return true;
    }
}

const EMPTY_WIDGET = Decoration.widget({
    widget: new PlaceholderWidget(
        "Press / to insert blocks",
        "pustakam-cm-placeholder"
    ),
    side: 1,
});

const SLASH_WIDGET = Decoration.widget({
    widget: new PlaceholderWidget(
        "Type to search",
        "pustakam-cm-slash-placeholder"
    ),
    side: 1,
});

function hasFrontmatterCloseBefore(
    view: EditorView,
    lineNumber: number
): boolean {
    for (let i = 2; i < lineNumber; i++) {
        if (view.state.doc.line(i).text.trim() === "---") {
            return true;
        }
    }
    return false;
}

function buildDecorations(
    view: EditorView,
    enabled: () => boolean
): DecorationSet {
    if (!enabled() || !view.hasFocus) return Decoration.none;
    const sel = view.state.selection.main;
    if (!sel.empty) return Decoration.none;

    const line = view.state.doc.lineAt(sel.head);
    const builder = new RangeSetBuilder<Decoration>();

    if (line.text.length === 0) {
        const firstLine = view.state.doc.line(1);
        const insideFrontmatter =
            firstLine.text.trim() === "---" &&
            line.number > 1 &&
            !hasFrontmatterCloseBefore(view, line.number);
        if (!insideFrontmatter) {
            builder.add(sel.head, sel.head, EMPTY_WIDGET);
        }
    } else if (line.text === "/" && sel.head === line.to) {
        builder.add(sel.head, sel.head, SLASH_WIDGET);
    }

    return builder.finish();
}

export function createEmptyLinePlaceholderExtension(
    isEnabled: () => boolean
): Extension {
    return ViewPlugin.fromClass(
        class {
            decorations: DecorationSet;
            private lastEnabled: boolean;

            constructor(view: EditorView) {
                this.lastEnabled = isEnabled();
                this.decorations = buildDecorations(view, isEnabled);
            }

            update(update: ViewUpdate): void {
                const enabled = isEnabled();
                if (
                    enabled !== this.lastEnabled ||
                    update.docChanged ||
                    update.selectionSet ||
                    update.focusChanged
                ) {
                    this.lastEnabled = enabled;
                    this.decorations = buildDecorations(update.view, isEnabled);
                }
            }
        },
        {
            decorations: (plugin) => plugin.decorations,
        }
    );
}

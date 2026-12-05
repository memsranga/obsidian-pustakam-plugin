export type FocusBlockKind =
    | "heading"
    | "paragraph"
    | "list-item"
    | "quote"
    | "code"
    | "figure"
    | "table"
    | "divider";

export const PROSE_KINDS: ReadonlySet<FocusBlockKind> = new Set([
    "heading",
    "paragraph",
    "list-item",
    "quote",
    "figure",
]);

export type FocusMarkKind =
    | "link"
    | "wikilink"
    | "strong"
    | "em"
    | "code"
    | "del"
    | "highlight"
    | "sup"
    | "sub";

export interface FocusInlineMark {
    kind: FocusMarkKind;
    start: number;
    end: number;
    href?: string;
}

export interface FocusListInfo {
    ordered: boolean;
    depth: number;
    index: number;
}

export interface FocusFigureInfo {
    src?: string;
    embedTarget?: string;
    alt?: string;
}

export interface FocusBlock {
    id: string;
    kind: FocusBlockKind;
    start: number;
    end: number;
    sentenceIds: string[];
    marks: FocusInlineMark[];
    level?: number;
    list?: FocusListInfo;
    figure?: FocusFigureInfo;
    table?: { rows: string[][] };
    code?: { language?: string };
}

export interface FocusSentence {
    id: string;
    index: number;
    blockId: string;
    start: number;
    end: number;
}

export interface FocusDocument {
    title: string;
    titleBlockId: string | null;
    text: string;
    blocks: FocusBlock[];
    sentences: FocusSentence[];
    wordCount: number;
}

export interface FocusDocumentIndex {
    doc: FocusDocument;
    blockById: ReadonlyMap<string, FocusBlock>;
    sentenceById: ReadonlyMap<string, FocusSentence>;
}

export function indexFocusDocument(doc: FocusDocument): FocusDocumentIndex {
    return {
        doc,
        blockById: new Map(doc.blocks.map((block) => [block.id, block])),
        sentenceById: new Map(
            doc.sentences.map((sentence) => [sentence.id, sentence])
        ),
    };
}

export const PEACEFUL_READER_CONFIG = {
    fontStack:
        '"Inter", var(--font-interface), system-ui, -apple-system, sans-serif',
    fontSizePx: 20,
    letterSpacingEm: 0,
    wordSpacingEm: 0,
    lineHeight: 1.6,
    columnWidthCh: 65,
    paragraphSpacingEm: 1,
    ruler: {
        enabled: true,
        style: "underline" as const,
        lightbox: true,
        span: "full" as const,
        lightboxLines: 5,
        follow: "mouse" as const,
    },
    highlight: {
        hover: true,
    },
} as const;

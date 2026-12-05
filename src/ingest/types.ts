export type IngestBlockKind =
    | "heading"
    | "paragraph"
    | "list-item"
    | "quote"
    | "code"
    | "figure"
    | "table"
    | "math"
    | "reference";

export type IngestMarkKind =
    "link" | "em" | "strong" | "code" | "math" | "sup" | "sub";

export interface IngestInlineMark {
    kind: IngestMarkKind;
    start: number;
    end: number;
    href?: string;
    tex?: string;
}

export interface IngestListInfo {
    ordered: boolean;
    depth: number;
    index: number;
}

export interface IngestBlock {
    kind: IngestBlockKind;
    text: string;
    marks?: IngestInlineMark[];
    level?: number;
    list?: IngestListInfo;
    figure?: { src?: string; alt?: string };
    table?: { rows: string[][]; caption?: string };
    code?: { language?: string };
    math?: { tex?: string };
}

export interface IngestFetchResult {
    status: number;
    finalUrl: string;
    contentType: string;
    body: Uint8Array;
}

export interface ImportedArticle {
    title: string;
    url: string;
    byline?: string;
    siteName?: string;
    importWarning?: string;
    blocks: IngestBlock[];
    method: "arxiv" | "x" | "readability" | "candidate";
}

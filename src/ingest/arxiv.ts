const NEW_STYLE = /(\d{4}\.\d{4,5})(v\d+)?/;
const OLD_STYLE = /([a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?/;

export interface ArxivId {
    id: string;
    version?: string;
}

export function parseArxivId(input: string): ArxivId | null {
    const value = input.trim();
    const bare = /^arxiv:\s*(.+)$/i.exec(value)?.[1];
    if (bare) return matchId(bare);
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return null;
    }
    if (!/(^|\.)arxiv\.org$/i.test(url.hostname)) return null;
    const path = /^\/(?:abs|pdf|html|format)\/(.+?)(?:\.pdf)?\/?$/.exec(
        url.pathname
    )?.[1];
    return path ? matchId(path) : null;
}

function matchId(text: string): ArxivId | null {
    const match = new RegExp(
        `^(?:${NEW_STYLE.source}|${OLD_STYLE.source})$`
    ).exec(text.trim());
    if (!match) return null;
    const id = match[1] ?? match[3];
    const version = match[2] ?? match[4];
    return id ? { id, ...(version && { version }) } : null;
}

export function arxivUrls(paper: ArxivId): {
    abs: string;
    html: string;
    pdf: string;
} {
    const full = `${paper.id}${paper.version ?? ""}`;
    return {
        abs: `https://arxiv.org/abs/${full}`,
        html: `https://arxiv.org/html/${full}`,
        pdf: `https://arxiv.org/pdf/${full}`,
    };
}

export function isArxivHtmlRendering(html: string): boolean {
    return (
        html.includes("ltx_document") &&
        !/No HTML for|HTML is not available/i.test(html.slice(0, 20000))
    );
}

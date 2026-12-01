export function splitFrontmatter(content: string): {
    fm: string;
    body: string;
} {
    const match = /^(---\r?\n(?:[\s\S]*?\r?\n)?---(?:\r?\n|$))/.exec(content);
    if (!match || !match[1]) {
        return { fm: "", body: content };
    }
    return {
        fm: match[1],
        body: content.slice(match[1].length),
    };
}

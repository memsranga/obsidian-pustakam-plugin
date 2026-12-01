import type { SlashCommandItem } from "src/types";

export const SLASH_COMMANDS: SlashCommandItem[] = [
    {
        id: "text",
        title: "Text",
        subtitle: "Start writing with plain text",
        category: "Basic blocks",
        keywords: ["p", "paragraph", "plain", "text"],
        icon: "type",
        action: { kind: "insert", template: "" },
    },
    {
        id: "h1",
        title: "Heading 1",
        subtitle: "Big section heading",
        category: "Basic blocks",
        keywords: ["h1", "heading", "title", "big", "#"],
        icon: "heading-1",
        shortcut: "#",
        action: { kind: "insert", template: "# " },
    },
    {
        id: "h2",
        title: "Heading 2",
        subtitle: "Medium section heading",
        category: "Basic blocks",
        keywords: ["h2", "heading", "subtitle", "##"],
        icon: "heading-2",
        shortcut: "##",
        action: { kind: "insert", template: "## " },
    },
    {
        id: "h3",
        title: "Heading 3",
        subtitle: "Small section heading",
        category: "Basic blocks",
        keywords: ["h3", "heading", "small", "###"],
        icon: "heading-3",
        shortcut: "###",
        action: { kind: "insert", template: "### " },
    },
    {
        id: "h4",
        title: "Heading 4",
        subtitle: "Sub-section heading",
        category: "Basic blocks",
        keywords: ["h4", "heading", "tiny", "####"],
        icon: "heading-4",
        shortcut: "####",
        action: { kind: "insert", template: "#### " },
    },
    {
        id: "bullet",
        title: "Bulleted list",
        subtitle: "Create a simple bulleted list",
        category: "Basic blocks",
        keywords: ["bullet", "ul", "list", "-"],
        icon: "list",
        shortcut: "-",
        action: { kind: "insert", template: "- " },
    },
    {
        id: "numbered",
        title: "Numbered list",
        subtitle: "Create a list with numbering",
        category: "Basic blocks",
        keywords: ["numbered", "ol", "ordered", "1."],
        icon: "list-ordered",
        shortcut: "1.",
        action: { kind: "insert", template: "1. " },
    },
    {
        id: "todo",
        title: "To-do list",
        subtitle: "Track tasks with a checkbox",
        category: "Basic blocks",
        keywords: ["todo", "task", "checkbox", "check", "[]"],
        icon: "check-square",
        shortcut: "[]",
        action: { kind: "insert", template: "- [ ] " },
    },
    {
        id: "toggle",
        title: "Toggle list",
        subtitle: "Collapsible toggle block",
        category: "Basic blocks",
        keywords: ["toggle", "collapse", "fold", "dropdown", "details"],
        icon: "chevron-right-square",
        action: {
            kind: "insert",
            template: "> [!toggle]- Toggle title\n> Hidden content\n",
            cursorOffset: 14,
        },
    },
    {
        id: "quote",
        title: "Quote",
        subtitle: "Capture a quote",
        category: "Basic blocks",
        keywords: ["quote", "blockquote", ">"],
        icon: "quote",
        shortcut: ">",
        action: { kind: "insert", template: "> " },
    },
    {
        id: "divider",
        title: "Divider",
        subtitle: "Visually divide blocks",
        category: "Basic blocks",
        keywords: ["divider", "hr", "line", "separator", "---"],
        icon: "minus",
        shortcut: "---",
        action: { kind: "insert", template: "---\n\n" },
    },
    {
        id: "code",
        title: "Code",
        subtitle: "Capture a code snippet",
        category: "Basic blocks",
        keywords: ["code", "snippet", "pre", "fence"],
        icon: "code-2",
        shortcut: "```",
        action: { kind: "insert", template: "```\n\n```", cursorOffset: 4 },
    },
    {
        id: "table",
        title: "Table",
        subtitle: "Add a simple tabular block",
        category: "Basic blocks",
        keywords: ["table", "grid", "columns", "rows"],
        icon: "table",
        action: {
            kind: "insert",
            template:
                "| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n",
            cursorOffset: 2,
        },
    },
    {
        id: "callout",
        title: "Callout",
        subtitle: "Make writing stand out",
        category: "Callouts & colors",
        keywords: ["callout", "note", "info", "box", "banner"],
        icon: "message-square-text",
        action: {
            kind: "insert",
            template: "> [!note] \n> ",
            cursorOffset: 10,
        },
    },
    {
        id: "callout-tip",
        title: "Tip callout",
        subtitle: "Highlight a helpful tip",
        category: "Callouts & colors",
        keywords: ["tip", "callout", "green", "hint"],
        icon: "lightbulb",
        action: {
            kind: "insert",
            template: "> [!tip] \n> ",
            cursorOffset: 9,
        },
    },
    {
        id: "callout-warning",
        title: "Warning callout",
        subtitle: "Highlight an important warning",
        category: "Callouts & colors",
        keywords: ["warning", "caution", "callout", "yellow", "orange"],
        icon: "alert-triangle",
        action: {
            kind: "insert",
            template: "> [!warning] \n> ",
            cursorOffset: 13,
        },
    },
    {
        id: "callout-danger",
        title: "Danger callout",
        subtitle: "Highlight a critical alert",
        category: "Callouts & colors",
        keywords: ["danger", "error", "red", "callout", "alert"],
        icon: "alert-octagon",
        action: {
            kind: "insert",
            template: "> [!danger] \n> ",
            cursorOffset: 12,
        },
    },
    {
        id: "highlight",
        title: "Yellow highlight",
        subtitle: "Highlight inline text in yellow",
        category: "Callouts & colors",
        keywords: ["highlight", "mark", "yellow", "color", "background"],
        icon: "highlighter",
        action: { kind: "insert", template: "====", cursorOffset: 2 },
    },
    {
        id: "subpage",
        title: "Page",
        subtitle: "Embed a nested sub-page inside this page",
        category: "Pages & databases",
        keywords: ["page", "subpage", "child", "nest", "new"],
        icon: "file-plus-2",
        action: { kind: "create-subpage" },
    },
    {
        id: "database",
        title: "Database - Full page",
        subtitle: "Create a new database (.base)",
        category: "Pages & databases",
        keywords: ["database", "db", "base", "table", "board", "gallery"],
        icon: "database",
        action: { kind: "create-database" },
    },
    {
        id: "embed-database",
        title: "Linked database view",
        subtitle: "Embed an existing database inline",
        category: "Pages & databases",
        keywords: ["linked", "embed", "database", "view", "base"],
        icon: "table-2",
        action: { kind: "embed-database" },
    },
    {
        id: "date-today",
        title: "Today's date",
        subtitle: "Insert today's ISO date",
        category: "Pages & databases",
        keywords: ["date", "today", "now", "calendar"],
        icon: "calendar",
        action: { kind: "insert-date", offsetDays: 0 },
    },
    {
        id: "date-tomorrow",
        title: "Tomorrow's date",
        subtitle: "Insert tomorrow's ISO date",
        category: "Pages & databases",
        keywords: ["tomorrow", "date", "calendar"],
        icon: "calendar-plus",
        action: { kind: "insert-date", offsetDays: 1 },
    },
];

export function filterSlashCommands(query: string): SlashCommandItem[] {
    const q = query.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;

    const scored: { item: SlashCommandItem; score: number }[] = [];
    for (const item of SLASH_COMMANDS) {
        const title = item.title.toLowerCase();
        const subtitle = item.subtitle.toLowerCase();
        const id = item.id.toLowerCase();

        let score = 0;
        if (id === q || title === q) {
            score = 100;
        } else if (title.startsWith(q) || id.startsWith(q)) {
            score = 80;
        } else if (item.keywords.some((kw) => kw === q)) {
            score = 75;
        } else if (item.keywords.some((kw) => kw.startsWith(q))) {
            score = 60;
        } else if (title.includes(q)) {
            score = 45;
        } else if (
            item.keywords.some((kw) => kw.includes(q)) ||
            subtitle.includes(q)
        ) {
            score = 25;
        }

        if (score > 0) {
            scored.push({ item, score });
        }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map((entry) => entry.item);
}

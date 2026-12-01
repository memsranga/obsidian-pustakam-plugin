# Pustakam

Pustakam transforms Obsidian into your favorite editor and workspace. It separates visual theme presets from workspace features so you can switch looks or add new editor themes over time while keeping all notes as local Markdown and `.base` files.

Currently available theme presets: **Notion** (Light and Dark) and **VS Code** (Dark Modern and Light Modern). Additional presets such as Evernote can be added through the theme registry without changing core features.

## Features

- **Pluggable workspace themes.** Choose **Notion** or **VS Code** from **Settings > Pustakam > Theme**, or turn off **Enable Pustakam theme** to keep Obsidian's own theme untouched while still using Pustakam's sidebar, databases, and slash commands.
  - **Notion:** Centered readable pages, cover/icon headers, rounded pill tabs, subtle warm surfaces, and clean sidebar navigation.
  - **VS Code:** Dark Modern and Light Modern palettes, 48px left Activity Bar, 22px bottom Status Bar, sharp flush editor tabs with a top accent bar, compact Explorer tree, 24px breadcrumb bar, full-width monospace Markdown editor, IntelliSense-style slash menu, top-anchored Quick Open, and split-tab or new-tab database row opening (no peek popups).
- **Nested page sidebar.** Collapses folder-notes (`Folder/Folder.md` and `Folder/Folder.base`) into single expandable pages, with Favorites, Recents, drag-and-drop nesting, inline rename, subpage creation, and `Cmd/Ctrl+Click` to open pages in a new tab.
- **Page headers and typography.** Adds covers, emoji or Lucide icons, wrapping inline titles, editable frontmatter properties, and per-page font (`Default`, `Serif`, `Mono`), small text, full width, and page lock settings stored in YAML frontmatter (`pustakam-*`).
- **Breadcrumb top bar.** Replaces Obsidian's view header with back/forward navigation, nested breadcrumbs, last-edited timestamps, copy link, favorites, and a page style menu.
- **Slash commands.** Type `/` on any line to insert headings, to-do lists, toggles, callouts, tables, subpages, dates, or inline database views (`pustakam-db` code blocks).
- **Databases over `.base` files.** Renders `.base` files with Table, Board, Gallery, and List views, AND/OR filters, multi-column sorting, resizable columns, inline cell editors, and view tabs while keeping `.base` YAML compatible with Obsidian Bases.
- **Per-tab Side Peek and Center Peek drawers.** Open database rows or pages in a resizable Side Peek drawer or Center Peek modal scoped to the active tab, powered by Obsidian's Live Preview editor.
- **Quick Find.** Fuzzy search across pages and databases with recent-first ordering and `Cmd/Ctrl+Enter` to open in a new tab.

## Requirements

- Obsidian `1.13.0` or later.

## Installation

### From source

1. Clone this repository and install dependencies:

   ```bash
   git clone https://github.com/memsranga/obsidian-pustakam-plugin.git
   cd obsidian-pustakam-plugin
   npm install
   npm run build
   ```

2. Copy or symlink `manifest.json`, `main.js`, and `styles.css` (or the repository directory) into `<your-vault>/.obsidian/plugins/pustakam/`.
3. Enable **Pustakam** under **Settings > Community plugins**.

## Development

```bash
npm run dev      # Watch TypeScript, Svelte, and SCSS changes
npm run build    # Production build (main.js and styles.css)
npm run all      # Type check, svelte-check, Prettier check, ESLint, and Vitest
npm run test     # Run unit tests
```

## Adding a new theme

1. Add the theme identifier to `WorkspaceTheme` in `src/types.ts`.
2. Register its label and body class in `WORKSPACE_THEMES` in `src/themes/themeRegistry.ts`.
3. Create a token partial in `src/styles/themes/_<name>.scss` scoped to `body.pustakam-theme.pustakam-theme-<name>` and import it in `src/styles/theme.scss`.

## License

Licensed under the [MIT License](LICENSE).

# Pustakam

Pustakam turns Obsidian into a calm, structured workspace with Notion Light and Dark and VS Code Dark Modern and Light Modern themes. All of your notes stay plain local Markdown and standard `.base` files on disk.

![Pustakam comparison demo showing Obsidian, Notion Light and Dark, and VS Code Light and Dark across pages, databases, Side Peek and Split Tabs, Tether Focus Read with annotations, slash commands, and Quick Find](docs/demo.gif)

## Features

- **Pluggable light and dark themes.** Choose Notion or VS Code in **Settings > Pustakam > Theme**, or disable the workspace theme to keep Obsidian's own look. VS Code adds a compact Explorer tree, Activity Bar, flush editor tabs, a full-width monospace editor, and top-anchored Quick Open.
- **Nested page sidebar.** Nest pages inside pages with Favorites, Recents, drag-and-drop organization, inline rename, and one-click subpages.
- **Page headers and typography.** Add covers, emoji or Lucide icons, inline properties, and per-page typography controls for Sans, Serif, Mono, small text, full width, and page lock.
- **Breadcrumb top bar.** Move around with back and forward buttons, nested page breadcrumbs, last-edited status, copy link, favorites, and a page style menu.
- **Slash commands.** Type `/` on any line to insert headings, checklists, toggles, callouts, tables, subpages, dates, or inline databases. Slash commands default off in VS Code and can be enabled per theme in Settings.
- **Databases over `.base` files.** Switch between Table, Board, Gallery, and List views with filters, multi-column sorting, resizable columns, and inline cell editing while staying compatible with Obsidian Bases.
- **Side Peek and Center Peek.** Open any page or database entry in a resizable side drawer or centered modal without losing your place. VS Code opens entries in split tabs or new tabs instead of peek drawers.
- **Quick Find.** Jump to any page or database with fuzzy search and recent-first ordering.
- **Tether reading mode.** Optional toggle in Settings that enables Focus Read, a full-window reading view with a toggleable 5-line lightbox ruler and sentence plus word hover highlights, along with web, arXiv, and manual Markdown or plain-text note import into the current page, a linked subpage, or the vault root.
- **Tether annotations.** Select text in Focus Read to save a highlight or comment. Open the annotations panel to edit comments or delete annotations. Annotations stay in the note's `tether_annotations` frontmatter, separate from the article body.
- **Locked article pages.** Newly generated Tether pages are locked by default. Select **Unlock to edit** to change the article. Selection, copying, and annotations still work while locked. Imports into an existing note preserve its current lock setting.

## Requirements

- Obsidian 1.13.0 or later on desktop or mobile.

## Installation

1. Download `main.js`, `styles.css`, and `manifest.json` from the latest GitHub Release, or build from source with `npm install && npm run build`.
2. Copy those three files into `<your-vault>/.obsidian/plugins/pustakam/`.
3. Enable **Pustakam** under **Settings > Community plugins**.

## License

Licensed under the [MIT License](LICENSE).

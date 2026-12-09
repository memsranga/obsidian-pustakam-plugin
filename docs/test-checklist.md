# Pustakam test checklist

Living verification checklist for feature changes and releases. Check off each flow after verifying it on a change, and add new rows whenever a feature or bug fix introduces new behavior.

## Automated commands

- Unit, type, format, and lint checks: `npm run all`
- Production bundle: `npm run build`
- Desktop real-app E2E (Notion Light/Dark, VS Code Light/Dark): `npm run test:e2e`
- Mobile emulation E2E (390x844 phone viewport, Notion Light and VS Code Dark): `npm run test:e2e:mobile`
- Full E2E pass (desktop and mobile): `npm run test:e2e:all`

Coverage labels: `[Unit]` Vitest, `[E2E-D]` Desktop Obsidian E2E, `[E2E-M]` Mobile emulation E2E, `[Manual]` Manual check required.

## 1. Build, types, lint, and static checks

- [x] TypeScript check passes (`npm run tsc`) `[Unit]`
- [x] Svelte type and template check passes (`npm run svelte`) `[Unit]`
- [x] Prettier formatting check passes (`npm run format`) `[Unit]`
- [x] ESLint and `eslint-plugin-obsidianmd` checks pass (`npm run lint`) `[Unit]`
- [x] Production esbuild and Sass bundle succeeds (`npm run build`) `[Unit]`

## 2. Themes and workspace shell

- [x] Notion Light and Notion Dark apply workspace styling, page header, and ribbon visibility rules `[E2E-D]`
- [x] VS Code Light and VS Code Dark apply Activity Bar, Explorer styling, flush tabs, full-width monospace editor, and hidden Pustakam page header `[E2E-D]`
- [x] Internal frontmatter keys (`pustakam-*`, `tether`, `tether_annotations`) stay hidden in Obsidian's native Properties view while user properties remain visible `[E2E-D]`
- [ ] Disabling "Enable Pustakam theme" restores native Obsidian styling cleanly `[Manual]`
- [ ] Switching themes on popout windows updates themed documents and cleans up listeners on close `[Manual]`
- [ ] Reset preferences to defaults keeps favorites, expanded folders, and recents `[Manual]`

## 3. Sidebar and page nesting

- [x] Single sidebar leaf mounts on startup and deduplicates on reload or layout change `[Unit]` `[E2E-D]`
- [x] Create new root page and new database from sidebar quick actions `[E2E-D]`
- [x] Database creation highlights active row immediately without flashing a bogus expand chevron `[E2E-D]`
- [x] Folder-note promotion (`/subpage` or subpage creation) nests child pages under the parent folder `[E2E-D]` `[E2E-M]`
- [x] Rename migration deduplicates `recentPaths`, `favorites`, and `expandedPaths` without duplicate Svelte keys `[Unit]` `[E2E-M]`
- [ ] Favorites section: add, open, and remove favorites from sidebar and top bar `[Manual]`
- [ ] Recents section: updates on file open and caps at 5 items `[Manual]`
- [ ] Sidebar drag-and-drop move (into another page or back to vault root) `[Manual]`
- [ ] Sidebar inline rename, duplicate, and move to Trash `[Manual]`
- [ ] Hidden folders setting hides configured folders from sidebar and Quick Find `[Manual]`

## 4. Pages, top bar, headers, and properties

- [x] Add and change page icon (emoji and Lucide) and persist `pustakam-icon` `[Unit]` `[E2E-D]`
- [x] Add and change page cover (gradient and solid swatch) and persist `pustakam-cover` `[Unit]` `[E2E-D]`
- [x] Add inline property (Select) and update option pill color `[Unit]` `[E2E-D]`
- [x] Page style popover updates font (Default, Serif, Mono) and hides unsupported controls in VS Code theme `[Unit]` `[E2E-D]`
- [x] Frontmatter property undo and redo (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`) `[Unit]`
- [x] Mobile phone top bar hides `Edited ...` metadata under 640px so breadcrumbs and action icons do not collide `[E2E-M]`
- [ ] Back and forward breadcrumb navigation and Ctrl/Cmd-click breadcrumb into new tab `[Manual]`
- [ ] Toggle small text, full width, and show/hide properties from top bar menu and commands `[Manual]`
- [ ] Child subpage chips render when "Show child subpage links" is enabled `[Manual]`

## 5. Slash commands

- [x] Slash menu opens on `/` in Notion Light and Dark and inserts headings, lists, checklists, toggles, quote, divider, code, table, callouts, highlight, and dates `[Unit]` `[E2E-D]`
- [x] `/subpage` promotes the active note and creates a linked child page `[E2E-D]`
- [x] `/embed-database` inserts a `pustakam-db` code block that renders live database rows in Reading view `[E2E-D]`
- [x] Slash commands default off in VS Code theme and stay hidden when typing `/` `[Unit]` `[E2E-D]`
- [ ] Enabling slash commands per-theme in Settings turns `/` on for VS Code without affecting Notion `[Unit]` `[Manual]`

## 6. Databases over `.base` files

- [x] Open `.base` files in Pustakam database view (Table, Board, Gallery, List) `[Unit]` `[E2E-D]` `[E2E-M]`
- [x] Add properties (number, checkbox, select) from Properties popover and Table `+` column button `[Unit]` `[E2E-D]`
- [x] Edit cells inline: select value and pill color, number zero (`0`), decimal (`4.5`), clear number to empty, and toggle checkbox `[Unit]` `[E2E-D]`
- [x] Number properties left-align in page header and peek drawer while staying right-aligned in table cells `[E2E-D]`
- [x] Filter bar and multi-column sorting evaluate `.base` rules accurately `[Unit]`
- [x] Database top bar menu duplicates or moves database to Trash `[Unit]`
- [ ] Drag-and-drop card between Board columns updates grouping property `[Manual]`
- [ ] Column resize drag persists column width to `.base` file `[Manual]`
- [ ] Delete row and rename view tab from database toolbar `[Manual]`

## 7. Peek drawers, split tabs, and Quick Find

- [x] Notion theme opens database rows in Side Peek drawer and switches to Center Peek modal `[Unit]` `[E2E-D]`
- [x] VS Code theme opens database rows in split tabs and reuses the target split in the same window `[Unit]` `[E2E-D]`
- [x] Closing or switching tabs flushes dirty peek editor changes without losing latest frontmatter `[Unit]`
- [ ] Side Peek resize handle persists width setting `[Manual]`
- [ ] Quick Find (`Cmd/Ctrl+K` / command) searches pages and databases with recent-first ordering `[Manual]`

## 8. Tether reading mode, annotations, and page locking

- [x] Enable Tether toggle reveals Focus Read, Import article, and Tether badges `[Unit]` `[E2E-D]` `[E2E-M]`
- [x] Focus Read opens full-window reader with 5-line reading ruler toggle and sentence/word hover highlights `[Unit]` `[E2E-D]` `[E2E-M]`
- [x] Text selection in Focus Read creates highlights and comments stored in `tether_annotations` frontmatter `[Unit]` `[E2E-D]`
- [x] Annotations panel opens, edits, and deletes saved annotations (desktop side panel and mobile overlay) `[Unit]` `[E2E-D]` `[E2E-M]`
- [x] Newly created Tether notes default to locked (`pustakam-locked: true`), block edits, and allow unlocking via the Locked badge `[Unit]` `[E2E-D]`
- [ ] Focus Read wikilink click closes reader and navigates to target note `[Manual]`

## 9. Tether import (URL and manual note)

- [x] Import modal renders a single close button on Obsidian 1.15 across desktop and mobile `[E2E-D]` `[E2E-M]`
- [x] URL import extracts web articles, arXiv HTML, and X posts into clean Markdown with frontmatter `[Unit]` `[E2E-D]`
- [x] Duplicate source URL detection offers "Open existing" `[Unit]`
- [x] PDF URLs and arXiv papers without HTML show clear unsupported-PDF error `[Unit]`
- [x] Manual note tab accepts Markdown or plain text with optional title/heading and strips pasted leading YAML frontmatter without breaking horizontal rules (`---`) `[Unit]` `[E2E-D]` `[E2E-M]`
- [x] Manual note supports all three placements: linked subpage under active page, append to same page (preserving existing lock state), and vault root `[Unit]` `[E2E-D]` `[E2E-M]`
- [x] Command palette shortcut "Add manual Tether note" opens the modal directly on the Manual note tab `[E2E-D]` `[E2E-M]`
- [ ] Manual note submit via `Cmd/Ctrl+Enter` inside the textarea `[Manual]`
- [ ] Sidebar "Import article" button creates root-level URL and manual Tether notes `[Manual]`

## 10. Mobile (emulation and real device)

- [x] Phone viewport (390x844) renders home page, sidebar drawer, database views, Focus Read, annotations overlay, and manual note modal within viewport bounds without runtime errors `[E2E-M]`
- [ ] Tablet viewport (iPad width) layout check `[Manual]`
- [ ] Real iOS and Android device check (Capacitor WebView, virtual keyboard insets, touch selection in Focus Read) `[Manual]`

## Last full verification run

- **Date:** 2026-12-09
- **Version:** 1.5.1
- **Environment:** macOS, Node 22, Obsidian 1.15.1 (Desktop + `emulateMobile` 390x844)
- **Results:**
  - `npm run all`: passed (`tsc`, `svelte-check`, `prettier`, `eslint`, Vitest 20 files / 122 tests)
  - `npm run test:e2e`: passed (4 theme specs / 20 tests across Notion Light/Dark and VS Code Light/Dark)
  - `npm run test:e2e:mobile`: passed (2 theme specs / 4 tests at 390x844 phone width)

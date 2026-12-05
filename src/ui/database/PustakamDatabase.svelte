<script lang="ts">
    import { TFile, type WorkspaceLeaf } from "obsidian";
    import { createDefaultView } from "src/database/baseParser";
    import { filterAndSortRows } from "src/database/filterEngine";
    import { resolveColumns } from "src/database/propertyTypes";
    import { getViewDescriptor } from "src/database/viewRegistry";
    import type PustakamPlugin from "src/main";
    import {
        isCssBackgroundCover,
        splitLeadingEmoji,
    } from "src/page/pageMetadata";
    import type {
        BreadcrumbItem,
        CardPreviewMode,
        CardSize,
        DatabasePropertyType,
        DatabaseRow,
        DatabaseViewConfig,
        DatabaseViewType,
        FilterGroup,
        PageIcon,
        ParsedBaseFile,
        PeekMode,
        PillColorName,
        SortRule,
    } from "src/types";
    import Popover from "src/ui/components/Popover.svelte";
    import TopBar from "src/ui/page/TopBar.svelte";
    import CoverPickerPopover from "src/ui/popups/CoverPickerPopover.svelte";
    import { executeObsidianCommand } from "src/utils/obsidianInternals";
    import BoardView from "./BoardView.svelte";
    import DatabaseHeader from "./DatabaseHeader.svelte";
    import DatabaseToolbar from "./DatabaseToolbar.svelte";
    import FilterBar from "./FilterBar.svelte";
    import GalleryView from "./GalleryView.svelte";
    import ListView from "./ListView.svelte";
    import TableView from "./TableView.svelte";

    interface Props {
        plugin: PustakamPlugin;
        baseFile: TFile;
        leaf?: WorkspaceLeaf;
        anchorEl?: HTMLElement;
        inline?: boolean;
    }

    let { plugin, baseFile, leaf, anchorEl, inline = false }: Props = $props();

    let config = $state<ParsedBaseFile | null>(null);
    let allRows = $state<DatabaseRow[]>([]);
    let vaultTypes = $state<Record<string, string>>({});
    let activeViewIndex = $state(0);
    let searchQuery = $state("");
    let showFilterBar = $state(false);
    let filterPickerSignal = $state(0);
    let coverPickerOpen = $state(false);
    let coverBtnEl = $state<HTMLButtonElement | null>(null);
    let showBreadcrumbs = $derived.by(() => {
        plugin.uiState.settings.track();
        return plugin.settings.showBreadcrumbs;
    });
    let supportsPeek = $derived.by(() => {
        plugin.uiState.settings.track();
        return plugin.supportsPeekDrawers();
    });
    let loading = $state(true);

    let activeView = $derived<DatabaseViewConfig | null>(
        config
            ? (config.views[activeViewIndex] ?? config.views[0] ?? null)
            : null
    );

    let resolvedTitle = $derived.by(() => {
        if (config?.title) return config.title;
        return splitLeadingEmoji(baseFile.basename).title;
    });

    let resolvedIcon = $derived.by<PageIcon | undefined>(() => {
        if (config?.icon) return config.icon;
        const split = splitLeadingEmoji(baseFile.basename);
        return split.emoji ? { kind: "emoji", value: split.emoji } : undefined;
    });

    let columns = $derived.by(() => {
        if (!config || !activeView) return [];
        return resolveColumns(
            config.properties,
            activeView.order,
            activeView.hiddenProperties,
            activeView.columnSize,
            vaultTypes,
            allRows
        );
    });

    let displayedRows = $derived.by(() => {
        if (!activeView) return allRows;
        return filterAndSortRows(
            allRows,
            activeView.filter,
            activeView.sort,
            searchQuery
        );
    });

    let breadcrumbs = $derived<BreadcrumbItem[]>(
        inline ? [] : plugin.folderNoteService.getBreadcrumbs(baseFile)
    );

    let isFavorite = $derived(plugin.isFavorite(baseFile.path));
    let activeFilterCount = $derived(activeView?.filter.rules.length ?? 0);

    export async function reload(): Promise<void> {
        const data = await plugin.databaseService.loadDatabase(baseFile);
        config = data.config;
        allRows = data.rows;
        vaultTypes = data.vaultTypes;
        if (activeViewIndex >= data.config.views.length) {
            activeViewIndex = 0;
        }
        const currentView = data.config.views[activeViewIndex];
        if (currentView && currentView.filter.rules.length > 0) {
            showFilterBar = true;
        }
        loading = false;
    }

    $effect(() => {
        void baseFile.path;
        void reload();
    });

    async function persistConfig(next: ParsedBaseFile): Promise<void> {
        config = next;
        await plugin.databaseService.withBaseLock(baseFile.path, () =>
            plugin.databaseService.saveBaseConfig(baseFile, next)
        );
    }

    async function updateActiveView(
        updater: (view: DatabaseViewConfig) => DatabaseViewConfig
    ): Promise<void> {
        if (!config || !activeView) return;
        const nextViews = config.views.map((v, idx) =>
            idx === activeViewIndex ? updater(v) : v
        );
        await persistConfig({ ...config, views: nextViews });
    }

    async function handleCommitTitle(nextTitle: string): Promise<void> {
        const clean = nextTitle.replace(/[\\/:*?"<>|]/g, "").trim();
        if (!clean) return;

        const split = splitLeadingEmoji(baseFile.basename);
        const targetBasename =
            !config?.icon && split.emoji ? `${split.emoji} ${clean}` : clean;

        if (config?.title && config.title !== clean) {
            await persistConfig({ ...config, title: undefined });
        }

        if (targetBasename === baseFile.basename) return;

        const oldPath = baseFile.path;
        const nextPath = await plugin.folderNoteService.renameFileOrFolderNote(
            baseFile,
            targetBasename
        );
        if (nextPath && nextPath !== oldPath) {
            await plugin.migrateTrackedPath(oldPath, nextPath);
        }
        plugin.refreshSidebar();
    }

    async function handleCommitDescription(nextDesc: string): Promise<void> {
        if (!config) return;
        const trimmed = nextDesc.trim();
        if (trimmed === (config.description ?? "").trim()) return;
        await persistConfig({
            ...config,
            description: trimmed || undefined,
        });
    }

    async function duplicateDatabase(): Promise<void> {
        const copy = await plugin.folderNoteService.duplicateFile(baseFile);
        plugin.refreshSidebar();
        await plugin.openPath(copy.path);
    }

    async function deleteDatabase(): Promise<void> {
        await plugin.app.fileManager.trashFile(baseFile);
        plugin.refreshSidebar();
    }

    async function addView(type: DatabaseViewType): Promise<void> {
        if (!config) return;
        const baseName = getViewDescriptor(type).label;
        const existingNames = new Set(config.views.map((v) => v.name));
        let name = baseName;
        let idx = 2;
        while (existingNames.has(name)) {
            name = `${baseName} ${idx}`;
            idx++;
        }

        const newView = createDefaultView(
            Object.keys(config.properties),
            type,
            name
        );
        if (getViewDescriptor(type).supportsGrouping) {
            const firstSelect = columns.find((c) => c.type === "select");
            if (firstSelect) newView.groupBy = firstSelect.key;
        }
        const nextViews = [...config.views, newView];
        activeViewIndex = nextViews.length - 1;
        await persistConfig({ ...config, views: nextViews });
    }

    async function deleteView(index: number): Promise<void> {
        if (!config || config.views.length <= 1) return;
        const nextViews = config.views.filter((_, idx) => idx !== index);
        activeViewIndex = Math.min(activeViewIndex, nextViews.length - 1);
        await persistConfig({ ...config, views: nextViews });
    }

    async function renameView(index: number, nextName: string): Promise<void> {
        if (!config) return;
        const nextViews = config.views.map((v, i) =>
            i === index ? { ...v, name: nextName } : v
        );
        await persistConfig({ ...config, views: nextViews });
    }

    async function handleOpenRow(
        row: DatabaseRow,
        mode?: PeekMode,
        newTab = false
    ): Promise<void> {
        const file = plugin.app.vault.getAbstractFileByPath(row.filePath);
        if (!(file instanceof TFile)) return;
        if (newTab) {
            await plugin.openPath(file.path, true);
            return;
        }
        await plugin.sidePeekManager.openFile(file, mode, leaf, anchorEl);
    }

    async function handleDeleteRow(row: DatabaseRow): Promise<void> {
        await plugin.databaseService.deleteRow(row.filePath);
        allRows = allRows.filter((r) => r.filePath !== row.filePath);
        plugin.refreshSidebar();
    }

    async function handleUpdateCell(
        row: DatabaseRow,
        key: string,
        value: unknown
    ): Promise<void> {
        await plugin.databaseService.updateRowProperty(
            row.filePath,
            key,
            value
        );
        allRows = allRows.map((r) =>
            r.filePath === row.filePath
                ? { ...r, properties: { ...r.properties, [key]: value } }
                : r
        );
    }

    async function handleOptionColorChange(
        propKey: string,
        option: string,
        color: PillColorName
    ): Promise<void> {
        if (!config) return;
        const existing = config.properties[propKey] ?? {
            key: propKey,
            displayName: propKey,
            optionColors: {},
        };
        const nextProps = {
            ...config.properties,
            [propKey]: {
                ...existing,
                optionColors: {
                    ...existing.optionColors,
                    [option]: color,
                },
            },
        };
        await persistConfig({ ...config, properties: nextProps });
    }

    async function handleCreateOption(
        propKey: string,
        option: string,
        color: PillColorName
    ): Promise<void> {
        await handleOptionColorChange(propKey, option, color);
    }

    async function handleRenameOption(
        propKey: string,
        oldOption: string,
        newOption: string
    ): Promise<void> {
        const trimmed = newOption.trim();
        if (!config || !trimmed || trimmed === oldOption) return;
        const existing = config.properties[propKey] ?? {
            key: propKey,
            displayName: propKey,
            optionColors: {},
        };
        const nextColors = { ...existing.optionColors };
        const prevColor = nextColors[oldOption];
        delete nextColors[oldOption];
        if (prevColor) {
            nextColors[trimmed] = prevColor;
        }
        const nextOrder = existing.optionOrder
            ? Array.from(
                  new Set(
                      existing.optionOrder.map((o) =>
                          o === oldOption ? trimmed : o
                      )
                  )
              )
            : undefined;
        await persistConfig({
            ...config,
            properties: {
                ...config.properties,
                [propKey]: {
                    ...existing,
                    optionColors: nextColors,
                    ...(nextOrder ? { optionOrder: nextOrder } : {}),
                },
            },
        });
        await plugin.databaseService.renameOptionInRows(
            allRows,
            propKey,
            oldOption,
            trimmed
        );
        await plugin.renamePropertyOptionColor(propKey, oldOption, trimmed);
        await plugin.renamePropertyOptionOrder(propKey, oldOption, trimmed);
        allRows = allRows.map((row) => {
            const val = row.properties[propKey];
            if (Array.isArray(val)) {
                if (!val.some((item) => String(item).trim() === oldOption)) {
                    return row;
                }
                const next = Array.from(
                    new Set(
                        val.map((item) =>
                            String(item).trim() === oldOption
                                ? trimmed
                                : String(item).trim()
                        )
                    )
                ).filter(Boolean);
                return {
                    ...row,
                    properties: { ...row.properties, [propKey]: next },
                };
            }
            if (typeof val === "string" && val.trim() === oldOption) {
                return {
                    ...row,
                    properties: { ...row.properties, [propKey]: trimmed },
                };
            }
            return row;
        });
    }

    async function handleDeleteOption(
        propKey: string,
        option: string
    ): Promise<void> {
        if (!config) return;
        const existing = config.properties[propKey];
        if (
            existing &&
            (option in existing.optionColors ||
                existing.optionOrder?.includes(option))
        ) {
            const nextColors = { ...existing.optionColors };
            delete nextColors[option];
            const nextOrder = existing.optionOrder?.filter((o) => o !== option);
            await persistConfig({
                ...config,
                properties: {
                    ...config.properties,
                    [propKey]: {
                        ...existing,
                        optionColors: nextColors,
                        ...(nextOrder ? { optionOrder: nextOrder } : {}),
                    },
                },
            });
        }
        await plugin.databaseService.deleteOptionInRows(
            allRows,
            propKey,
            option
        );
        await plugin.deletePropertyOptionColor(propKey, option);
        await plugin.deletePropertyOptionOrder(propKey, option);
        allRows = allRows.map((row) => {
            const val = row.properties[propKey];
            if (Array.isArray(val)) {
                if (!val.some((item) => String(item).trim() === option)) {
                    return row;
                }
                const next = val
                    .map((item) => String(item).trim())
                    .filter((item) => item && item !== option);
                return {
                    ...row,
                    properties: { ...row.properties, [propKey]: next },
                };
            }
            if (typeof val === "string" && val.trim() === option) {
                return {
                    ...row,
                    properties: { ...row.properties, [propKey]: "" },
                };
            }
            return row;
        });
    }

    async function handleReorderOptions(
        propKey: string,
        nextOrder: string[]
    ): Promise<void> {
        if (!config) return;
        const existing = config.properties[propKey] ?? {
            key: propKey,
            displayName: propKey,
            optionColors: {},
        };
        await persistConfig({
            ...config,
            properties: {
                ...config.properties,
                [propKey]: {
                    ...existing,
                    optionOrder: [...nextOrder],
                },
            },
        });
    }

    async function handleCreateRow(
        initialProps: Record<string, unknown> = {}
    ): Promise<void> {
        if (!config) return;
        const file = await plugin.databaseService.createRow(
            baseFile,
            config,
            initialProps,
            "Untitled"
        );
        await reload();
        await plugin.sidePeekManager.openFile(file, undefined, leaf, anchorEl);
    }

    async function handleQuickSort(key: string): Promise<void> {
        if (!activeView) return;
        const existing = activeView.sort.find((s) => s.property === key);
        const nextSorts: SortRule[] = !existing
            ? [{ property: key, direction: "ASC" }]
            : existing.direction === "ASC"
              ? [{ property: key, direction: "DESC" }]
              : [];
        await updateActiveView((v) => ({ ...v, sort: nextSorts }));
    }

    async function handleTogglePropVisibility(key: string): Promise<void> {
        await updateActiveView((v) => {
            const set = new Set(v.hiddenProperties);
            if (set.has(key)) set.delete(key);
            else set.add(key);
            return { ...v, hiddenProperties: [...set] };
        });
    }

    async function handleChangePropType(
        key: string,
        type: DatabasePropertyType
    ): Promise<void> {
        if (!config) return;
        const existing = config.properties[key] ?? {
            key,
            displayName: key,
            optionColors: {},
        };
        await persistConfig({
            ...config,
            properties: {
                ...config.properties,
                [key]: { ...existing, type },
            },
        });
    }

    async function handleMoveColumn(key: string, delta: -1 | 1): Promise<void> {
        await updateActiveView((v) => {
            const order = columns.map((c) => c.key);
            const idx = order.indexOf(key);
            const nextIdx = idx + delta;
            if (idx < 1 || nextIdx < 1 || nextIdx >= order.length) return v;
            const copy = [...order];
            const [item] = copy.splice(idx, 1);
            if (item) copy.splice(nextIdx, 0, item);
            return { ...v, order: copy };
        });
    }

    async function handleAddProperty(
        name: string,
        type: DatabasePropertyType
    ): Promise<void> {
        if (!config || config.properties[name]) return;
        const nextProps = {
            ...config.properties,
            [name]: {
                key: name,
                displayName: name,
                type,
                optionColors: {},
            },
        };
        const nextViews = config.views.map((v) => ({
            ...v,
            order: [...v.order, name],
        }));
        await persistConfig({
            ...config,
            properties: nextProps,
            views: nextViews,
        });
    }

    function resolveBoardGroupKey(): string {
        if (activeView?.groupBy) return activeView.groupBy;
        const firstSelect = columns.find((c) => c.type === "select");
        return firstSelect?.key ?? columns[1]?.key ?? "file.name";
    }
</script>

<div class="n-db-shell pustakam-scope" class:is-inline={inline}>
    {#if !inline && showBreadcrumbs}
        <TopBar
            {breadcrumbs}
            {isFavorite}
            isMarkdownPage={false}
            onNavigateBack={() =>
                executeObsidianCommand(plugin.app, "app:go-back")}
            onNavigateForward={() =>
                executeObsidianCommand(plugin.app, "app:go-forward")}
            onOpenBreadcrumb={(item: BreadcrumbItem, newTab = false) => {
                if (item.filePath) void plugin.openPath(item.filePath, newTab);
            }}
            onToggleFavorite={() => void plugin.toggleFavorite(baseFile.path)}
            onDuplicate={() => void duplicateDatabase()}
            onDelete={() => void deleteDatabase()}
        />
    {/if}

    <div class="n-db-scroll pustakam-scroll">
        {#if !inline && config?.cover}
            <div class="n-db-cover">
                {#if isCssBackgroundCover(config.cover)}
                    <div
                        class="n-db-cover-fill"
                        style:background={config.cover}
                    ></div>
                {:else}
                    <img class="n-db-cover-img" src={config.cover} alt="" />
                {/if}
                <div class="n-db-cover-controls">
                    <button
                        bind:this={coverBtnEl}
                        type="button"
                        class="n-db-cover-btn"
                        onclick={() => (coverPickerOpen = !coverPickerOpen)}
                    >
                        Change cover
                    </button>
                    <button
                        type="button"
                        class="n-db-cover-btn"
                        onclick={() =>
                            config &&
                            void persistConfig({
                                ...config,
                                cover: undefined,
                            })}
                    >
                        Remove
                    </button>
                </div>

                <Popover
                    open={coverPickerOpen}
                    anchor={coverBtnEl}
                    align="end"
                    ariaLabel="Choose cover"
                    onClose={() => (coverPickerOpen = false)}
                >
                    <CoverPickerPopover
                        currentCover={config.cover}
                        onSelect={(cover: string | undefined) =>
                            config && void persistConfig({ ...config, cover })}
                        onClose={() => (coverPickerOpen = false)}
                    />
                </Popover>
            </div>
        {/if}

        <div class="n-db-content" class:is-inline={inline}>
            <DatabaseHeader
                title={resolvedTitle}
                icon={resolvedIcon}
                cover={config?.cover}
                description={config?.description ?? ""}
                {inline}
                onSelectIcon={(icon: PageIcon | undefined) =>
                    config && void persistConfig({ ...config, icon })}
                onSelectCover={(cover: string | undefined) =>
                    config && void persistConfig({ ...config, cover })}
                onCommitTitle={(nextTitle: string) =>
                    void handleCommitTitle(nextTitle)}
                onCommitDescription={(nextDesc: string) =>
                    void handleCommitDescription(nextDesc)}
                onOpenFullPage={inline
                    ? () => void plugin.openPath(baseFile.path)
                    : undefined}
            />

            {#if config && activeView}
                <DatabaseToolbar
                    views={config.views}
                    {activeViewIndex}
                    {columns}
                    activeSorts={activeView.sort}
                    {activeFilterCount}
                    {showFilterBar}
                    {searchQuery}
                    onSelectView={(idx: number) => (activeViewIndex = idx)}
                    onRenameView={(idx: number, name: string) =>
                        void renameView(idx, name)}
                    onDeleteView={(idx: number) => void deleteView(idx)}
                    onAddView={(type: DatabaseViewType) => void addView(type)}
                    onToggleFilter={() => {
                        if (!showFilterBar && activeFilterCount === 0) {
                            showFilterBar = true;
                            filterPickerSignal += 1;
                        } else {
                            showFilterBar = !showFilterBar;
                        }
                    }}
                    onChangeSorts={(next: SortRule[]) =>
                        void updateActiveView((v) => ({ ...v, sort: next }))}
                    onTogglePropVisibility={handleTogglePropVisibility}
                    onChangePropType={handleChangePropType}
                    onMoveColumn={handleMoveColumn}
                    onAddProperty={handleAddProperty}
                    onSearchChange={(q: string) => (searchQuery = q)}
                    onCreateRow={() => void handleCreateRow()}
                />

                {#if showFilterBar || activeFilterCount > 0}
                    <FilterBar
                        {columns}
                        filter={activeView.filter}
                        openPickerSignal={filterPickerSignal}
                        onChange={(next: FilterGroup) =>
                            void updateActiveView((v) => ({
                                ...v,
                                filter: next,
                            }))}
                    />
                {/if}

                {#if loading}
                    <div class="n-db-loading">Loading database...</div>
                {:else if activeView.type === "table"}
                    <TableView
                        {columns}
                        rows={displayedRows}
                        sorts={activeView.sort}
                        {supportsPeek}
                        onOpenRow={handleOpenRow}
                        onDeleteRow={handleDeleteRow}
                        onUpdateCell={handleUpdateCell}
                        onCreateOption={handleCreateOption}
                        onOptionColorChange={handleOptionColorChange}
                        onRenameOption={handleRenameOption}
                        onDeleteOption={handleDeleteOption}
                        onReorderOptions={handleReorderOptions}
                        onResizeColumn={(key: string, width: number) =>
                            void updateActiveView((v) => ({
                                ...v,
                                columnSize: { ...v.columnSize, [key]: width },
                            }))}
                        onQuickSort={handleQuickSort}
                        onAddProperty={handleAddProperty}
                        onCreateRow={() => void handleCreateRow()}
                    />
                {:else if activeView.type === "board"}
                    {@const groupKey = resolveBoardGroupKey()}
                    <BoardView
                        {columns}
                        rows={displayedRows}
                        groupByKey={groupKey}
                        onChangeGroupBy={(key: string) =>
                            void updateActiveView((v) => ({
                                ...v,
                                groupBy: key,
                            }))}
                        onOpenRow={(row: DatabaseRow, newTab = false) =>
                            void handleOpenRow(row, undefined, newTab)}
                        onMoveRowToGroup={(row: DatabaseRow, val: string) =>
                            void handleUpdateCell(row, groupKey, val)}
                        onCreateRowInGroup={(val: string) =>
                            void handleCreateRow(
                                val ? { [groupKey]: val } : {}
                            )}
                    />
                {:else if activeView.type === "gallery"}
                    <GalleryView
                        {columns}
                        rows={displayedRows}
                        cardSize={activeView.cardSize}
                        cardPreview={activeView.cardPreview}
                        onChangeCardSize={(cardSize: CardSize) =>
                            void updateActiveView((v) => ({ ...v, cardSize }))}
                        onChangeCardPreview={(cardPreview: CardPreviewMode) =>
                            void updateActiveView((v) => ({
                                ...v,
                                cardPreview,
                            }))}
                        onOpenRow={(row: DatabaseRow, newTab = false) =>
                            void handleOpenRow(row, undefined, newTab)}
                        onCreateRow={() => void handleCreateRow()}
                    />
                {:else}
                    <ListView
                        {columns}
                        rows={displayedRows}
                        onOpenRow={(row: DatabaseRow, newTab = false) =>
                            void handleOpenRow(row, undefined, newTab)}
                        onToggleCheckbox={(
                            row: DatabaseRow,
                            key: string,
                            next: boolean
                        ) => void handleUpdateCell(row, key, next)}
                        onCreateRow={() => void handleCreateRow()}
                    />
                {/if}
            {/if}
        </div>
    </div>
</div>

<style>
    .n-db-shell {
        display: flex;
        flex-direction: column;
        height: 100%;
        width: 100%;
        background-color: var(--n-bg);
        color: var(--n-text);
        font-family: var(--pustakam-font-sans);
    }

    .n-db-shell.is-inline {
        height: auto;
    }

    .n-db-scroll {
        flex: 1;
        overflow-y: auto;
    }

    .n-db-cover {
        position: relative;
        width: 100%;
        height: 180px;
        overflow: hidden;
    }

    .n-db-cover-controls {
        position: absolute;
        right: 24px;
        bottom: 12px;
        display: flex;
        gap: 6px;
        opacity: 0;
        transition: opacity 0.12s ease;
    }

    .n-db-cover:hover .n-db-cover-controls {
        opacity: 1;
    }

    .n-db-cover-btn {
        background-color: var(--n-bg-elevated) !important;
        color: var(--n-text-secondary) !important;
        box-shadow: var(--n-shadow-card) !important;
        padding: 4px 9px !important;
        border-radius: 5px;
        font-size: 12px;
    }

    .n-db-cover-btn:hover {
        color: var(--n-text) !important;
    }

    .n-db-cover-fill,
    .n-db-cover-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    .n-db-content {
        padding: 28px 64px 48px;
        width: 100%;
    }

    .n-db-content.is-inline {
        padding: 12px 16px 16px;
    }

    @media (max-width: 900px) {
        .n-db-content {
            padding: 20px 24px 36px;
        }
    }

    .n-db-loading {
        padding: 24px 0;
        font-size: 13.5px;
        color: var(--n-text-muted);
    }
</style>

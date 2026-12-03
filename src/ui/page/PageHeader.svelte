<script lang="ts">
    import { TFile } from "obsidian";
    import { untrack } from "svelte";
    import {
        EDITABLE_PROPERTY_TYPES,
        FRONTMATTER_KEYS,
        SYSTEM_FRONTMATTER_KEYS,
    } from "src/constants";
    import {
        inferStandalonePropertyType,
        orderOptions,
        pickOptionColor,
        resolveColumns,
    } from "src/database/propertyTypes";
    import type PustakamPlugin from "src/main";
    import {
        isCssBackgroundCover,
        parsePageMetaFromFrontmatter,
        serializeIconValue,
        splitLeadingEmoji,
    } from "src/page/pageMetadata";
    import type {
        DatabasePropertyType,
        PageIcon,
        PageMeta,
        PillColorName,
        ResolvedPropertyColumn,
    } from "src/types";
    import { autoResize } from "src/ui/actions/autoResize";
    import { lucide } from "src/ui/actions/lucideIcon";
    import Popover from "src/ui/components/Popover.svelte";
    import CellEditor from "src/ui/database/CellEditor.svelte";
    import CoverPickerPopover from "src/ui/popups/CoverPickerPopover.svelte";
    import IconPickerPopover from "src/ui/popups/IconPickerPopover.svelte";

    interface Props {
        plugin: PustakamPlugin;
        file: TFile;
        compact?: boolean;
        onEnterTitle?: () => void;
    }

    let { plugin, file, compact = false, onEnterTitle }: Props = $props();

    let meta = $state<PageMeta>({});
    let displayProperties = $state<[string, unknown][]>([]);
    let schemaColumns = $state<Map<string, ResolvedPropertyColumn>>(new Map());
    let linkedBaseFile = $state<TFile | null>(null);
    let vaultTypes = $state<Record<string, string>>({});
    let childPages = $state<
        {
            file: TFile;
            title: string;
            icon?: PageIcon;
            kind: "page" | "database";
        }[]
    >([]);
    let titleDraft = $state("");
    let isEditingTitle = $state(false);
    let iconPickerOpen = $state(false);
    let coverPickerOpen = $state(false);
    let iconAnchorEl = $state<HTMLElement | null>(null);
    let coverAnchorEl = $state<HTMLElement | null>(null);
    let coverAlign = $state<"start" | "end">("start");
    let addingProp = $state(false);
    let newPropKey = $state("");
    let newPropType = $state<DatabasePropertyType>("text");
    let newPropVal = $state("");
    let newPropKeyEl = $state<HTMLInputElement | null>(null);
    let settingsShowProperties = $state(true);
    let settingsShowSubpages = $state(false);

    let showProperties = $derived(
        meta.showProperties ?? settingsShowProperties
    );

    let showPropertiesSection = $derived(
        addingProp ||
            (showProperties &&
                (displayProperties.length > 0 || meta.showProperties === true))
    );

    let showSubpages = $derived(settingsShowSubpages && childPages.length > 0);
    let schemaLoadSeq = 0;

    async function loadDatabaseSchemaFor(targetFile: TFile): Promise<void> {
        const seq = ++schemaLoadSeq;
        const [vTypes, baseFile] = await Promise.all([
            plugin.databaseService.loadVaultTypes(),
            plugin.databaseService.findBaseForFile(targetFile),
        ]);
        if (seq !== schemaLoadSeq || targetFile.path !== file.path) return;
        vaultTypes = vTypes;
        linkedBaseFile = baseFile;

        if (!baseFile) {
            schemaColumns = new Map();
            return;
        }

        try {
            const loaded = await plugin.databaseService.loadDatabase(baseFile);
            if (seq !== schemaLoadSeq || targetFile.path !== file.path) return;
            const firstView = loaded.config.views[0];
            const cols = resolveColumns(
                loaded.config.properties,
                firstView?.order ?? Object.keys(loaded.config.properties),
                [],
                {},
                loaded.vaultTypes,
                loaded.rows
            );
            schemaColumns = new Map(cols.map((c) => [c.key, c]));
        } catch {
            if (seq === schemaLoadSeq) {
                schemaColumns = new Map();
            }
        }
    }

    export function refresh(nextFile?: TFile): void {
        if (nextFile) {
            file = nextFile;
        }
        settingsShowProperties = plugin.settings.showPageProperties;
        settingsShowSubpages = plugin.settings.showSubpageList;
        const cache = plugin.app.metadataCache.getFileCache(file);
        const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
        meta = parsePageMetaFromFrontmatter(fm, file.basename);

        if (!untrack(() => isEditingTitle)) {
            const hasExplicit = Boolean(fm[FRONTMATTER_KEYS.icon]);
            titleDraft = hasExplicit
                ? file.basename
                : splitLeadingEmoji(file.basename).title;
        }

        const props: [string, unknown][] = [];
        for (const [k, v] of Object.entries(fm)) {
            if (SYSTEM_FRONTMATTER_KEYS.has(k) || k === "position") continue;
            props.push([k, v]);
        }
        displayProperties = props;
        childPages = plugin.folderNoteService.getChildPages(file);
    }

    $effect(() => {
        plugin.uiState.settings.track();
        plugin.uiState.trackFile(file.path);
        refresh();
    });

    $effect(() => {
        const currentFile = file;
        void currentFile.path;
        void loadDatabaseSchemaFor(currentFile);
    });

    async function updateFrontmatter(
        mutator: (fm: Record<string, unknown>) => void,
        label = "property change"
    ): Promise<void> {
        await plugin.mutateFrontmatter(file, mutator, label);
        refresh();
    }

    async function setIconValue(icon: PageIcon | undefined): Promise<void> {
        await updateFrontmatter(
            (fm) => {
                const serialized = serializeIconValue(icon);
                if (serialized) {
                    fm[FRONTMATTER_KEYS.icon] = serialized;
                } else {
                    delete fm[FRONTMATTER_KEYS.icon];
                }
            },
            icon ? "change icon" : "remove icon"
        );
    }

    async function setCoverValue(cover: string | undefined): Promise<void> {
        await updateFrontmatter(
            (fm) => {
                if (cover) {
                    fm[FRONTMATTER_KEYS.cover] = cover;
                } else {
                    delete fm[FRONTMATTER_KEYS.cover];
                    delete fm[FRONTMATTER_KEYS.coverPosition];
                }
            },
            cover ? "change cover" : "remove cover"
        );
    }

    async function setCoverPosition(pos: number): Promise<void> {
        await updateFrontmatter((fm) => {
            fm[FRONTMATTER_KEYS.coverPosition] = pos;
        }, "reposition cover");
    }

    async function commitTitle(): Promise<void> {
        isEditingTitle = false;
        const clean = titleDraft.replace(/[\\/:*?"<>|]/g, "").trim();
        if (!clean) {
            refresh();
            return;
        }

        const cache = plugin.app.metadataCache.getFileCache(file);
        const fm = (cache?.frontmatter ?? {}) as Record<string, unknown>;
        const split = splitLeadingEmoji(file.basename);
        const targetBasename =
            !fm[FRONTMATTER_KEYS.icon] && split.emoji
                ? `${split.emoji} ${clean}`
                : clean;

        if (targetBasename === file.basename) return;

        const oldPath = file.path;
        const nextPath = await plugin.folderNoteService.renameFileOrFolderNote(
            file,
            targetBasename
        );
        if (nextPath && nextPath !== oldPath) {
            await plugin.migrateTrackedPath(oldPath, nextPath);
        }
        plugin.refreshSidebar();
    }

    async function updatePropertyValue(
        key: string,
        nextValue: unknown
    ): Promise<void> {
        await updateFrontmatter((fm) => {
            fm[key] = nextValue;
        }, `edit ${key}`);
    }

    async function removeProperty(key: string): Promise<void> {
        await updateFrontmatter((fm) => {
            delete fm[key];
        }, `remove ${key}`);
    }

    async function handleOptionColorChange(
        key: string,
        option: string,
        color: PillColorName
    ): Promise<void> {
        if (linkedBaseFile) {
            await plugin.databaseService.setBaseOptionColor(
                linkedBaseFile,
                key,
                option,
                color
            );
        }
        await plugin.setPropertyOptionColor(key, option, color);
        if (linkedBaseFile) {
            plugin.reloadOpenDatabases();
        }
        await loadDatabaseSchemaFor(file);
    }

    async function handleCreateOption(
        key: string,
        option: string,
        color: PillColorName
    ): Promise<void> {
        await handleOptionColorChange(key, option, color);
    }

    async function handleRenameOption(
        key: string,
        oldOption: string,
        newOption: string
    ): Promise<void> {
        const trimmed = newOption.trim();
        if (!trimmed || trimmed === oldOption) return;
        if (linkedBaseFile) {
            await plugin.databaseService.renameBaseOption(
                linkedBaseFile,
                key,
                oldOption,
                trimmed
            );
        } else {
            await updateFrontmatter((fm) => {
                const val = fm[key];
                if (Array.isArray(val)) {
                    fm[key] = Array.from(
                        new Set(
                            val.map((item) =>
                                String(item).trim() === oldOption
                                    ? trimmed
                                    : String(item).trim()
                            )
                        )
                    ).filter(Boolean);
                } else if (
                    typeof val === "string" &&
                    val.trim() === oldOption
                ) {
                    fm[key] = trimmed;
                }
            }, `rename ${oldOption}`);
        }
        await plugin.renamePropertyOptionColor(key, oldOption, trimmed);
        await plugin.renamePropertyOptionOrder(key, oldOption, trimmed);
        if (linkedBaseFile) {
            plugin.reloadOpenDatabases();
        }
        await loadDatabaseSchemaFor(file);
        refresh();
    }

    async function handleDeleteOption(
        key: string,
        option: string
    ): Promise<void> {
        if (linkedBaseFile) {
            await plugin.databaseService.deleteBaseOption(
                linkedBaseFile,
                key,
                option
            );
        } else {
            await updateFrontmatter((fm) => {
                const val = fm[key];
                if (Array.isArray(val)) {
                    fm[key] = val
                        .map((item) => String(item).trim())
                        .filter((item) => item && item !== option);
                } else if (typeof val === "string" && val.trim() === option) {
                    fm[key] = "";
                }
            }, `delete ${option}`);
        }
        await plugin.deletePropertyOptionColor(key, option);
        await plugin.deletePropertyOptionOrder(key, option);
        if (linkedBaseFile) {
            plugin.reloadOpenDatabases();
        }
        await loadDatabaseSchemaFor(file);
        refresh();
    }

    async function handleReorderOptions(
        key: string,
        nextOrder: string[]
    ): Promise<void> {
        if (linkedBaseFile) {
            await plugin.databaseService.setBaseOptionOrder(
                linkedBaseFile,
                key,
                nextOrder
            );
            plugin.reloadOpenDatabases();
        }
        await plugin.setPropertyOptionOrder(key, nextOrder);
        await loadDatabaseSchemaFor(file);
    }

    function openAddProperty(): void {
        addingProp = true;
        newPropType = "text";
        queueMicrotask(() => {
            newPropKeyEl?.focus();
        });
    }

    function columnForProperty(
        key: string,
        val: unknown
    ): ResolvedPropertyColumn {
        plugin.uiState.settings.track();
        const fromDb = schemaColumns.get(key);
        const type =
            fromDb?.type ??
            plugin.settings.propertyTypes?.[key] ??
            inferStandalonePropertyType(key, val, vaultTypes[key]);

        const settingsColors =
            plugin.settings.propertyOptionColors?.[key] ?? {};
        const mergedOverrides: Record<string, PillColorName> = {
            ...settingsColors,
            ...(fromDb?.optionColors ?? {}),
        };

        if (type !== "select" && type !== "multi_select") {
            return {
                key,
                displayName: fromDb?.displayName ?? key,
                type,
                options: [],
                optionColors: {},
                width: fromDb?.width ?? 200,
                visible: true,
            };
        }

        const preferredOrder = fromDb?.options?.length
            ? fromDb.options
            : plugin.settings.propertyOptionOrder?.[key];
        const optionSet = new Set<string>([
            ...(fromDb?.options ?? []),
            ...(plugin.settings.propertyOptionOrder?.[key] ?? []),
            ...Object.keys(mergedOverrides),
        ]);
        if (Array.isArray(val)) {
            for (const item of val) {
                const str = String(item).trim();
                if (str) optionSet.add(str);
            }
        } else if (typeof val === "string" && val.trim()) {
            optionSet.add(val.trim());
        }

        const options = orderOptions(optionSet, preferredOrder);
        const optionColors: Record<string, PillColorName> = {};
        for (const opt of options) {
            optionColors[opt] = pickOptionColor(opt, mergedOverrides);
        }

        return {
            key,
            displayName: fromDb?.displayName ?? key,
            type,
            options,
            optionColors,
            width: fromDb?.width ?? 200,
            visible: true,
        };
    }

    async function addNewProperty(): Promise<void> {
        const key = newPropKey.trim();
        if (!key) {
            addingProp = false;
            return;
        }
        const rawVal = newPropVal.trim();
        const type = newPropType;
        addingProp = false;
        newPropKey = "";
        newPropVal = "";
        newPropType = "text";

        let initialValue: unknown = rawVal;
        if (type === "checkbox") {
            initialValue = rawVal.toLowerCase() === "true";
        } else if (type === "multi_select") {
            initialValue = rawVal
                ? Array.from(
                      new Set(
                          rawVal
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean)
                      )
                  )
                : [];
        } else if (type === "number") {
            const parsed = Number(rawVal);
            initialValue = rawVal && !Number.isNaN(parsed) ? parsed : "";
        }

        if (linkedBaseFile) {
            await plugin.databaseService.setBasePropertyType(
                linkedBaseFile,
                key,
                type
            );
            plugin.reloadOpenDatabases();
        }
        await plugin.setPropertyType(key, type);
        await updateFrontmatter((fm) => {
            fm[key] = initialValue;
        }, `add ${key}`);
        if (linkedBaseFile) {
            await loadDatabaseSchemaFor(file);
        }
    }

    async function handleAddSubpage(): Promise<void> {
        const { child } = await plugin.folderNoteService.createSubpage(
            file,
            "Untitled"
        );
        plugin.refreshSidebar();
        await plugin.openPath(child.path);
    }

    function propIconName(type: DatabasePropertyType, key: string): string {
        switch (type) {
            case "checkbox":
                return "check-square";
            case "multi_select":
                return "list";
            case "number":
                return "hash";
            case "url":
                return "link";
            case "date":
                return key.toLowerCase() === "added" ||
                    key.toLowerCase().includes("edited")
                    ? "clock"
                    : "calendar";
            case "select":
                return key.toLowerCase() === "status" ||
                    key.toLowerCase() === "stage"
                    ? "circle-dashed"
                    : "circle-chevron-down";
            case "title":
                return "type";
            case "text":
                return "align-left";
        }
    }

    function toggleIconPicker(trigger: HTMLElement): void {
        if (iconPickerOpen && iconAnchorEl === trigger) {
            iconPickerOpen = false;
            return;
        }
        coverPickerOpen = false;
        iconAnchorEl = trigger;
        iconPickerOpen = true;
    }

    function toggleCoverPicker(
        trigger: HTMLElement,
        align: "start" | "end"
    ): void {
        if (coverPickerOpen && coverAnchorEl === trigger) {
            coverPickerOpen = false;
            return;
        }
        iconPickerOpen = false;
        coverAnchorEl = trigger;
        coverAlign = align;
        coverPickerOpen = true;
    }
</script>

<div
    class="n-page-header pustakam-page-header pustakam-scope"
    class:is-compact={compact}
>
    {#if meta.cover}
        <div class="n-cover-banner" class:is-compact={compact}>
            {#if isCssBackgroundCover(meta.cover)}
                <div class="n-cover-fill" style:background={meta.cover}></div>
            {:else}
                <img
                    class="n-cover-img"
                    src={meta.cover}
                    alt=""
                    style:object-position={`center ${meta.coverPosition ?? 50}%`}
                />
            {/if}

            <div class="n-cover-controls">
                <button
                    type="button"
                    class="n-cover-btn"
                    onclick={(e) => toggleCoverPicker(e.currentTarget, "end")}
                >
                    Change cover
                </button>
                <button
                    type="button"
                    class="n-cover-btn"
                    onclick={() => setCoverValue(undefined)}
                >
                    Remove
                </button>
            </div>
        </div>
    {/if}

    <div class="n-header-inner">
        <div class="n-header-col">
            {#if meta.icon}
                <div
                    class="n-icon-anchor"
                    class:overlaps-cover={Boolean(meta.cover)}
                >
                    <button
                        type="button"
                        class="n-page-icon-btn"
                        title="Change icon"
                        onclick={(e) => toggleIconPicker(e.currentTarget)}
                    >
                        {#if meta.icon.kind === "emoji"}
                            <span class="n-page-emoji">{meta.icon.value}</span>
                        {:else}
                            <span
                                class="n-page-lucide"
                                use:lucide={meta.icon.value}
                            ></span>
                        {/if}
                    </button>
                </div>
            {/if}

            <div class="n-hover-controls">
                {#if !meta.icon}
                    <div class="n-inline-popover-wrap">
                        <button
                            type="button"
                            class="n-hover-chip"
                            onclick={(e) => toggleIconPicker(e.currentTarget)}
                        >
                            <span class="n-chip-ico" use:lucide={"smile"}
                            ></span>
                            <span>Add icon</span>
                        </button>
                    </div>
                {/if}

                {#if !meta.cover}
                    <div class="n-inline-popover-wrap">
                        <button
                            type="button"
                            class="n-hover-chip"
                            onclick={(e) =>
                                toggleCoverPicker(e.currentTarget, "start")}
                        >
                            <span class="n-chip-ico" use:lucide={"image"}
                            ></span>
                            <span>Add cover</span>
                        </button>
                    </div>
                {/if}

                {#if !meta.locked && !showPropertiesSection}
                    <button
                        type="button"
                        class="n-hover-chip"
                        onclick={openAddProperty}
                    >
                        <span class="n-chip-ico" use:lucide={"list-plus"}
                        ></span>
                        <span>Add property</span>
                    </button>
                {/if}

                <button
                    type="button"
                    class="n-hover-chip"
                    onclick={handleAddSubpage}
                >
                    <span class="n-chip-ico" use:lucide={"file-plus-2"}></span>
                    <span>Add subpage</span>
                </button>
            </div>

            <div class="n-title-row">
                <textarea
                    class="n-page-title-input"
                    rows="1"
                    use:autoResize={titleDraft}
                    value={titleDraft}
                    placeholder="Untitled"
                    disabled={Boolean(meta.locked)}
                    onfocus={() => (isEditingTitle = true)}
                    oninput={(e) => (titleDraft = e.currentTarget.value)}
                    onblur={commitTitle}
                    onkeydown={(e) => {
                        if (e.key === "Enter") {
                            e.preventDefault();
                            e.currentTarget.blur();
                            onEnterTitle?.();
                        }
                    }}
                ></textarea>
            </div>

            {#if showPropertiesSection}
                <div class="n-props-grid">
                    {#each displayProperties as [key, val] (key)}
                        {@const col = columnForProperty(key, val)}
                        <div class="n-prop-row">
                            <div class="n-prop-key">
                                <span
                                    class="n-prop-ico"
                                    use:lucide={propIconName(col.type, key)}
                                ></span>
                                <span class="n-prop-key-label">{key}</span>
                                {#if !meta.locked}
                                    <button
                                        type="button"
                                        class="n-prop-del-btn"
                                        title={`Remove ${key}`}
                                        onclick={() => void removeProperty(key)}
                                    >
                                        <span
                                            class="n-chip-ico"
                                            use:lucide={"x"}
                                        ></span>
                                    </button>
                                {/if}
                            </div>
                            <div class="n-prop-val">
                                <CellEditor
                                    column={col}
                                    value={val}
                                    variant="property"
                                    onUpdate={(nextVal: unknown) =>
                                        void updatePropertyValue(key, nextVal)}
                                    onCreateOption={(
                                        opt: string,
                                        color: PillColorName
                                    ) =>
                                        void handleCreateOption(
                                            key,
                                            opt,
                                            color
                                        )}
                                    onOptionColorChange={(
                                        opt: string,
                                        color: PillColorName
                                    ) =>
                                        void handleOptionColorChange(
                                            key,
                                            opt,
                                            color
                                        )}
                                    onRenameOption={(
                                        oldOpt: string,
                                        newOpt: string
                                    ) =>
                                        void handleRenameOption(
                                            key,
                                            oldOpt,
                                            newOpt
                                        )}
                                    onDeleteOption={(opt: string) =>
                                        void handleDeleteOption(key, opt)}
                                    onReorderOptions={(nextOrder: string[]) =>
                                        void handleReorderOptions(
                                            key,
                                            nextOrder
                                        )}
                                    loadExtraOptions={() =>
                                        plugin.databaseService.collectVaultOptionsForProperty(
                                            key
                                        )}
                                />
                            </div>
                        </div>
                    {/each}

                    {#if addingProp}
                        <div class="n-prop-add-row">
                            <input
                                bind:this={newPropKeyEl}
                                class="n-prop-edit-input"
                                type="text"
                                placeholder="Property name"
                                bind:value={newPropKey}
                                onkeydown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        void addNewProperty();
                                    } else if (e.key === "Escape") {
                                        addingProp = false;
                                        newPropKey = "";
                                        newPropVal = "";
                                    }
                                }}
                            />
                            <select
                                class="n-prop-type-select"
                                bind:value={newPropType}
                            >
                                {#each EDITABLE_PROPERTY_TYPES as pt (pt.value)}
                                    <option value={pt.value}>{pt.label}</option>
                                {/each}
                            </select>
                            <input
                                class="n-prop-edit-input"
                                type="text"
                                placeholder={newPropType === "multi_select"
                                    ? "Comma-separated values"
                                    : "Value (optional)"}
                                bind:value={newPropVal}
                                onkeydown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        void addNewProperty();
                                    } else if (e.key === "Escape") {
                                        addingProp = false;
                                        newPropKey = "";
                                        newPropVal = "";
                                    }
                                }}
                            />
                            <button
                                type="button"
                                class="pustakam-btn pustakam-btn-primary n-prop-save-btn"
                                onclick={() => void addNewProperty()}
                            >
                                Add
                            </button>
                            <button
                                type="button"
                                class="pustakam-btn n-prop-cancel-btn"
                                onclick={() => {
                                    addingProp = false;
                                    newPropKey = "";
                                    newPropVal = "";
                                }}
                            >
                                Cancel
                            </button>
                        </div>
                    {:else}
                        <button
                            type="button"
                            class="n-add-prop-btn"
                            onclick={openAddProperty}
                        >
                            <span class="n-chip-ico" use:lucide={"plus"}></span>
                            <span>Add a property</span>
                        </button>
                    {/if}
                </div>
            {/if}

            {#if showSubpages}
                <div class="n-subpages-bar">
                    {#each childPages as child (child.file.path)}
                        <button
                            type="button"
                            class="n-subpage-chip"
                            onclick={(e) =>
                                plugin.openPath(
                                    child.file.path,
                                    e.metaKey || e.ctrlKey
                                )}
                        >
                            <span class="n-subpage-ico">
                                {#if child.icon?.kind === "emoji"}
                                    <span>{child.icon.value}</span>
                                {:else if child.icon?.kind === "lucide"}
                                    <span
                                        class="n-chip-ico"
                                        use:lucide={child.icon.value}
                                    ></span>
                                {:else}
                                    <span
                                        class="n-chip-ico"
                                        use:lucide={child.kind === "database"
                                            ? "table-2"
                                            : "file-text"}
                                    ></span>
                                {/if}
                            </span>
                            <span class="n-subpage-title">{child.title}</span>
                        </button>
                    {/each}
                </div>
            {/if}
        </div>
    </div>
</div>

<Popover
    open={iconPickerOpen}
    anchor={iconAnchorEl}
    align="start"
    ariaLabel="Choose icon"
    onClose={() => (iconPickerOpen = false)}
>
    <IconPickerPopover
        currentIcon={meta.icon}
        onSelect={setIconValue}
        onClose={() => (iconPickerOpen = false)}
    />
</Popover>

<Popover
    open={coverPickerOpen}
    anchor={coverAnchorEl}
    align={coverAlign}
    ariaLabel="Choose cover"
    onClose={() => (coverPickerOpen = false)}
>
    <CoverPickerPopover
        currentCover={meta.cover}
        coverPosition={meta.coverPosition ?? 50}
        onSelect={setCoverValue}
        onPositionChange={setCoverPosition}
        onClose={() => (coverPickerOpen = false)}
    />
</Popover>

<style>
    .n-page-header {
        width: 100%;
        color: var(--n-text);
        user-select: none;
        position: relative;
    }

    .n-cover-banner {
        position: relative;
        width: 100%;
        height: 210px;
        overflow: visible;
    }

    .n-cover-banner.is-compact {
        height: 150px;
    }

    .n-cover-fill,
    .n-cover-img {
        width: 100%;
        height: 100%;
        display: block;
        object-fit: cover;
    }

    .n-cover-controls {
        position: absolute;
        right: 24px;
        bottom: 12px;
        display: flex;
        gap: 6px;
        opacity: 0;
        transition: opacity 0.14s ease;
    }

    .n-cover-banner:hover .n-cover-controls {
        opacity: 1;
    }

    .n-cover-btn {
        appearance: none;
        border: 1px solid var(--n-border);
        background-color: var(--n-bg-elevated);
        color: var(--n-text-secondary);
        font-size: 12px;
        font-weight: 500;
        padding: 4px 9px;
        border-radius: 4px;
        cursor: pointer;
        box-shadow: var(--n-shadow-card);
    }

    .n-cover-btn:hover {
        color: var(--n-text);
    }

    .n-header-inner {
        padding: 28px var(--n-leaf-gutter, 96px) 12px;
    }

    .n-page-header.is-compact .n-header-inner {
        padding: 20px 48px 10px;
    }

    .n-page-header.is-compact .n-header-col {
        max-width: 100%;
        margin: 0;
    }

    .n-header-col {
        max-width: var(--n-leaf-max-width, 708px);
        width: 100%;
        margin: 0 auto;
    }

    .n-icon-anchor {
        position: relative;
        display: inline-block;
        margin-bottom: 6px;
    }

    .n-icon-anchor.overlaps-cover {
        margin-top: -68px;
    }

    .n-page-icon-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        width: 78px;
        height: 78px;
        padding: 0;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        color: var(--n-text);
    }

    .n-page-icon-btn:hover {
        background-color: var(--n-bg-hover);
    }

    .n-page-emoji {
        font-size: 64px;
        line-height: 1;
    }

    .n-page-lucide :global(svg) {
        width: 56px;
        height: 56px;
        stroke-width: 1.5;
    }

    .n-inline-popover-wrap {
        position: relative;
        display: inline-flex;
    }

    .n-hover-controls {
        display: flex;
        align-items: center;
        gap: 4px;
        min-height: 24px;
        margin-bottom: 4px;
        opacity: 0;
        transition: opacity 0.12s ease;
    }

    .n-page-header:hover .n-hover-controls,
    .n-hover-controls:focus-within {
        opacity: 1;
    }

    .n-hover-chip {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 7px;
        border-radius: 4px;
        font-size: 13px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-hover-chip:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-chip-ico {
        display: inline-flex;
        align-items: center;
    }

    .n-chip-ico :global(svg) {
        width: 14px;
        height: 14px;
    }

    .n-title-row {
        margin-bottom: 10px;
    }

    .n-page-title-input {
        width: 100%;
        display: block;
        border: none !important;
        background: transparent !important;
        box-shadow: none !important;
        padding: 2px 0 !important;
        margin: 0 !important;
        min-height: 44px;
        resize: none !important;
        overflow: hidden !important;
        font-family: inherit !important;
        font-size: var(--n-leaf-title-size, 40px) !important;
        font-weight: 700 !important;
        line-height: 1.2 !important;
        letter-spacing: -0.015em;
        color: var(--n-text) !important;
        outline: none !important;
        word-break: break-word;
    }

    .n-page-header.is-compact .n-page-title-input {
        font-size: 32px !important;
        min-height: 38px;
    }

    .n-page-title-input::placeholder {
        color: var(--n-text-faint);
    }

    .n-props-grid {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 6px 0 12px;
        margin-bottom: 10px;
        border-bottom: 1px solid var(--n-border);
        font-family: var(--pustakam-font-sans);
    }

    .n-prop-row {
        display: grid;
        grid-template-columns: 164px minmax(0, 1fr);
        align-items: flex-start;
        min-height: 32px;
        gap: 6px;
    }

    .n-prop-key {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 6px;
        border-radius: 4px;
        color: var(--n-text-secondary);
        font-size: 13.5px;
        min-width: 0;
    }

    .n-prop-ico {
        color: var(--n-text-muted);
        display: inline-flex;
        flex-shrink: 0;
    }

    .n-prop-ico :global(svg) {
        width: 14px;
        height: 14px;
    }

    .n-prop-key-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        flex: 1;
    }

    .n-prop-del-btn {
        width: 18px;
        height: 18px;
        border-radius: 3px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--n-text-muted);
        opacity: 0;
        flex-shrink: 0;
    }

    .n-prop-row:hover .n-prop-del-btn {
        opacity: 1;
    }

    .n-prop-del-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-danger);
    }

    .n-prop-add-row {
        display: grid;
        grid-template-columns: 148px 104px minmax(0, 1fr) auto auto;
        align-items: center;
        gap: 6px;
        margin-top: 4px;
    }

    .n-prop-type-select {
        height: 28px;
        border-radius: 4px;
        border: 1px solid var(--n-border-strong);
        background-color: var(--n-bg);
        color: var(--n-text);
        font-size: 12.5px;
        padding: 0 6px;
    }

    .n-prop-save-btn,
    .n-prop-cancel-btn {
        height: 28px !important;
        padding: 0 10px !important;
        font-size: 12.5px !important;
    }

    .n-prop-val {
        min-width: 0;
        display: flex;
        align-items: center;
    }

    .n-prop-edit-input {
        width: 100%;
        padding: 4px 7px;
        border-radius: 4px;
        border: 1px solid var(--n-accent);
        background-color: var(--n-bg);
        color: var(--n-text);
        font-size: 13.5px;
        outline: none;
    }

    .n-add-prop-btn {
        appearance: none;
        border: none;
        background: transparent;
        box-shadow: none;
        align-self: flex-start;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 6px;
        margin-top: 2px;
        border-radius: 4px;
        font-size: 13px;
        color: var(--n-text-muted);
        cursor: pointer;
    }

    .n-add-prop-btn:hover {
        background-color: var(--n-bg-hover);
        color: var(--n-text-secondary);
    }

    .n-subpages-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        padding: 4px 0 8px;
    }

    .n-subpage-chip {
        appearance: none;
        border: 1px solid var(--n-border);
        background-color: var(--n-bg-subtle);
        box-shadow: none;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 9px;
        border-radius: 5px;
        font-size: 13px;
        color: var(--n-text);
        cursor: pointer;
        max-width: 240px;
    }

    .n-subpage-chip:hover {
        background-color: var(--n-bg-hover);
    }

    .n-subpage-ico {
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
    }

    .n-subpage-title {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        border-bottom: 1px solid var(--n-border-strong);
    }
</style>

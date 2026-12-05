import {
    Notice,
    PluginSettingTab,
    type App,
    type SettingDefinition,
    type SettingDefinitionItem,
} from "obsidian";
import { DEFAULT_SETTINGS } from "src/constants";
import type PustakamPlugin from "src/main";
import {
    getThemeDescriptor,
    getThemeDropdownOptions,
} from "src/themes/themeRegistry";
import type { PustakamSettings } from "src/types";

const validateWidth = (value: number): string | undefined =>
    Number.isInteger(value) && value >= 520 && value <= 1200
        ? undefined
        : "Enter a whole pixel width between 520 and 1200.";

const validatePeekWidth = (value: number): string | undefined =>
    Number.isInteger(value) && value >= 380 && value <= 1200
        ? undefined
        : "Enter a whole pixel width between 380 and 1200.";

export class PustakamSettingTab extends PluginSettingTab {
    icon = "book-open";

    constructor(
        app: App,
        private plugin: PustakamPlugin
    ) {
        super(app, plugin);
    }

    private get settings(): PustakamSettings {
        return this.plugin.settings;
    }

    private toggle(
        name: string,
        key: keyof PustakamSettings,
        desc?: string,
        options?: { visible?: () => boolean; disabled?: () => boolean }
    ): SettingDefinition {
        return {
            name,
            desc,
            visible: options?.visible,
            control: { type: "toggle", key, disabled: options?.disabled },
        };
    }

    private dropdown(
        name: string,
        key: keyof PustakamSettings,
        options: Record<string, string>,
        desc?: string,
        predicates?: { visible?: () => boolean; disabled?: () => boolean }
    ): SettingDefinition {
        return {
            name,
            desc,
            visible: predicates?.visible,
            control: {
                type: "dropdown",
                key,
                options,
                disabled: predicates?.disabled,
            },
        };
    }

    getControlValue(key: string): unknown {
        if (key === "hiddenFoldersText") {
            return this.settings.hiddenFolders.join("\n");
        }
        if (key === "enableSlashCommands") {
            return this.plugin.isSlashCommandsEnabled();
        }
        return (this.settings as unknown as Record<string, unknown>)[key];
    }

    async setControlValue(key: string, value: unknown): Promise<void> {
        if (key === "hiddenFoldersText") {
            const raw = typeof value === "string" ? value : "";
            this.settings.hiddenFolders = raw
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean);
        } else if (key === "enableSlashCommands") {
            const enabled = Boolean(value);
            if (this.settings.enablePustakamTheme) {
                this.settings.slashCommandsByTheme = {
                    ...this.settings.slashCommandsByTheme,
                    [this.settings.theme]: enabled,
                };
            } else {
                this.settings.enableSlashCommands = enabled;
            }
        } else {
            (this.settings as unknown as Record<string, unknown>)[key] = value;
        }
        await this.plugin.saveSettings();
        this.plugin.registerThemedDocument(this.containerEl?.ownerDocument);
        this.plugin.applyThemeSettings();
        this.plugin.refreshAllViews();
        if (key === "theme" || key === "enablePustakamTheme") {
            this.update();
        }
    }

    getSettingDefinitions(): SettingDefinitionItem[] {
        this.plugin.registerThemedDocument(this.containerEl?.ownerDocument);
        const themeEnabled = () => this.settings.enablePustakamTheme;
        const ribbonToggleVisible = () =>
            this.settings.enablePustakamTheme &&
            !getThemeDescriptor(this.settings.theme).alwaysShowRibbon;
        const pageLayoutVisible = () =>
            this.settings.enablePustakamTheme &&
            !getThemeDescriptor(this.settings.theme).hidePageHeader;
        const headerControlsVisible = () =>
            !this.settings.enablePustakamTheme ||
            !getThemeDescriptor(this.settings.theme).hidePageHeader;
        const headerDisabled = () =>
            !this.settings.showPageHeader ||
            (this.settings.enablePustakamTheme &&
                getThemeDescriptor(this.settings.theme).hidePageHeader);

        return [
            {
                type: "group",
                heading: "Appearance & typography",
                items: [
                    this.toggle(
                        "Enable Pustakam theme",
                        "enablePustakamTheme",
                        "Apply a Pustakam workspace theme. Turn off to keep Obsidian's own theme untouched."
                    ),
                    this.dropdown(
                        "Theme",
                        "theme",
                        getThemeDropdownOptions(),
                        "Visual theme preset applied to the workspace.",
                        { visible: themeEnabled }
                    ),
                    this.dropdown(
                        "Default page font",
                        "defaultFont",
                        {
                            default: "Default (Theme font)",
                            serif: "Serif (Lyon / Georgia)",
                            mono: "Mono (iA Writer / Menlo)",
                        },
                        "Default typography for pages that do not set pustakam-font in frontmatter.",
                        { visible: themeEnabled }
                    ),
                    this.toggle(
                        "Small text by default",
                        "defaultSmallText",
                        "Use a smaller body text size by default.",
                        { visible: themeEnabled }
                    ),
                    this.toggle(
                        "Full width by default",
                        "defaultFullWidth",
                        "Expand page content across the pane instead of centering to the readable column.",
                        { visible: pageLayoutVisible }
                    ),
                    {
                        name: "Standard page width (px)",
                        desc: "Centered column width for standard pages. Default is 708px.",
                        visible: pageLayoutVisible,
                        control: {
                            type: "number",
                            key: "standardPageWidthPx",
                            min: 520,
                            max: 1200,
                            step: 10,
                            validate: validateWidth,
                        },
                    },
                    this.toggle(
                        "Hide Obsidian left ribbon",
                        "hideObsidianRibbon",
                        "Hide the slim Obsidian icon strip on the far left for a cleaner sidebar edge.",
                        { visible: ribbonToggleVisible }
                    ),
                ],
            },
            {
                type: "group",
                heading: "Navigation & page nesting",
                items: [
                    this.toggle(
                        "Show Pustakam sidebar on startup",
                        "showSidebarOnStartup",
                        "Automatically reveal the Pustakam nested page tree in the left sidebar."
                    ),
                    this.toggle(
                        "Collapse folder-notes into nested pages",
                        "collapseFolderNotes",
                        "Display Folder/Folder.md and Folder/Folder.base as single expandable nested pages."
                    ),
                    this.toggle(
                        "Show database rows in sidebar tree",
                        "showDatabaseRowsInSidebar",
                        "Include individual database row notes underneath database nodes in the sidebar."
                    ),
                    this.toggle(
                        "Show top breadcrumb bar",
                        "showBreadcrumbs",
                        "Replace Obsidian's header bar with back/forward controls, breadcrumbs, favorites, and page style menu."
                    ),
                    {
                        name: "Hidden folders",
                        desc: "One folder name per line to hide from the sidebar and Quick find.",
                        control: {
                            type: "textarea",
                            key: "hiddenFoldersText",
                            placeholder: `attachments\n${this.app.vault.configDir}`,
                        },
                    },
                ],
            },
            {
                type: "group",
                heading: "Pages & slash commands",
                items: [
                    this.toggle(
                        "Show page header",
                        "showPageHeader",
                        "Display full-bleed cover, icon picker, editable title, and inline properties above note content.",
                        { visible: headerControlsVisible }
                    ),
                    this.toggle(
                        "Show page properties by default",
                        "showPageProperties",
                        "Render frontmatter properties as inline property rows under the page title.",
                        {
                            visible: headerControlsVisible,
                            disabled: headerDisabled,
                        }
                    ),
                    this.toggle(
                        "Show child subpage links",
                        "showSubpageList",
                        "Display clickable child page chips under the header on folder-note parent pages.",
                        {
                            visible: headerControlsVisible,
                            disabled: headerDisabled,
                        }
                    ),
                    this.toggle(
                        "Enable slash commands (/)",
                        "enableSlashCommands",
                        "Type / in the editor to insert headings, to-do lists, toggles, callouts, tables, subpages, and databases."
                    ),
                ],
            },
            {
                type: "group",
                heading: "Databases",
                items: [
                    this.toggle(
                        "Open .base files in Pustakam database view",
                        "interceptBaseFiles",
                        "Automatically display .base databases using Pustakam's table, board, gallery, and list views."
                    ),
                    this.dropdown(
                        "Default row open mode",
                        "defaultPeekMode",
                        {
                            side: "Side peek drawer",
                            center: "Center peek modal",
                            split: "Split tab",
                            tab: "New tab",
                            full: "Current tab",
                        },
                        "How database rows open when clicked.",
                        { visible: () => this.plugin.supportsPeekDrawers() }
                    ),
                    this.dropdown(
                        "Database row open mode",
                        "tabRowOpenMode",
                        {
                            split: "Split tab",
                            tab: "New tab",
                        },
                        "How database pages open when clicked in this theme.",
                        { visible: () => !this.plugin.supportsPeekDrawers() }
                    ),
                    {
                        name: "Side peek drawer width (px)",
                        desc: "Initial width of the resizable right-hand side peek drawer.",
                        visible: () =>
                            this.plugin.supportsPeekDrawers() &&
                            this.settings.defaultPeekMode === "side",
                        control: {
                            type: "number",
                            key: "sidePeekWidthPx",
                            min: 380,
                            max: 1200,
                            step: 20,
                            validate: validatePeekWidth,
                        },
                    },
                ],
            },
            {
                type: "group",
                heading: "Tether reading mode",
                items: [
                    this.toggle(
                        "Enable Tether",
                        "enableTether",
                        "Show focus read mode, article import, and Tether page indicators."
                    ),
                ],
            },
            {
                type: "group",
                heading: "Reset",
                items: [
                    {
                        name: "Reset preferences to defaults",
                        desc: "Restore all Pustakam preferences to their default values while keeping favorites and expanded folders.",
                        render: (setting) => {
                            this.plugin.registerThemedDocument(
                                setting.settingEl.ownerDocument
                            );
                            setting.addButton((btn) =>
                                btn.setButtonText("Reset").onClick(async () => {
                                    const {
                                        favorites,
                                        expandedPaths,
                                        recentPaths,
                                    } = this.plugin.settings;
                                    this.plugin.settings = {
                                        ...DEFAULT_SETTINGS,
                                        favorites,
                                        expandedPaths,
                                        recentPaths,
                                        slashCommandsByTheme: {},
                                        hiddenFolders: [
                                            ...DEFAULT_SETTINGS.hiddenFolders,
                                        ],
                                    };
                                    await this.plugin.saveSettings();
                                    this.plugin.applyThemeSettings();
                                    this.plugin.refreshAllViews();
                                    this.update();
                                    new Notice(
                                        "Pustakam preferences reset to defaults."
                                    );
                                })
                            );
                        },
                    },
                ],
            },
        ];
    }
}

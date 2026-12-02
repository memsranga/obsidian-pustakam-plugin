import type { PustakamSettings, WorkspaceTheme } from "src/types";

export interface WorkspaceThemeDescriptor {
    id: WorkspaceTheme;
    label: string;
    bodyClass: string;
    alwaysShowRibbon: boolean;
    hidePageHeader: boolean;
    supportsPeekDrawers: boolean;
    defaultEnableSlashCommands: boolean;
}

export const WORKSPACE_THEMES: readonly WorkspaceThemeDescriptor[] = [
    {
        id: "notion",
        label: "Notion",
        bodyClass: "pustakam-theme-notion",
        alwaysShowRibbon: false,
        hidePageHeader: false,
        supportsPeekDrawers: true,
        defaultEnableSlashCommands: true,
    },
    {
        id: "vscode",
        label: "VS Code",
        bodyClass: "pustakam-theme-vscode",
        alwaysShowRibbon: true,
        hidePageHeader: true,
        supportsPeekDrawers: false,
        defaultEnableSlashCommands: false,
    },
] as const;

export function getThemeDescriptor(
    themeId: WorkspaceTheme
): WorkspaceThemeDescriptor {
    return (
        WORKSPACE_THEMES.find((t) => t.id === themeId) ?? WORKSPACE_THEMES[0]!
    );
}

export function resolveSlashCommandsEnabled(
    settings: Pick<
        PustakamSettings,
        | "enablePustakamTheme"
        | "theme"
        | "enableSlashCommands"
        | "slashCommandsByTheme"
    >
): boolean {
    if (!settings.enablePustakamTheme) {
        return settings.enableSlashCommands;
    }
    const override = settings.slashCommandsByTheme[settings.theme];
    if (typeof override === "boolean") {
        return override;
    }
    return getThemeDescriptor(settings.theme).defaultEnableSlashCommands;
}

export function getAllThemeBodyClasses(): string[] {
    return WORKSPACE_THEMES.map((t) => t.bodyClass);
}

export function getThemeDropdownOptions(): Record<string, string> {
    const options: Record<string, string> = {};
    for (const theme of WORKSPACE_THEMES) {
        options[theme.id] = theme.label;
    }
    return options;
}

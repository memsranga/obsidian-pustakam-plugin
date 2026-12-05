import { FRONTMATTER_KEYS } from "src/constants";
import type { PageFont, PageIcon, PageMeta } from "src/types";

const LEADING_EMOJI_REGEX =
    /^((?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)+)\s+(.*)$/u;

export function splitLeadingEmoji(name: string): {
    emoji?: string;
    title: string;
} {
    const match = LEADING_EMOJI_REGEX.exec(name.trim());
    if (!match || !match[1] || !match[2]) {
        return { title: name };
    }
    return {
        emoji: match[1],
        title: match[2].trim() || name,
    };
}

export function parseIconValue(raw: unknown): PageIcon | undefined {
    if (typeof raw !== "string") return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith("lucide:")) {
        const name = trimmed.slice("lucide:".length).trim();
        return name ? { kind: "lucide", value: name } : undefined;
    }
    return { kind: "emoji", value: trimmed };
}

export function serializeIconValue(icon: PageIcon | undefined): string | null {
    if (!icon || !icon.value.trim()) return null;
    return icon.kind === "lucide"
        ? `lucide:${icon.value.trim()}`
        : icon.value.trim();
}

export function isPageFont(value: unknown): value is PageFont {
    return value === "default" || value === "serif" || value === "mono";
}

export function parsePageMetaFromFrontmatter(
    frontmatter: Record<string, unknown> | null | undefined,
    fallbackName?: string
): PageMeta {
    const fm = frontmatter ?? {};
    const explicitIcon = parseIconValue(fm[FRONTMATTER_KEYS.icon]);
    let icon = explicitIcon;
    if (!icon && fallbackName) {
        const split = splitLeadingEmoji(fallbackName);
        if (split.emoji) {
            icon = { kind: "emoji", value: split.emoji };
        }
    }

    const coverRaw = fm[FRONTMATTER_KEYS.cover];
    const cover =
        typeof coverRaw === "string" && coverRaw.trim()
            ? coverRaw.trim()
            : undefined;

    const posRaw = fm[FRONTMATTER_KEYS.coverPosition];
    const coverPosition =
        typeof posRaw === "number" && Number.isFinite(posRaw)
            ? Math.min(100, Math.max(0, posRaw))
            : undefined;

    const fontRaw = fm[FRONTMATTER_KEYS.font];
    const font = isPageFont(fontRaw) ? fontRaw : undefined;

    const smallTextRaw = fm[FRONTMATTER_KEYS.smallText];
    const smallText =
        typeof smallTextRaw === "boolean" ? smallTextRaw : undefined;

    const fullWidthRaw = fm[FRONTMATTER_KEYS.fullWidth];
    const fullWidth =
        typeof fullWidthRaw === "boolean" ? fullWidthRaw : undefined;

    const lockedRaw = fm[FRONTMATTER_KEYS.locked];
    const locked = typeof lockedRaw === "boolean" ? lockedRaw : undefined;

    const showPropertiesRaw = fm[FRONTMATTER_KEYS.showProperties];
    const showProperties =
        typeof showPropertiesRaw === "boolean" ? showPropertiesRaw : undefined;

    const tetherRaw = fm[FRONTMATTER_KEYS.tether];
    const tether = typeof tetherRaw === "boolean" ? tetherRaw : undefined;

    return {
        icon,
        cover,
        coverPosition,
        font,
        smallText,
        fullWidth,
        locked,
        showProperties,
        tether,
    };
}

export function isCssBackgroundCover(cover: string): boolean {
    const trimmed = cover.trim();
    return (
        trimmed.startsWith("#") ||
        trimmed.startsWith("rgb(") ||
        trimmed.startsWith("rgba(") ||
        trimmed.startsWith("hsl(") ||
        trimmed.startsWith("linear-gradient(") ||
        trimmed.startsWith("radial-gradient(")
    );
}

export function getDisplayTitle(
    basename: string,
    hasExplicitIcon: boolean
): string {
    if (hasExplicitIcon) return basename;
    return splitLeadingEmoji(basename).title;
}

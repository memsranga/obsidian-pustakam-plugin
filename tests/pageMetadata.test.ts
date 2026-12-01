import { describe, expect, it } from "vitest";
import {
    isCssBackgroundCover,
    parseIconValue,
    parsePageMetaFromFrontmatter,
    serializeIconValue,
    splitLeadingEmoji,
} from "src/page/pageMetadata";

describe("pageMetadata", () => {
    it("splits leading emoji from page and database titles", () => {
        expect(splitLeadingEmoji("💭 Thoughts")).toEqual({
            emoji: "💭",
            title: "Thoughts",
        });
        expect(splitLeadingEmoji("🔖 Bookmarks")).toEqual({
            emoji: "🔖",
            title: "Bookmarks",
        });
        expect(splitLeadingEmoji("PrintMate")).toEqual({
            title: "PrintMate",
        });
    });

    it("parses frontmatter metadata and falls back to leading emoji icon", () => {
        const meta = parsePageMetaFromFrontmatter(
            {
                "pustakam-font": "serif",
                "pustakam-small-text": true,
                "pustakam-full-width": true,
                "pustakam-cover": "#529CCA",
                "pustakam-cover-position": 40,
            },
            "💭 Thoughts"
        );

        expect(meta).toEqual({
            icon: { kind: "emoji", value: "💭" },
            cover: "#529CCA",
            coverPosition: 40,
            font: "serif",
            smallText: true,
            fullWidth: true,
            locked: undefined,
            showProperties: undefined,
        });
    });

    it("round-trips lucide and emoji icon values and detects CSS background covers", () => {
        const lucide = parseIconValue("lucide:rocket");
        expect(lucide).toEqual({ kind: "lucide", value: "rocket" });
        expect(serializeIconValue(lucide)).toBe("lucide:rocket");
        expect(serializeIconValue({ kind: "emoji", value: "🚀" })).toBe("🚀");

        expect(isCssBackgroundCover("#E16F64")).toBe(true);
        expect(
            isCssBackgroundCover("linear-gradient(135deg, #fff, #000)")
        ).toBe(true);
        expect(
            isCssBackgroundCover("https://images.example.com/hero.jpg")
        ).toBe(false);
    });
});

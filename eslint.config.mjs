import svelteParser from "svelte-eslint-parser";
import tsParser from "@typescript-eslint/parser";
import tseslint from "typescript-eslint";
import eslintPluginSvelte from "eslint-plugin-svelte";
import obsidianmd from "eslint-plugin-obsidianmd";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig(
    globalIgnores([
        "node_modules",
        "dist",
        "coverage",
        ".obsidian-cache",
        "artifacts",
        "main.js",
        "styles.css",
        "data.json",
        "eslint.config.mjs",
        "esbuild.config.mjs",
        "version-bump.mjs",
    ]),
    ...obsidianmd.configs.recommended,
    ...eslintPluginSvelte.configs["flat/prettier"],
    {
        files: ["**/*.{ts,mts}"],
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname,
            },
        },
        rules: {
            "@typescript-eslint/switch-exhaustiveness-check": "error",
            "@typescript-eslint/no-unused-vars": [
                "error",
                {
                    args: "all",
                    argsIgnorePattern: "^_",
                    caughtErrors: "all",
                    caughtErrorsIgnorePattern: "^_",
                    destructuredArrayIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                    ignoreRestSiblings: true,
                },
            ],
            "obsidianmd/ui/sentence-case": [
                "warn",
                {
                    brands: [
                        "Obsidian",
                        "GitHub",
                        "Pustakam",
                        "Tether",
                        "Notion",
                        "VS Code",
                        "Evernote",
                        "Lucide",
                        "Lyon",
                        "Georgia",
                        "Menlo",
                        "iA Writer",
                    ],
                    acronyms: [
                        "URL",
                        "PDF",
                        "ISO",
                        "UI",
                        "UX",
                        "CSS",
                        "HTML",
                        "YAML",
                        "OK",
                    ],
                },
            ],
        },
    },
    {
        files: ["tests/**/*.{ts,mts}"],
        rules: {
            "@typescript-eslint/unbound-method": "off",
        },
    },
    {
        files: ["**/*.svelte"],
        plugins: {
            "@typescript-eslint": tseslint.plugin,
        },
        languageOptions: {
            parser: svelteParser,
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname,
                extraFileExtensions: [".svelte"],
                parser: tsParser,
            },
        },
        rules: {
            "no-undef": "off",
            "@typescript-eslint/switch-exhaustiveness-check": "error",
            "@typescript-eslint/no-unused-vars": [
                "error",
                {
                    args: "all",
                    argsIgnorePattern: "^_",
                    caughtErrors: "all",
                    caughtErrorsIgnorePattern: "^_",
                    destructuredArrayIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                    ignoreRestSiblings: true,
                },
            ],
        },
    }
);

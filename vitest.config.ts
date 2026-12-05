import path from "path";
import { fileURLToPath } from "url";
import { compile, preprocess } from "svelte/compiler";
import { sveltePreprocess } from "svelte-preprocess";
import { defineConfig, type Plugin } from "vitest/config";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function svelteVitestPlugin(): Plugin {
    const preprocessor = sveltePreprocess();
    return {
        name: "pustakam-vitest-svelte",
        enforce: "pre",
        async transform(code: string, id: string) {
            const cleanId = id.split("?")[0] ?? id;
            if (!cleanId.endsWith(".svelte")) return null;
            const preprocessed = await preprocess(code, preprocessor, {
                filename: cleanId,
            });
            const compiled = compile(preprocessed.code, {
                filename: cleanId,
                generate: "client",
                css: "injected",
                dev: true,
            });
            return {
                code: compiled.js.code,
                map: compiled.js.map,
            };
        },
    };
}

export default defineConfig({
    plugins: [svelteVitestPlugin()],
    resolve: {
        conditions: ["browser"],
        alias: {
            obsidian: path.resolve(dirname, "tests/stubs/obsidian.ts"),
            src: path.resolve(dirname, "src"),
        },
    },
    test: {
        environment: "node",
        include: ["tests/**/*.test.ts"],
        setupFiles: ["tests/setup.ts"],
        coverage: {
            provider: "v8",
            reporter: ["text", "html"],
            reportsDirectory: "coverage",
        },
    },
});

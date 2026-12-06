import * as path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "../..");

export const config: WebdriverIO.Config = {
    runner: "local",
    framework: "mocha",
    specs: ["./specs/**/*.e2e.ts"],
    maxInstances: 1,
    capabilities: [
        {
            browserName: "obsidian",
            browserVersion: "latest",
            "wdio:obsidianOptions": {
                installerVersion: "latest",
                plugins: [repoRoot],
                vault: "./vaults/pustakam-vault",
                copy: true,
            },
        },
    ],
    services: ["obsidian"],
    reporters: ["obsidian"],
    cacheDir: path.resolve(repoRoot, ".obsidian-cache"),
    mochaOpts: {
        ui: "bdd",
        timeout: 120000,
    },
    logLevel: "warn",
};

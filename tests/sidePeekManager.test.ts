import { TFile, type WorkspaceLeaf } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "src/constants";
import type PustakamPlugin from "src/main";
import { SidePeekManager } from "src/ui/drawers/sidePeekManager";

vi.mock("src/ui/drawers/SidePeekDrawer.svelte", () => ({ default: {} }));

function setup(allowPeek = false) {
    const root = {};
    const source = {
        parent: {},
        getRoot: () => root,
        getContainer: () => root,
    } as unknown as WorkspaceLeaf;
    const targets: WorkspaceLeaf[] = [];
    const live = new Set<WorkspaceLeaf>([source]);
    const createTarget = (container: unknown) => {
        const target = {
            parent: {},
            getContainer: () => container,
        } as WorkspaceLeaf;
        targets.push(target);
        live.add(target);
        return target;
    };
    const getLeaf = vi.fn(() => createTarget(root));
    const createLeafBySplit = vi.fn((leaf: WorkspaceLeaf) =>
        createTarget(leaf.getContainer())
    );
    const plugin = {
        settings: { ...DEFAULT_SETTINGS, tabRowOpenMode: "split" as const },
        supportsPeekDrawers: () => allowPeek,
        openFileInLeaf: vi.fn(),
        openPath: vi.fn(),
        app: {
            workspace: {
                rootSplit: root,
                getMostRecentLeaf: () => source,
                iterateAllLeaves: (cb: (leaf: WorkspaceLeaf) => void) =>
                    live.forEach(cb),
                setActiveLeaf: vi.fn(),
                getLeaf,
                createLeafBySplit,
            },
        },
    };
    return {
        manager: new SidePeekManager(plugin as unknown as PustakamPlugin),
        plugin,
        source,
        targets,
        live,
        root,
    };
}

describe("split-tab database row routing", () => {
    it("reuses a live neighboring split for subsequent rows", async () => {
        const { manager, plugin, source, targets } = setup();
        const first = Object.assign(new TFile(), { path: "First.md" });
        const second = Object.assign(new TFile(), { path: "Second.md" });
        await manager.openFile(first, undefined, source);
        await manager.openFile(second, undefined, source);
        expect(targets).toHaveLength(1);
        expect(plugin.openFileInLeaf).toHaveBeenLastCalledWith(
            targets[0],
            second
        );
    });

    it.each(["closed", "merged"])(
        "creates a new split if the target was %s",
        async (state) => {
            const { manager, source, targets, live } = setup();
            const file = new TFile();
            await manager.openFile(file, "split", source);
            if (state === "closed") live.delete(targets[0]!);
            else targets[0]!.parent = source.parent;
            await manager.openFile(file, "split", source);
            expect(targets).toHaveLength(2);
        }
    );

    it("maps peek requests to the VS Code row preference and honors explicit tabs", async () => {
        const { manager, plugin, source, targets } = setup();
        const file = Object.assign(new TFile(), { path: "Row.md" });
        await manager.openFile(file, "center", source);
        expect(targets).toHaveLength(1);
        await manager.openFile(file, "tab", source);
        expect(plugin.openPath).toHaveBeenCalledWith(file.path, true);
        expect(targets).toHaveLength(1);
    });

    it("keeps Notion's explicit split and current-tab routes", async () => {
        const { manager, plugin, source } = setup(true);
        const file = new TFile();
        await manager.openFile(file, "split", source);
        await manager.openFile(file, "full", source);
        expect(plugin.openFileInLeaf).toHaveBeenLastCalledWith(source, file);
    });

    it("replaces a cached split moved into another window", async () => {
        const { manager, plugin, source, targets } = setup();
        const file = new TFile();
        await manager.openFile(file, "split", source);
        const popout = {} as ReturnType<WorkspaceLeaf["getContainer"]>;
        targets[0]!.getContainer = () => popout;
        await manager.openFile(file, "split", source);
        expect(targets).toHaveLength(2);
        expect(plugin.openFileInLeaf).toHaveBeenLastCalledWith(
            targets[1],
            file
        );
    });

    it.each([false, true])(
        "keeps pop-out split and current-tab routes in their owning window, peek=%s",
        async (allowPeek) => {
            const { manager, plugin, source, targets, live, root } =
                setup(allowPeek);
            const mainLeaf = {
                getRoot: () => root,
                getContainer: () => root,
            } as WorkspaceLeaf;
            live.add(mainLeaf);
            plugin.app.workspace.getMostRecentLeaf = () => mainLeaf;
            const popout = {} as ReturnType<WorkspaceLeaf["getContainer"]>;
            source.getRoot = () => popout;
            source.getContainer = () => popout;
            const file = new TFile();

            await manager.openFile(
                file,
                allowPeek ? "split" : undefined,
                source
            );
            expect(targets[0]!.getContainer()).toBe(popout);
            await manager.openFile(file, "full", source);
            expect(plugin.openFileInLeaf).toHaveBeenLastCalledWith(
                source,
                file
            );
        }
    );

    it("resolves an unanchored command to the most recent pop-out leaf", () => {
        const { manager, plugin, source, live, root } = setup();
        const mainLeaf = {} as WorkspaceLeaf;
        live.add(mainLeaf);
        const popout = {} as ReturnType<WorkspaceLeaf["getContainer"]>;
        source.getRoot = () => popout;
        source.getContainer = () => popout;
        plugin.app.workspace.getMostRecentLeaf = vi.fn((container?: unknown) =>
            container === root ? mainLeaf : source
        );
        expect(manager.resolveTargetLeaf()).toBe(source);
    });

    it("does not reuse a closed preferred source leaf", () => {
        const { manager, plugin, source, live } = setup();
        live.delete(source);
        const recent = {} as WorkspaceLeaf;
        live.add(recent);
        plugin.app.workspace.getMostRecentLeaf = () => recent;
        expect(manager.resolveTargetLeaf(source)).toBe(recent);
    });
});

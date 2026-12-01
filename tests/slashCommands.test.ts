import { describe, expect, it } from "vitest";
import { filterSlashCommands, SLASH_COMMANDS } from "src/editor/slashCommands";

describe("slashCommands", () => {
    it("returns all commands when query is empty", () => {
        expect(filterSlashCommands("")).toHaveLength(SLASH_COMMANDS.length);
    });

    it("ranks exact id and keyword matches ahead of substring matches", () => {
        const h1 = filterSlashCommands("h1");
        expect(h1[0]?.id).toBe("h1");

        const h4 = filterSlashCommands("h4");
        expect(h4[0]?.id).toBe("h4");

        const todo = filterSlashCommands("todo");
        expect(todo[0]?.id).toBe("todo");

        const callout = filterSlashCommands("warn");
        expect(callout[0]?.id).toBe("callout-warning");

        const db = filterSlashCommands("db");
        expect(db[0]?.id).toBe("database");
    });
});

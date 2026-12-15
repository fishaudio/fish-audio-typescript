import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as sdk from "../src/index.js";
// @ts-expect-error: a plain module, shared with record.mjs, which runs it on main's build
import { record } from "./fixtures/option-parity/cases.mjs";

/**
 * The same table on `main`'s build, recorded by
 * `node tests/fixtures/option-parity/record.mjs <main's dist/esm/index.js>`; not written by hand.
 * Re-recorded when a change to what requests carry is intended; the pull request that does it
 * lists the cases that changed (the last: the key from FISH_API_KEY no longer written into the
 * caller's options changed "env changed after construction", "getter apiKey", "frozen options").
 */
const main: Record<string, unknown[]> = JSON.parse(readFileSync(new URL("./fixtures/option-parity/expected.json", import.meta.url), "utf8"));

describe("what requests carry, and what `_options` is, against main", () => {
    it("is the same as on main for every construction style", async () => {
        const branch: Record<string, unknown[]> = await record(sdk);
        expect(Object.keys(branch)).toEqual(Object.keys(main));
        for (const [name, sent] of Object.entries(branch)) {
            expect({ name, sent }).toEqual({ name, sent: main[name] });
        }
    });
});

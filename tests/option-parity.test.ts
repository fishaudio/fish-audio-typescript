import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as sdk from "../src/index.js";
// @ts-expect-error: a plain module, shared with record.mjs, which runs it on main's build
import { record } from "./fixtures/option-parity/cases.mjs";

type Sent = { method?: string; url?: string; authorization?: string | null; custom?: Record<string, string>; error?: string };

/** The same table on `main`'s build, recorded by record.mjs; not written by hand. */
const main: Record<string, Sent[]> = JSON.parse(readFileSync(new URL("./fixtures/option-parity/expected.json", import.meta.url), "utf8"));

/** Where this branch differs from `main` on purpose: `main` threw, or wrote into the caller's options. */
const differs: Record<string, (sent: Sent[]) => void> = {
    // main wrote the key from FISH_API_KEY into the options object; a second client from it kept that key.
    "env changed after construction": (sent) => expect(sent.map((s) => s.authorization)).toEqual(["Bearer sk-fake-parity-0000", "Bearer sk-fake-parity-env-2"]),
    // main threw assigning the key to a getter-only or frozen options object; the key is read once here.
    "getter apiKey": (sent) => expect(sent.map((s) => s.authorization)).toEqual(["Bearer sk-fake-parity-0000-1", "Bearer sk-fake-parity-0000-1"]),
    "frozen options": (sent) => expect(sent).toEqual([{ ...main.plain![0], custom: { "x-tenant": "a" } }]),
    // main threw on auth.tokens through a Proxy (a private field).
    "Proxy-wrapped client and resource": (sent) => expect(sent).toEqual([main["Proxy-wrapped client and resource"]![0], { ...main["client.request"]![0], method: "POST", url: "https://parity.example/v1/auth/tokens" }]),
};

describe("what requests carry, against main", () => {
    it("is the same as on main for every construction style, except where main threw or wrote into the caller's options", async () => {
        const branch: Record<string, Sent[]> = await record(sdk);
        expect(Object.keys(branch)).toEqual(Object.keys(main));
        for (const [name, sent] of Object.entries(branch)) {
            if (name in differs) {
                expect(main[name]!.some((s) => s.error) || name.startsWith("env")).toBe(true);
                differs[name]!(sent);
            } else {
                expect({ name, sent }).toEqual({ name, sent: main[name] });
            }
        }
    });
});

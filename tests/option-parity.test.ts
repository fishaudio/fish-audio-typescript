import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as sdk from "../src/index.js";
// @ts-expect-error: a plain module, shared with record.mjs, which runs it on main's build
import { record } from "./fixtures/option-parity/cases.mjs";

type Sent = { method?: string; url?: string; authorization?: string | null; custom?: Record<string, string>; error?: string };

/** The same table on `main`'s build, recorded by record.mjs; not written by hand. */
const main: Record<string, Sent[]> = JSON.parse(readFileSync(new URL("./fixtures/option-parity/expected.json", import.meta.url), "utf8"));

/** Where this branch differs from `main` on purpose, each listed in the pull request: `main` threw, wrote into the caller's options, or showed the key in `_options`. */
const differs: Record<string, (sent: Sent[]) => void> = {
    // main wrote the key from FISH_API_KEY into the options object; a second client from it kept that key.
    "env changed after construction": (sent) => expect(sent.map((s) => s.authorization)).toEqual(["Bearer sk-fake-parity-0000", "Bearer sk-fake-parity-env-2"]),
    // main threw assigning the key to a getter-only or frozen options object; the key is read once here.
    "getter apiKey": (sent) => expect(sent.map((s) => s.authorization)).toEqual(["Bearer sk-fake-parity-0000-1", "Bearer sk-fake-parity-0000-1"]),
    "frozen options": (sent) => expect(sent).toEqual([{ ...main.plain![0], custom: { "x-tenant": "a" } }]),
    // `_options.apiKey` reads as a function, so code that rotates only a string key leaves it.
    "subclass rotating only a string key": (sent) => expect(sent).toEqual(main.plain),
    // `_options.headers` leaves out Authorization, so a copy of it passed to a call carries none and the key is sent.
    "call headers from a spread of _options.headers": (sent) =>
        expect(sent).toEqual([{ ...main["call headers from a spread of _options.headers"]![0], authorization: "Bearer sk-fake-parity-0000" }]),
    // main threw on auth.tokens through a Proxy (a private field).
    "Proxy-wrapped client and resource": (sent) => expect(sent).toEqual([main["Proxy-wrapped client and resource"]![0], { ...main["client.request"]![0], method: "POST", url: "https://parity.example/v1/auth/tokens" }]),
};

describe("what requests carry, against main", () => {
    it("is the same as on main for every construction style, except where listed", async () => {
        const branch: Record<string, Sent[]> = await record(sdk);
        expect(Object.keys(branch)).toEqual(Object.keys(main));
        for (const [name, sent] of Object.entries(branch)) {
            if (name in differs) {
                differs[name]!(sent);
            } else {
                expect({ name, sent }).toEqual({ name, sent: main[name] });
            }
        }
    });
});

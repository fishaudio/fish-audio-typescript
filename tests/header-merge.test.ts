/// <reference types="node" />
/**
 * The SDK sets some single-value headers itself: Authorization, model (text to
 * speech) and, when there is a body, Content-Type. A caller who names one of
 * them in another spelling ("authorization") used to send both, and fetch
 * joined the values into one header ("Bearer key, Bearer other"), which the
 * Fish Audio API answers with 401. Such a header now counts as the SDK's, so
 * the caller's value is used once, as it already was for the same spelling.
 * For these names an earlier value or supplier under another spelling is
 * replaced and not run, and null or undefined removes it, exactly as for the
 * same spelling; a supplier with side effects therefore no longer runs.
 *
 * Every HTTP call is now on the shared core (`client.user` since block E stage
 * 2, `voices.get` and `voices.search` since stage 3, `voices.update`,
 * `voices.delete`, `voices.ivc.create` and `speechToText.convert` since stage 4,
 * `textToSpeech.convert` since stage 5, `client.agents`, `client.request()`) and
 * sends one value per name: the last source wins. Before, a header a caller set
 * in two spellings was sent with both values joined; `mergeHeaders` below still
 * merges the other headers exactly as on main, where the client options and the
 * realtime handshakes use it.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FishAudioClient } from "../src/index.js";
import { mergeHeaders } from "../src/core/headers.js";
import { SDK_USER_AGENT } from "../src/core/userAgent.js";

let server: Server;
let baseUrl: string;
const requests: IncomingMessage[] = [];

beforeAll(async () => {
    server = createServer((request, response) => {
        requests.push(request);
        request.resume();
        response.setHeader("Content-Type", "application/json");
        response.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const last = () => requests[requests.length - 1]!.headers;

describe("a header the SDK sets, named by the caller in another spelling", () => {
    it.each(["authorization", "AUTHORIZATION", "Authorization"])(
        "a per-call %s replaces the API key's",
        async (name) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.user.get_api_credit({ headers: { [name]: "Bearer other" } });
            expect(last().authorization).toBe("Bearer other");
            await client.user.get_api_credit();
            expect(last().authorization).toBe("Bearer key");
        },
    );

    it("a per-call authorization supplier replaces it, whatever the supplier returns", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.user.get_api_credit({ headers: { authorization: () => "Bearer other" } });
        expect(last().authorization).toBe("Bearer other");
        // As for the same spelling: the supplier replaced the header, then sent nothing.
        await client.user.get_api_credit({ headers: { authorization: () => null } });
        expect(last().authorization).toBeUndefined();
        await client.user.get_api_credit({ headers: { authorization: () => undefined } });
        expect(last().authorization).toBeUndefined();
    });

    it("the SDK's Authorization replaces a client-level authorization", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { authorization: "Bearer other" } });
        await client.user.get_api_credit();
        expect(last().authorization).toBe("Bearer key");
    });

    it("a per-call Model replaces the SDK's model header", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.textToSpeech.convert({ text: "hi" }, "s1", { headers: { Model: "s2.1-pro" } });
        expect(last().model).toBe("s2.1-pro");
    });

    it.each([
        ["authorization", null],
        ["AUTHORIZATION", undefined],
    ])("a per-call %s: %s removes the API key's Authorization", async (name, value) => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.user.get_api_credit({ headers: { [name]: value } });
        expect(last().authorization).toBeUndefined();
    });

    it.each([
        ["Model", null],
        ["MODEL", undefined],
    ])("a per-call %s: %s removes the SDK's model header", async (name, value) => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.textToSpeech.convert({ text: "hi" }, "s1", { headers: { [name]: value } });
        expect(last().model).toBeUndefined();
    });

    it("a client-level Model is removed by a per-call model: null", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { Model: "transcribe-1-pro" } });
        await client.user.get_api_credit({ headers: { model: null } });
        expect(last().model).toBeUndefined();
    });

    it("a replaced authorization supplier is not run, so a header reading its state sees the old state", async () => {
        let state = "old";
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: {
                authorization: () => {
                    state = "fresh";
                    return null;
                },
                "X-Tenant": () => state,
            },
        });
        await client.user.get_api_credit();
        expect(last().authorization).toBe("Bearer key");
        expect(last()["x-tenant"]).toBe("old");
    });

    it("a per-call content-type replaces the Content-Type the SDK set from the body", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.textToSpeech.convert({ text: "hi" }, "s1", { headers: { "content-type": "application/x-test" } });
        expect(last()["content-type"]).toBe("application/x-test");
    });
});

describe("textToSpeech.convert, on the shared core since stage 5: one value per header name, as every other call", () => {
    it("another header in two spellings from two sources is sent once, with the caller's value (before: both, joined)", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { Accept: "text/plain" } });
        await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { accept: "application/json" } });
        expect(last().accept).toBe("application/json");
    });

    it("two spellings in one source, after the same header from an earlier source: the later one (before: \"b, c\")", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { Accept: "a" } });
        await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { Accept: "b", accept: "c" } });
        expect(last().accept).toBe("c");
    });

    it("a header replaced under the same spelling keeps its position, so suppliers run in the same order", async () => {
        let token = "old";
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: { "X-Token": "old", "X-Copy": () => token },
        });
        await client.textToSpeech.convert({ text: "hi" }, "s3-pro", {
            headers: {
                "x-token": "sibling",
                "X-Token": () => {
                    token = "fresh";
                    return "fresh";
                },
            },
        });
        expect(last()["x-copy"]).toBe("fresh");
    });

    it.each([null, undefined])("%s in another spelling removes the header (before: left it in place)", async (value) => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { "X-Tenant": "a" } });
        await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { "x-tenant": value } });
        expect(last()["x-tenant"]).toBeUndefined();
    });

    it("User-Agent: the caller's value of the call, else the client's, is appended to the SDK's (before: the client's won)", async () => {
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: { "User-Agent": "a", "user-agent": "b" },
        });
        await client.textToSpeech.convert({ text: "hi" }, "s3-pro");
        expect(last()["user-agent"]).toBe(`${SDK_USER_AGENT} b`);
        await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { "User-Agent": "c" } });
        expect(last()["user-agent"]).toBe(`${SDK_USER_AGENT} c`);
    });
});

describe("calls on the shared core (client.user, voices.*, speechToText.convert): one value per header name, the last source wins", () => {
    it("a caller's Content-Type in two spellings without a body is sent once, the later one", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.voices.delete("v", { headers: { "Content-Type": "a", "content-type": "b" } });
        expect(last()["content-type"]).toBe("b");
        await client.voices.delete("v", { headers: { "content-type": "b", "Content-Type": "a" } });
        expect(last()["content-type"]).toBe("a");
    });

    it("another header in two spellings from two sources is sent once, with the caller's value", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { Accept: "text/plain" } });
        await client.user.get_api_credit({ headers: { accept: "application/json" } });
        expect(last().accept).toBe("application/json");
    });

    it("two spellings in one source: the later one", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { Accept: "a" } });
        await client.user.get_api_credit({ headers: { Accept: "b", accept: "c" } });
        expect(last().accept).toBe("c");
    });

    it.each([null, undefined])("%s in another spelling removes the header", async (value) => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { "X-Tenant": "a" } });
        await client.user.get_api_credit({ headers: { "x-tenant": value } });
        expect(last()["x-tenant"]).toBeUndefined();
    });

    it("User-Agent: the caller's value of the call, else the client's, is appended to the SDK's", async () => {
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: { "User-Agent": "a", "user-agent": "b" },
        });
        await client.user.get_api_credit();
        expect(last()["user-agent"]).toBe(`${SDK_USER_AGENT} b`);
        await client.user.get_api_credit({ headers: { "User-Agent": "c" } });
        expect(last()["user-agent"]).toBe(`${SDK_USER_AGENT} c`);
    });
});

/** mergeHeaders as it is on main (8456321), for the equivalence test below. */
function mainMergeHeaders<T>(...headersArray: (Record<string, T> | null | undefined)[]): Record<string, T> {
    const result: Record<string, T> = {};
    for (const [key, value] of headersArray
        .filter((headers) => headers != null)
        .flatMap((headers) => Object.entries(headers))) {
        if (value != null) {
            result[key] = value;
        } else if (key in result) {
            delete result[key];
        }
    }
    return result;
}

describe("every header the SDK does not set is merged exactly as on main", () => {
    const NAMES = [
        ...["X-A", "x-a", "X-a"],
        ...["Accept", "accept", "ACCEPT"],
        ...["Traceparent", "traceparent"],
        ...["User-Agent", "user-agent"],
        ...["Content-Type", "content-type"],
        ...["constructor", "toString", "hasOwnProperty", "valueOf"],
    ];

    function random(seed: number): () => number {
        let state = seed;
        return () => {
            state = (state * 1103515245 + 12345) % 2147483648;
            return state / 2147483648;
        };
    }

    it("3000 generated sets of sources give the same names, order, values and supplier calls", async () => {
        const next = random(31);
        const pick = <T>(items: T[]): T => items[Math.floor(next() * items.length)]!;
        for (let run = 0; run < 3000; run++) {
            const calls: string[][] = [[], []];
            const sources = Array.from({ length: 1 + Math.floor(next() * 3) }, (_, s) => {
                if (next() < 0.1) {
                    return next() < 0.5 ? null : undefined;
                }
                const source: Record<string, unknown> = {};
                for (let i = 0; i < Math.floor(next() * 5); i++) {
                    const name = pick(NAMES);
                    const kind = next();
                    const id = `${run}.${s}.${i}`;
                    source[name] =
                        kind < 0.5
                            ? `v${id}`
                            : kind < 0.65
                              ? null
                              : kind < 0.75
                                ? undefined
                                : (which: number) => {
                                      calls[which]!.push(id);
                                      return next() < 0.8 ? `f${id}` : null;
                                  };
                }
                return source;
            });

            const expected = Object.entries(mainMergeHeaders(...(sources as Record<string, unknown>[])));
            const actual = Object.entries(mergeHeaders(...(sources as Record<string, unknown>[])));
            expect(actual.map(([name]) => name)).toEqual(expected.map(([name]) => name));
            actual.forEach(([, value], i) => expect(Object.is(value, expected[i]![1])).toBe(true));

            // Resolving in order runs the same suppliers in the same order.
            for (const [which, entries] of [expected, actual].entries()) {
                for (const [, value] of entries) {
                    if (typeof value === "function") {
                        value(which);
                    }
                }
            }
            expect(calls[1]).toEqual(calls[0]);
        }
    });
});

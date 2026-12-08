/// <reference types="node" />
/**
 * `apiKey` accepts a string, a promise or a function (sync or async), for
 * example one that reads the key from a secret manager. Every HTTP request
 * sends the key it resolves to as `Authorization: Bearer <key>`, with the same
 * precedence as a string key, and a key function is called where the fetcher
 * calls every other header function: after the request is built, on each attempt.
 */
import { createReadStream } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { decode } from "@msgpack/msgpack";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { FishAudioClient, type TTSRequest } from "../src/index.js";

let server: Server;
let baseUrl: string;
const requests: { headers: IncomingHttpHeaders; body: Buffer }[] = [];
/** Answers a request; the default answers 200 with a JSON body. */
let respond: (response: ServerResponse, index: number) => void;
const ok = (response: ServerResponse) => {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ _id: "voice-1" }));
};

beforeAll(async () => {
    server = createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", () => {
            requests.push({ headers: request.headers, body: Buffer.concat(chunks) });
            respond(response, requests.length - 1);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
    respond = ok;
    delete process.env.FISH_API_KEY;
});
respond = ok;

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const calls: [string, (client: FishAudioClient) => Promise<unknown>][] = [
    ["textToSpeech.convert", (c) => c.textToSpeech.convert({ text: "hi" })],
    ["speechToText.convert", (c) => c.speechToText.convert({ audio: new File([], "a.wav") })],
    ["voices.search", (c) => c.voices.search()],
    ["voices.get", (c) => c.voices.get("voice-1")],
    ["voices.update", (c) => c.voices.update("voice-1", { title: "T" })],
    ["voices.delete", (c) => c.voices.delete("voice-1")],
    ["voices.ivc.create", (c) => c.voices.ivc.create({ title: "T", voices: [new File([Uint8Array.of(1)], "a.wav")] })],
    ["user.get_api_credit", (c) => c.user.get_api_credit()],
    ["user.get_package", (c) => c.user.get_package()],
];

describe.each([
    ["a string", () => "test-key"],
    ["a promise", () => Promise.resolve("test-key")],
    ["a function", () => () => "test-key"],
    ["an async function", () => async () => "test-key"],
])("apiKey as %s", (_kind, apiKey) => {
    it.each(calls)("%s sends it as Authorization", async (_name, call) => {
        const client = new FishAudioClient({ apiKey: apiKey(), baseUrl });
        const before = requests.length;
        await call(client);
        expect(requests.length).toBe(before + 1);
        expect(requests[before]!.headers.authorization).toBe("Bearer test-key");
    });
});

/** Each key form, counting how often the client calls it. */
function keyForms(key: string) {
    const counted = { calls: 0 };
    const forms: [string, () => FishAudioClient.Options["apiKey"]][] = [
        ["a string", () => key],
        ["a promise", () => Promise.resolve(key)],
        ["a function", () => () => (counted.calls++, key)],
        ["an async function", () => async () => (counted.calls++, key)],
    ];
    return { counted, forms };
}

describe("which Authorization is sent: every key form as a string key", () => {
    const { counted, forms } = keyForms("client-key");
    // [case, client headers, per-call options, expected Authorization, client key called]
    const table: [string, Record<string, string>, Record<string, unknown>, string | undefined, boolean][] = [
        ["client apiKey alone", {}, {}, "Bearer client-key", true],
        ["over a client-level Authorization header", { Authorization: "Bearer header-key" }, {}, "Bearer client-key", true],
        ["under a per-call apiKey", {}, { apiKey: "call-key" }, "Bearer call-key", false],
        ["under a per-call Authorization header", {}, { headers: { authorization: "Bearer call-header" } }, "Bearer call-header", false],
        ["under a per-call Authorization null", {}, { headers: { Authorization: null } }, undefined, false],
        [
            "per-call header over per-call apiKey",
            {},
            { apiKey: "call-key", headers: { Authorization: "Bearer call-header" } },
            "Bearer call-header",
            false,
        ],
    ];
    describe.each(forms)("apiKey as %s", (kind, apiKey) => {
        it.each(table)("%s", async (_case, headers, options, expected, called) => {
            counted.calls = 0;
            const client = new FishAudioClient({ apiKey: apiKey(), baseUrl, headers });
            await client.user.get_api_credit(options);
            expect(requests[requests.length - 1]!.headers.authorization).toBe(expected);
            if (kind.includes("function")) expect(counted.calls).toBe(called ? 1 : 0);
        });
    });

    it.each(forms)("apiKey as %s wins over FISH_API_KEY", async (_kind, apiKey) => {
        process.env.FISH_API_KEY = "env-key";
        await new FishAudioClient({ apiKey: apiKey(), baseUrl }).user.get_api_credit();
        expect(requests[requests.length - 1]!.headers.authorization).toBe("Bearer client-key");
    });

    it("FISH_API_KEY is used when there is no apiKey", async () => {
        process.env.FISH_API_KEY = "env-key";
        await new FishAudioClient({ baseUrl }).user.get_api_credit();
        expect(requests[requests.length - 1]!.headers.authorization).toBe("Bearer env-key");
    });
});

describe("a key function", () => {
    it("is not called, and does not fail the call, when a per-call Authorization replaces it", async () => {
        const client = new FishAudioClient({
            baseUrl,
            apiKey: async () => {
                throw new Error("vault down");
            },
        });
        for (const authorization of ["Bearer call-header", () => "Bearer call-header", null]) {
            await client.user.get_api_credit({ headers: { Authorization: authorization } });
            const expected = authorization === null ? undefined : "Bearer call-header";
            expect(requests[requests.length - 1]!.headers.authorization).toBe(expected);
        }
    });

    it("that throws rejects the call with its error; one that returns undefined sends no Authorization", async () => {
        const failing = new FishAudioClient({
            baseUrl,
            apiKey: () => {
                throw new Error("vault down");
            },
        });
        await expect(failing.user.get_api_credit()).rejects.toThrow("vault down");
        await new FishAudioClient({ baseUrl, apiKey: async () => undefined }).user.get_api_credit();
        expect(requests[requests.length - 1]!.headers.authorization).toBeUndefined();
    });

    it("is called again for a retry", async () => {
        const first = requests.length;
        respond = (response, index) => {
            if (index > first) return ok(response);
            response.statusCode = 503;
            response.setHeader("Retry-After", "1");
            response.end();
        };
        let calls = 0;
        const client = new FishAudioClient({ baseUrl, apiKey: async () => `k${++calls}` });
        await client.user.get_api_credit({ maxRetries: 1 });
        expect(requests.slice(first).map((r) => r.headers.authorization)).toEqual(["Bearer k1", "Bearer k2"]);
    });

    it("leaves what a call sends as it was when the call was made", async () => {
        const client = new FishAudioClient({ baseUrl, apiKey: async () => "k" });
        const before = requests.length;
        const request: TTSRequest = { text: "first" };
        const headers: Record<string, string> = { "X-Turn": "1" };
        const one = client.textToSpeech.convert(request, "s2.1-pro", { headers });
        request.text = "second";
        headers["X-Turn"] = "2";
        const two = client.textToSpeech.convert(request, "s2.1-pro", { headers });
        await Promise.all([one, two]);
        const sent = requests.slice(before).map((r) => [(decode(r.body) as TTSRequest).text, r.headers["x-turn"]]);
        expect(sent.sort()).toEqual([
            ["first", "1"],
            ["second", "2"],
        ]);
    });

    it.each([
        ["speechToText.convert", (c: FishAudioClient, s: any) => c.speechToText.convert({ audio: s })],
        ["voices.ivc.create", (c: FishAudioClient, s: any) => c.voices.ivc.create({ title: "T", voices: [s] })],
        ["voices.update", (c: FishAudioClient, s: any) => c.voices.update("voice-1", { title: "T", cover_image: s })],
    ])("%s: an upload stream that fails while the key is awaited rejects the call", async (_name, call) => {
        const client = new FishAudioClient({ baseUrl, apiKey: () => sleep(150).then(() => "k") });
        await expect(call(client, createReadStream("/nonexistent/fish-audio-test.wav"))).rejects.toThrow(/ENOENT/);
    });
});

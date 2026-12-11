import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient } from "../src/index.js";

// A browser app sends its calls through its own same-origin proxy with a
// relative baseUrl such as "/api/fish", so the API key stays on its server.
// 0.13.0 and 0.13.1 threw "Could not build GET /model: Invalid URL. Check
// baseUrl." in the four reads below. The promise of 0.13.2: with a relative
// base URL they send exactly what 0.12.0 sent; with an absolute one, exactly
// what 0.13.1 sent. The fixture holds both, recorded with the published packages.

type Row = [baseUrl: string, call: string, sent: string];
const { relative, absolute, relativeWrites }: { relative: Row[]; absolute: Row[]; relativeWrites: Row[] } = JSON.parse(
    readFileSync(new URL("./fixtures/relative-base-url.json", import.meta.url), "utf8"),
);

const calls: Record<string, (client: FishAudioClient) => Promise<unknown>> = {
    "voices.search": (c) => c.voices.search({ title: "a b", page_size: 2 }),
    "voices.get": (c) => c.voices.get("v 1#ü"),
    "user.get_package": (c) => c.user.get_package(),
    "user.get_api_credit": (c) => c.user.get_api_credit(),
    "voices.search queryParams": (c) => c.voices.search({}, { queryParams: { tag: ["x", "y"], n: 1 } }),
};

const audio = new Blob([new Uint8Array([1, 2, 3])], { type: "audio/wav" });
/** Text to speech and the moved writes, which took a relative base URL in 0.12.0 and 0.13.1. */
const writes: Record<string, (client: FishAudioClient) => Promise<unknown>> = {
    "textToSpeech.convert": (c) => c.textToSpeech.convert({ text: "hi" }),
    "textToSpeech.convert queryParams": (c) => c.textToSpeech.convert({ text: "hi" }, "s1", { queryParams: { a: "x y", n: 1 } }),
    "speechToText.convert": (c) => c.speechToText.convert({ audio }),
    "voices.update": (c) => c.voices.update("v 1#ü", { title: "t" }),
    "voices.delete": (c) => c.voices.delete("v 1#ü"),
    "voices.ivc.create": (c) => c.voices.ivc.create({ title: "t", voices: [audio] }),
};

const fetchMock = vi.fn<typeof fetch>();

/** What fetch received, or the error when nothing was sent. */
async function sent(baseUrl: string, call: (client: FishAudioClient) => Promise<unknown>): Promise<string> {
    fetchMock.mockClear();
    try {
        await call(new FishAudioClient({ apiKey: "k", baseUrl, maxRetries: 0 }));
    } catch (error) {
        if (fetchMock.mock.calls.length === 0) {
            return `ERR ${(error as Error).message}`;
        }
    }
    return String(fetchMock.mock.calls[0]![0]);
}

beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(
        async () =>
            new Response(JSON.stringify({ items: [], agents: [], total: 0, _id: "v", credit: "0", has_more: false }), {
                status: 200,
                headers: { "content-type": "application/json" },
            }),
    );
});
afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

describe.each([
    ["plain Node", undefined],
    ["a browser page", new URL("https://app.example/page")],
])("in %s", (_, location) => {
    beforeEach(() => {
        if (location) {
            vi.stubGlobal("location", location);
        }
    });

    it.each(relative)("relative %j, %s: sends what 0.12.0 sent", async (baseUrl, call, expected) => {
        expect(await sent(baseUrl, calls[call]!)).toBe(expected);
    });

    it.each(absolute)("absolute %j, %s: sends what 0.13.1 sent", async (baseUrl, call, expected) => {
        expect(await sent(baseUrl, calls[call]!)).toBe(expected);
    });

    it.each(relativeWrites)("relative %j, %s: sends what 0.12.0 and 0.13.1 sent", async (baseUrl, call, expected) => {
        expect(await sent(baseUrl, writes[call]!)).toBe(expected);
    });
});

it("covers the four reads with /api/fish and /api/fish/", () => {
    for (const baseUrl of ["/api/fish", "/api/fish/"]) {
        const covered = relative.filter(([base]) => base === baseUrl).map(([, call]) => call);
        expect(covered).toEqual(expect.arrayContaining(["voices.search", "voices.get", "user.get_package", "user.get_api_credit"]));
    }
});

it("covers text to speech and the moved writes with /api/fish and /api/fish/", () => {
    for (const baseUrl of ["/api/fish", "/api/fish/"]) {
        const covered = relativeWrites.filter(([base]) => base === baseUrl).map(([, call]) => call);
        expect(covered).toEqual(expect.arrayContaining(Object.keys(writes)));
    }
});

it("client.agents and client.request() refuse a relative base URL, as in 0.12.0 and 0.13.1", async () => {
    expect(await sent("/api/fish", (c) => c.agents.list())).toBe(
        "ERR Could not build GET /v1/agent/agents: Invalid URL. Check baseUrl.",
    );
    expect(await sent("/api", (c) => c.request("GET", "/..//evil.test/x"))).toBe(
        "ERR Could not build GET /..//evil.test/x: Invalid URL. Check baseUrl.",
    );
});

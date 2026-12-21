// A JSON body cannot hold NaN or Infinity: `JSON.stringify` writes them as `null`,
// which the API reads as a value (on a retention update, "use the team default").
// The SDK refuses such a body with a FishAudioError that names the field, and
// sends nothing. An explicit null is still sent as null.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, FishAudioError } from "../src/index.js";

const BASE = "https://api.test";
const fetchMock = vi.fn<typeof fetch>();
const client = new FishAudioClient({ apiKey: "key", baseUrl: BASE, maxRetries: 0 });

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const sentBody = (call = 0) => String(fetchMock.mock.calls[call]![1]?.body);

async function refusal(call: () => Promise<unknown>): Promise<FishAudioError> {
    const error = await call().then(
        () => undefined,
        (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(FishAudioError);
    expect(fetchMock).not.toHaveBeenCalled();
    return error as FishAudioError;
}

beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => json({}));
});
afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

describe("a non-finite number in a JSON body", () => {
    it.each([
        ["NaN", Number.NaN],
        ["Infinity", Number.POSITIVE_INFINITY],
        ["-Infinity", Number.NEGATIVE_INFINITY],
    ])("is refused at the top level (%s), naming the field, and nothing is sent", async (shown, value) => {
        const error = await refusal(() => client.agents.campaigns.update("c", { max_concurrency: value }));
        expect(error.message).toBe(`max_concurrency is ${shown}; a JSON body cannot hold NaN or Infinity. Nothing was sent.`);
    });

    it("is refused on a body shaped like a retention update, { hours: NaN }, as from Number(process.env.UNSET)", async () => {
        const error = await refusal(() => client.request("PATCH", "/v1/agent/agents/a/data-retention", { body: { hours: Number(undefined) } }));
        expect(error.message).toBe("hours is NaN; a JSON body cannot hold NaN or Infinity. Nothing was sent.");
    });

    it.each([
        ["NaN", Number.NaN],
        ["Infinity", Number.POSITIVE_INFINITY],
        ["-Infinity", Number.NEGATIVE_INFINITY],
    ])("is refused when nested in objects and arrays (%s), with its path", async (shown, value) => {
        const body = { tools: [{ name: "a" }, { limits: { scores: [1, value] } }] };
        const error = await refusal(() => client.request("POST", "/v1/x", { body }));
        expect(error.message).toBe(`tools[1].limits.scores[1] is ${shown}; a JSON body cannot hold NaN or Infinity. Nothing was sent.`);
    });

    it("is refused in fields added with bodyParams or additionalBodyParameters", async () => {
        const nested = { llm: { temperature: Number.NaN } };
        expect((await refusal(() => client.agents.config.update("a", {}, { bodyParams: nested }))).message).toMatch(/^llm\.temperature is NaN;/);
        expect((await refusal(() => client.agents.config.update("a", {}, { additionalBodyParameters: nested }))).message).toMatch(
            /^llm\.temperature is NaN;/,
        );
    });

    it("is refused as a whole body, a Number object, and after toJSON", async () => {
        expect((await refusal(() => client.request("POST", "/v1/x", { body: Number.NaN }))).message).toMatch(/^The body is NaN;/);
        expect((await refusal(() => client.request("POST", "/v1/x", { body: { n: new Number(Infinity) } }))).message).toMatch(/^n is Infinity;/);
        expect((await refusal(() => client.request("POST", "/v1/x", { body: { v: { toJSON: () => -Infinity } } }))).message).toMatch(
            /^v is -Infinity;/,
        );
    });
});

describe("a JSON body without non-finite numbers is sent as before", () => {
    it("sends an explicit null as null", async () => {
        await client.agents.campaigns.update("c", { max_concurrency: null });
        expect(sentBody()).toBe('{"max_concurrency":null}');
        await client.request("PATCH", "/v1/agent/agents/a/data-retention", { body: { hours: null } });
        expect(sentBody(1)).toBe('{"hours":null}');
    });

    it("sends a normal number, nested values and arrays unchanged", async () => {
        await client.agents.campaigns.update("c", { max_concurrency: 3 });
        expect(sentBody()).toBe('{"max_concurrency":3}');
        const body = { a: 0, b: -1.5, c: [1, { d: 1e308 }], e: "NaN", f: null, g: undefined };
        await client.request("POST", "/v1/x", { body });
        expect(sentBody(1)).toBe(JSON.stringify(body));
    });

    it("sends an object that appears twice in the body, as JSON.stringify does", async () => {
        const shared = { n: 1 };
        await client.request("POST", "/v1/x", { body: { a: shared, b: [shared] } });
        expect(sentBody()).toBe('{"a":{"n":1},"b":[{"n":1}]}');
    });
});

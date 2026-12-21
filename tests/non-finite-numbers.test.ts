// A JSON body cannot hold NaN or Infinity: `JSON.stringify` writes them as `null`,
// which the API reads as a value (on a retention update, "use the team default").
// The SDK refuses such a body with a FishAudioError that names the field, and
// sends nothing. An explicit null is still sent as null.
import { runInNewContext } from "node:vm";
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
        expect(error.message).toBe(`max_concurrency is ${shown}; a JSON body cannot hold NaN or Infinity. This attempt was not sent.`);
    });

    it("is refused on a body shaped like a retention update, { hours: NaN }, as from Number(process.env.UNSET)", async () => {
        const error = await refusal(() => client.request("PATCH", "/v1/agent/agents/a/data-retention", { body: { hours: Number(undefined) } }));
        expect(error.message).toBe("hours is NaN; a JSON body cannot hold NaN or Infinity. This attempt was not sent.");
    });

    it.each([
        ["NaN", Number.NaN],
        ["Infinity", Number.POSITIVE_INFINITY],
        ["-Infinity", Number.NEGATIVE_INFINITY],
    ])("is refused when nested in objects and arrays (%s), with its path", async (shown, value) => {
        const body = { tools: [{ name: "a" }, { limits: { scores: [1, value] } }] };
        const error = await refusal(() => client.request("POST", "/v1/x", { body }));
        expect(error.message).toBe(`tools[1].limits.scores[1] is ${shown}; a JSON body cannot hold NaN or Infinity. This attempt was not sent.`);
    });

    it("is refused in fields added with bodyParams or additionalBodyParameters", async () => {
        const nested = { llm: { temperature: Number.NaN } };
        expect((await refusal(() => client.agents.config.update("a", {}, { bodyParams: nested }))).message).toMatch(/^llm\.temperature is NaN;/);
        expect((await refusal(() => client.agents.config.update("a", {}, { additionalBodyParameters: nested }))).message).toMatch(
            /^llm\.temperature is NaN;/,
        );
    });

    it("is refused as a whole body, a Number object, and after toJSON", async () => {
        // @ts-expect-error A body is typed as an object; plain JavaScript can still pass a number.
        expect((await refusal(() => client.request("POST", "/v1/x", { body: Number.NaN }))).message).toMatch(/^The body is NaN;/);
        expect((await refusal(() => client.request("POST", "/v1/x", { body: { n: new Number(Infinity) } }))).message).toMatch(/^n is Infinity;/);
        expect((await refusal(() => client.request("POST", "/v1/x", { body: { v: { toJSON: () => -Infinity } } }))).message).toMatch(
            /^v is -Infinity;/,
        );
    });
});

describe("a non-finite number is found in what JSON.stringify would write", () => {
    it("refuses a Number object from another realm, and one that converts to NaN", async () => {
        const foreign: unknown = runInNewContext("new Number(Infinity)");
        expect((await refusal(() => client.request("POST", "/v1/x", { body: { n: foreign } }))).message).toMatch(/^n is Infinity;/);
        const converts = Object.assign(new Number(3), { [Symbol.toPrimitive]: () => Number.NaN });
        expect((await refusal(() => client.request("POST", "/v1/x", { body: { n: converts } }))).message).toMatch(/^n is NaN;/);
    });

    it("converts a Number object once, and sends a Proxy of one as JSON.stringify does", async () => {
        let i = 0;
        const counting = Object.assign(new Number(0), { valueOf: () => ++i });
        await client.request("POST", "/v1/x", { body: { n: counting } });
        expect(sentBody()).toBe('{"n":1}');
        await client.request("POST", "/v1/x", { body: { n: new Proxy(new Number(1), {}) } });
        expect(sentBody(1)).toBe('{"n":{}}');
    });

    it("sends a deep body as before, and refuses NaN at that depth with a FishAudioError", async () => {
        const nest = (value: unknown) => {
            let body: unknown = value;
            // Deeper than JSON.stringify reaches with a replacer, within what it reaches without one.
            for (let depth = 0; depth < 4000; depth++) {
                body = [body];
            }
            return body as object;
        };
        await client.request("POST", "/v1/x", { body: nest(1) });
        expect(sentBody()).toBe(`${"[".repeat(4000)}1${"]".repeat(4000)}`);
        fetchMock.mockClear();
        expect((await refusal(() => client.request("POST", "/v1/x", { body: nest(Number.NaN) }))).message).toMatch(/^(\[0\]){4000} is NaN;/);
    });

    it("refuses a body with a cycle as JSON.stringify does, with its TypeError", async () => {
        const body: Record<string, unknown> = { a: [1] };
        (body.a as unknown[]).push(body);
        const error = await client.request("POST", "/v1/x", { body }).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(TypeError);
        expect(String(error)).toMatch(/circular/i);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("quotes a key that is not a plain name, so the path names one field", async () => {
        const message = async (body: object) => (await refusal(() => client.request("POST", "/v1/x", { body }))).message;
        expect(await message({ "a.b": Number.NaN })).toMatch(/^\["a\.b"\] is NaN;/);
        expect(await message({ a: { b: Number.NaN } })).toMatch(/^a\.b is NaN;/);
        expect(await message({ "": Number.NaN })).toMatch(/^\[""\] is NaN;/);
        expect(await message({ a: { "x y": [Number.NaN] } })).toMatch(/^a\["x y"\]\[0\] is NaN;/);
    });
});

describe("a JSON body without non-finite numbers is sent as before", () => {
    it("sends what JSON.stringify writes: toJSON, boxed values, key order, an own __proto__ key", async () => {
        const body = JSON.parse('{"z":1,"__proto__":{"p":2},"a":[3]}') as Record<string, unknown>;
        Object.assign(body, { d: new Date(0), s: new String("s"), b: new Boolean(false), f: () => 1, u: [undefined, () => 1] });
        await client.request("POST", "/v1/x", { body });
        expect(sentBody()).toBe(JSON.stringify(body));
    });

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

// `additionalBodyParameters`, the per-call option of @elevenlabs/elevenlabs-js (checked
// against 2.82.0), so that a user who moves from it keeps their request options.
//
// What ElevenLabs does with it: on a JSON body it spreads the fields over the body,
// the caller's winning (core/requestBody.js, mergeAdditionalBodyParameters); a call
// without a body accepts the option and ignores it. Here:
// - client.agents and client.request(): another name for bodyParams, so the same
//   request; both names in one call throw a TypeError before anything is sent.
// - textToSpeech.convert() (a MessagePack map): spread over the body, as on JSON.
// - speechToText.convert(), voices.ivc.create(), voices.update() (multipart): each field
//   replaces a form field of its name, as bodyParams does for client.request()'s form.
//   ElevenLabs leaves multipart bodies unchanged; this SDK sends the fields instead.
// - user.*, voices.search(), voices.get(), voices.delete(): accepted and ignored.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { decode } from "@msgpack/msgpack";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, FishAudioError } from "../src/index.js";

const BASE = "https://api.test";
const fetchMock = vi.fn<typeof fetch>();
const client = new FishAudioClient({ apiKey: "key", baseUrl: BASE });

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const audio = () => new Response(Uint8Array.of(1, 2, 3), { status: 200, headers: { "content-type": "audio/mpeg" } });
const VOICE = { _id: "v1", title: "t", samples: [], tags: [], languages: [] };

const sent = (call = 0) => {
    const [url, init] = fetchMock.mock.calls[call]!;
    return { url: String(url), method: init?.method, body: init?.body };
};
const form = (call = 0) => sent(call).body as FormData;
const msgpack = (call = 0) => decode(sent(call).body as Uint8Array) as Record<string, unknown>;

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

describe("client.agents and client.request(): another name for bodyParams", () => {
    it("adds the same fields to a JSON body as bodyParams", async () => {
        fetchMock.mockImplementation(async () => json({}));
        const extra = { new_section: { on: true } };
        await client.agents.config.update("a", { llm: { custom: null } }, { bodyParams: extra });
        await client.agents.config.update("a", { llm: { custom: null } }, { additionalBodyParameters: extra });
        expect(JSON.parse(String(sent(1).body))).toEqual({ llm: { custom: null }, new_section: { on: true } });
        expect(sent(1).body).toEqual(sent(0).body);
    });

    it("spreads over client.request()'s body, the caller's field winning, as ElevenLabs does", async () => {
        fetchMock.mockImplementation(async () => json({}));
        await client.request("POST", "/v1/x", { body: { a: 1, b: 2 } }, { additionalBodyParameters: { b: 3, c: 4 } });
        expect(JSON.parse(String(sent().body))).toEqual({ a: 1, b: 3, c: 4 });
    });

    it("is the whole JSON body when the call has none", async () => {
        fetchMock.mockImplementation(async () => json({}));
        await client.request("POST", "/v1/x", {}, { additionalBodyParameters: { c: 4 } });
        expect(JSON.parse(String(sent().body))).toEqual({ c: 4 });
    });

    it("adds the same fields to client.request()'s form as bodyParams", async () => {
        fetchMock.mockImplementation(async () => json({}));
        const request = { form: { name: "a", file: new File(["hi"], "a.md") } };
        await client.request("POST", "/v1/x", request, { bodyParams: { name: "b", extra: 1 } });
        await client.request("POST", "/v1/x", request, { additionalBodyParameters: { name: "b", extra: 1 } });
        for (const call of [0, 1]) {
            expect([...form(call).keys()]).toEqual(["name", "file", "extra"]);
            expect([form(call).get("name"), form(call).get("extra")]).toEqual(["b", "1"]);
        }
    });

    it("on a GET, throws as bodyParams does, and sends nothing", async () => {
        await expect(client.request("GET", "/v1/x", {}, { bodyParams: { a: 1 } })).rejects.toThrow("A GET request has no body");
        await expect(client.request("GET", "/v1/x", {}, { additionalBodyParameters: { a: 1 } })).rejects.toThrow(
            "A GET request has no body",
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("with both names in one call, throws a TypeError naming both, and sends nothing", async () => {
        const both = { bodyParams: { a: 1 }, additionalBodyParameters: { b: 2 } };
        const message = "Pass bodyParams or additionalBodyParameters, not both";
        await expect(client.request("POST", "/v1/x", { body: {} }, both)).rejects.toThrow(TypeError);
        await expect(client.request("POST", "/v1/x", { body: {} }, both)).rejects.toThrow(message);
        await expect(client.agents.config.update("a", {}, both)).rejects.toThrow(message);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("textToSpeech.convert(): spread over the MessagePack body", () => {
    it("adds a field and replaces one of the same name, the caller's winning", async () => {
        fetchMock.mockImplementation(async () => audio());
        await client.textToSpeech.convert({ text: "hi", format: "mp3" }, "s3-pro", {
            additionalBodyParameters: { format: "wav", new_field: { on: true } },
        });
        expect(msgpack()).toEqual({ text: "hi", format: "wav", new_field: { on: true } });
    });

    it("leaves the body byte for byte as before without the option", async () => {
        fetchMock.mockImplementation(async () => audio());
        await client.textToSpeech.convert({ text: "hi", format: "mp3" });
        await client.textToSpeech.convert({ text: "hi", format: "mp3" }, "s3-pro", { additionalBodyParameters: {} });
        expect(sent(1).body).toEqual(sent(0).body);
        expect(msgpack()).toEqual({ text: "hi", format: "mp3" });
    });
});

describe("multipart calls: each field replaces a form field of its name", () => {
    const audioFile = () => new File([Uint8Array.of(1, 2)], "a.wav", { type: "audio/wav" });

    it("speechToText.convert() adds a text field, a file, and replaces language", async () => {
        fetchMock.mockImplementation(async () => json({ text: "", duration: 0, segments: [] }));
        await client.speechToText.convert(
            { audio: audioFile(), model: "transcribe-2-pro", language: "en" },
            { additionalBodyParameters: { language: "de", new_flag: true, notes: new File(["n"], "notes.txt") } },
        );
        const fields = form();
        expect(fields.getAll("language")).toEqual(["de"]);
        expect(fields.get("new_flag")).toBe("true");
        expect(fields.get("notes")).toMatchObject({ name: "notes.txt", type: "text/plain" });
        expect(fields.get("audio")).toBeInstanceOf(Blob);
    });

    it("speechToText.convert() refuses an object field and sends nothing", async () => {
        await expect(
            client.speechToText.convert({ audio: audioFile(), model: "transcribe-2-pro" }, { additionalBodyParameters: { nested: { a: 1 } } }),
        ).rejects.toThrow(FishAudioError);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("voices.ivc.create() adds a field and replaces every tags entry", async () => {
        fetchMock.mockImplementation(async () => json(VOICE));
        await client.voices.ivc.create(
            { title: "t", voices: [audioFile()], tags: ["a", "b"] },
            { additionalBodyParameters: { tags: "c", new_field: 1 } },
        );
        expect(form().getAll("tags")).toEqual(["c"]);
        expect(form().get("new_field")).toBe("1");
        expect(form().get("title")).toBe("t");
    });

    it("voices.update() adds a field", async () => {
        fetchMock.mockImplementation(async () => json({}));
        await client.voices.update("v1", { title: "t" }, { additionalBodyParameters: { new_field: "x" } });
        expect([form().get("title"), form().get("new_field")]).toEqual(["t", "x"]);
    });
});

describe("calls without a body: accepted and ignored, as ElevenLabs does", () => {
    it.each([
        ["user.get_api_credit()", () => client.user.get_api_credit({ additionalBodyParameters: { a: 1 } }), {}],
        ["user.get_package()", () => client.user.get_package({ additionalBodyParameters: { a: 1 } }), {}],
        ["voices.get()", () => client.voices.get("v1", { additionalBodyParameters: { a: 1 } }), VOICE],
        ["voices.search()", () => client.voices.search({}, { additionalBodyParameters: { a: 1 } }), { total: 0, items: [] }],
        ["voices.delete()", () => client.voices.delete("v1", { additionalBodyParameters: { a: 1 } }), {}],
    ] as const)("%s sends no body", async (_name, call, reply) => {
        fetchMock.mockImplementation(async () => json(reply));
        await call();
        expect(sent().body).toBeUndefined();
    });
});

describe("types", () => {
    it("every call takes the request options of @elevenlabs/elevenlabs-js (tsc on tests/types)", () => {
        const project = fileURLToPath(new URL("./types/tsconfig.json", import.meta.url));
        const tsc = fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url));
        expect(() => execFileSync(process.execPath, [tsc, "-p", project], { stdio: "pipe" })).not.toThrow();
    }, 60_000);
});

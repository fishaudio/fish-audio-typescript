// `additionalBodyParameters`, the per-call option of @elevenlabs/elevenlabs-js (checked
// against 2.82.0), so that a user who moves from it keeps their request options.
//
// What ElevenLabs does with it: on a JSON body it spreads the fields over the body,
// the caller's winning (core/requestBody.js, mergeAdditionalBodyParameters); a call
// without a body accepts the option and ignores it. Here:
// - client.agents and client.request(): another name for bodyParams, so the same
//   request, except as ElevenLabs does: a GET or HEAD ignores it, and a JSON array
//   body is sent unchanged.
// - Every call: both names in one call throw a TypeError before anything is sent.
// - textToSpeech.convert() (a MessagePack map): spread over the body, as on JSON.
// - speechToText.convert(), voices.ivc.create(), voices.update() (multipart): each field
//   replaces a form field of its name, as bodyParams does for client.request()'s form.
//   ElevenLabs leaves multipart bodies unchanged; this SDK sends the fields instead.
// - user.*, voices.search(), voices.get(), voices.delete(): accepted and ignored.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { decode } from "@msgpack/msgpack";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient } from "../src/index.js";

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

    it("is ignored by a call that sends no body, as in ElevenLabs; bodyParams is still sent", async () => {
        fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
        await client.request("POST", "/v1/x", {}, { additionalBodyParameters: { c: 4 } });
        await client.agents.delete("a", { additionalBodyParameters: { a: 1 } });
        await client.agents.sessions.end("s", { additionalBodyParameters: { a: 1 } });
        await client.agents.delete("a", { bodyParams: { a: 1 } });
        expect([sent(0).body, sent(1).body, sent(2).body]).toEqual([undefined, undefined, undefined]);
        expect(sent(3).body).toBe('{"a":1}');
    });

    it("null counts as not given, as in ElevenLabs", async () => {
        fetchMock.mockImplementation(async () => json({}));
        const none = null as unknown as Record<string, unknown>;
        await client.request("POST", "/v1/x", { body: { a: 1 } }, { additionalBodyParameters: none });
        await client.request("POST", "/v1/x", { body: { a: 1 } }, { bodyParams: { b: 2 }, additionalBodyParameters: none });
        await client.speechToText.convert(
            { audio: new File([Uint8Array.of(1)], "a.wav"), model: "transcribe-2-pro", language: "en" },
            { additionalBodyParameters: none },
        );
        expect(sent(0).body).toBe('{"a":1}');
        expect(sent(1).body).toBe('{"a":1,"b":2}');
        expect(form(2).get("language")).toBe("en");
    });

    it("leaves a JSON body that is not an object unchanged, as in ElevenLabs", async () => {
        fetchMock.mockImplementation(async () => json({}));
        await client.request("POST", "/v1/x", { body: "raw" }, { additionalBodyParameters: { a: 1 } });
        await client.request("POST", "/v1/x", { body: 42 }, { additionalBodyParameters: { a: 1 } });
        expect([sent(0).body, sent(1).body]).toEqual(['"raw"', "42"]);
    });

    it("on an upload of client.agents, refuses a function or an object with a TypeError and sends nothing", async () => {
        const source = new File(["hi"], "a.md");
        for (const value of [() => "x", { n: 1 }]) {
            await expect(
                client.agents.knowledge.sources.create({ source } as never, { additionalBodyParameters: { odd: value } }),
            ).rejects.toThrow(TypeError);
        }
        expect(fetchMock).not.toHaveBeenCalled();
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

    it.each(["GET", "HEAD"])("on a %s, is ignored, as ElevenLabs ignores it on a GET: no body is sent", async (method) => {
        fetchMock.mockImplementation(async () => json({}));
        await client.request(method, "/v1/x", {}, { additionalBodyParameters: { a: 1 } }).withRawResponse();
        expect(sent().body).toBeUndefined();
    });

    it("on a GET, bodyParams still throws, and sends nothing", async () => {
        await expect(client.request("GET", "/v1/x", {}, { bodyParams: { a: 1 } })).rejects.toThrow("A GET request has no body");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("leaves a JSON array body an array, and drops the fields, as ElevenLabs does", async () => {
        fetchMock.mockImplementation(async () => json({}));
        await client.request("POST", "/v1/x", { body: ["one"] }, { additionalBodyParameters: { a: 1 } });
        expect(sent().body).toBe('["one"]');
    });

    it("leaves bodyParams as it was: on an array body, and as null", async () => {
        fetchMock.mockImplementation(async () => json({}));
        await client.request("POST", "/v1/x", { body: ["one"] }, { bodyParams: { a: 1 } });
        await client.request("POST", "/v1/x", {}, { bodyParams: null as unknown as Record<string, unknown> });
        expect(sent(0).body).toBe('{"0":"one","a":1}');
        expect(sent(1).body).toBe("{}");
    });

    it("without either option, sends a form unchanged, also two names FormData makes one", async () => {
        fetchMock.mockImplementation(async () => json({}));
        await client.request("POST", "/v1/x", { form: { "\uD800": "first", "\uFFFD": "second" } });
        expect(form().getAll("\uFFFD")).toEqual(["first", "second"]);
    });
});

describe("both names in one call: a TypeError naming both, and nothing sent", () => {
    const both = { bodyParams: { a: 1 }, additionalBodyParameters: { b: 2 } };
    const file = () => new File([Uint8Array.of(1, 2)], "a.wav", { type: "audio/wav" });
    it.each([
        ["client.request()", () => client.request("POST", "/v1/x", { body: {} }, both)],
        ["client.request() GET", () => client.request("GET", "/v1/x", {}, both)],
        ["client.agents.config.update()", () => client.agents.config.update("a", {}, both)],
        ["textToSpeech.convert()", () => client.textToSpeech.convert({ text: "hi" }, "s3-pro", both)],
        ["speechToText.convert()", () => client.speechToText.convert({ audio: file(), model: "transcribe-2-pro" }, both)],
        ["voices.ivc.create()", () => client.voices.ivc.create({ title: "t", voices: [file()] }, both)],
        ["voices.update()", () => client.voices.update("v1", { title: "t" }, both)],
        ["voices.get()", () => client.voices.get("v1", both)],
        ["voices.search()", () => client.voices.search({}, both)],
        ["voices.delete()", () => client.voices.delete("v1", both)],
        ["user.get_api_credit()", () => client.user.get_api_credit(both)],
        ["user.get_package()", () => client.user.get_package(both)],
    ] as const)("%s", async (_name, call) => {
        fetchMock.mockImplementation(async () => json({}));
        const error = await (call() as Promise<unknown>).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(TypeError);
        expect((error as TypeError).message).toBe(
            "Pass bodyParams or additionalBodyParameters, not both.",
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("both names with a header promise that rejects", () => {
    it.each([
        ["textToSpeech.convert()", (o: object) => client.textToSpeech.convert({ text: "hi" }, "s3-pro", o)],
        ["voices.update()", (o: object) => client.voices.update("v1", { title: "t" }, o)],
        ["voices.delete()", (o: object) => client.voices.delete("v1", o)],
    ] as const)("%s leaves no unhandled rejection", async (_name, call) => {
        const unhandled: unknown[] = [];
        const listen = (reason: unknown) => unhandled.push(reason);
        process.on("unhandledRejection", listen);
        try {
            const token = Promise.reject(new Error("token service down"));
            const options = { headers: { "X-Token": token }, bodyParams: { a: 1 }, additionalBodyParameters: { b: 2 } };
            await expect((call as (o: object) => Promise<unknown>)(options)).rejects.toBeInstanceOf(TypeError);
            await new Promise((resolve) => setTimeout(resolve, 20));
        } finally {
            process.off("unhandledRejection", listen);
        }
        expect(unhandled).toEqual([]);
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

    it("without the option, sends the bytes origin/main sent", async () => {
        // Captured from origin/main (919cabb) for this request.
        const before = "83a474657874a26869a6666f726d6174a36d7033aa7265666572656e6365739182a474657874a172a5617564696fc4020708";
        fetchMock.mockImplementation(async () => audio());
        const references = [{ text: "r", audio: new Blob([Uint8Array.of(7, 8)]) }];
        await client.textToSpeech.convert({ text: "hi", format: "mp3", references });
        expect(Buffer.from(sent().body as Uint8Array).toString("hex")).toBe(before);
    });

    it("encodes references given in the option as request.references: audio as binary; replaced ones are not read", async () => {
        fetchMock.mockImplementation(async () => audio());
        const unread = new Blob([Uint8Array.of(1)]);
        unread.arrayBuffer = () => Promise.reject(new Error("read a replaced reference"));
        await client.textToSpeech.convert({ text: "hi", references: [{ text: "old", audio: unread }] }, "s3-pro", {
            additionalBodyParameters: { references: [{ text: "x", audio: new File(["abc"], "a.wav") }] },
        });
        expect(msgpack()).toEqual({ text: "hi", references: [{ text: "x", audio: new TextEncoder().encode("abc") }] });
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

    it.each([
        ["speechToText.convert()", "an object", { n: 1 }, (extra: Record<string, unknown>) =>
            client.speechToText.convert({ audio: audioFile(), model: "transcribe-2-pro" }, { additionalBodyParameters: extra })],
        ["voices.ivc.create()", "an array", [1, 2], (extra: Record<string, unknown>) =>
            client.voices.ivc.create({ title: "t", voices: [audioFile()] }, { additionalBodyParameters: extra })],
        ["voices.update()", "an object", { n: 1 }, (extra: Record<string, unknown>) =>
            client.voices.update("v1", { title: "t" }, { additionalBodyParameters: extra })],
        ["voices.update()", "a function", () => "x", (extra: Record<string, unknown>) =>
            client.voices.update("v1", { title: "t" }, { additionalBodyParameters: extra })],
        ["speechToText.convert()", "a bigint", 10n, (extra: Record<string, unknown>) =>
            client.speechToText.convert({ audio: audioFile(), model: "transcribe-2-pro" }, { additionalBodyParameters: extra })],
        ["voices.ivc.create()", "a symbol", Symbol("s"), (extra: Record<string, unknown>) =>
            client.voices.ivc.create({ title: "t", voices: [audioFile()] }, { additionalBodyParameters: extra })],
    ] as const)("%s refuses %s field with a TypeError that names it, and sends nothing", async (_call, _kind, value, call) => {
        const error = await (call({ obj: value }) as Promise<unknown>).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(TypeError);
        expect((error as TypeError).message).toBe(
            "additionalBodyParameters.obj cannot be sent in an upload: a field must be a File or Blob, a string, a number or a boolean.",
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("speechToText.convert() leaves a field given as null as the call set it", async () => {
        fetchMock.mockImplementation(async () => json({ text: "", duration: 0, segments: [] }));
        await client.speechToText.convert(
            { audio: audioFile(), model: "transcribe-2-pro", language: "en" },
            { additionalBodyParameters: { language: null } },
        );
        expect(form().getAll("language")).toEqual(["en"]);
    });

    it("refuses a bad field before it reads the caller's audio stream", async () => {
        let read = false;
        const audio = new ReadableStream<Uint8Array>({
            pull(controller) {
                read = true;
                controller.enqueue(Uint8Array.of(1));
                controller.close();
            },
        }, { highWaterMark: 0 });
        await expect(
            client.speechToText.convert({ audio, model: "transcribe-2-pro" } as never, { additionalBodyParameters: { bad: { n: 1 } } }),
        ).rejects.toThrow(TypeError);
        expect(read).toBe(false);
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
    it.each(["tsconfig.json", "tsconfig.exact.json"])(
        "every call and named options interface takes the request options of @elevenlabs/elevenlabs-js (tsc -p tests/types/%s)",
        (config) => {
            const project = fileURLToPath(new URL(`./types/${config}`, import.meta.url));
            const tsc = fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url));
            expect(() => execFileSync(process.execPath, [tsc, "-p", project], { stdio: "pipe" })).not.toThrow();
        },
        60_000,
    );
});

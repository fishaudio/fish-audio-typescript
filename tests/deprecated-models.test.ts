/// <reference types="node" />
/**
 * `s1` and `transcribe-1` retire on 2026-12-31. A request that names one emits
 * a Node.js DeprecationWarning, once per process and model, with the Python
 * SDK's wording. The default models are unchanged.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let server: Server;
let baseUrl: string;
/** The `model` header of each request the server received, `null` when there was none. */
const sentModels: Array<string | null> = [];

beforeAll(async () => {
    server = createServer((request, response) => {
        sentModels.push((request.headers.model as string | undefined) ?? null);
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

// A fresh copy of the SDK for each test, so "once per process" starts over.
beforeEach(() => {
    vi.resetModules();
});

async function warningsDuring(body: (sdk: typeof import("../src/index.js")) => Promise<void>): Promise<Error[]> {
    const sdk = await import("../src/index.js");
    const warnings: Error[] = [];
    const onWarning = (warning: Error) => warnings.push(warning);
    process.on("warning", onWarning);
    try {
        await body(sdk);
        // process.emitWarning delivers on the next tick.
        await new Promise((resolve) => setImmediate(resolve));
    } finally {
        process.off("warning", onWarning);
    }
    return warnings.filter((warning) => (warning as { code?: string }).code === "FISH_AUDIO_DEPRECATED_MODEL");
}

describe("deprecated models", () => {
    it("warns once for s1 on convert, with the retirement date and the replacement", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s1");
            await client.textToSpeech.convert({ text: "hi" }, "s1");
        });

        expect(warnings).toHaveLength(1);
        expect(warnings[0]!.name).toBe("DeprecationWarning");
        expect(warnings[0]!.message).toBe(
            "Model 's1' is deprecated and will be retired on December 31, 2026. After that date, " +
                "requests that specify 's1' are served by 's3-pro' and billed as 's3-pro'. Use 's3-pro' instead.",
        );
    });

    it("warns for s1 on convertRealtime", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient, RealtimeEvents }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl: "http://127.0.0.1:9" });
            const connection = await client.textToSpeech.convertRealtime({ text: "" }, [], "s1");
            connection.on(RealtimeEvents.ERROR, () => {});
            connection.close();
        });

        expect(warnings.map((warning) => warning.message)).toEqual([expect.stringContaining("Model 's1'")]);
    });

    it("warns once for transcribe-1 on speech to text", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.speechToText.convert({ audio: new File([], "a.wav"), model: "transcribe-1" });
            await client.speechToText.convert({ audio: new File([], "a.wav"), model: "transcribe-1" });
        });

        expect(warnings.map((warning) => warning.message)).toEqual([
            "Model 'transcribe-1' is deprecated and will be retired on December 31, 2026. After that date, " +
                "requests that specify 'transcribe-1' are served by 'transcribe-2-pro' and billed as " +
                "'transcribe-2-pro'. Use 'transcribe-2-pro' instead.",
        ]);
    });

    it("warns for transcribe-1 given as a client-level or per-call model header", async () => {
        const fromClient = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { Model: "transcribe-1" } });
            await client.speechToText.convert({ audio: new File([], "a.wav") });
        });
        vi.resetModules();
        const perCall = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.speechToText.convert({ audio: new File([], "a.wav") }, { headers: { model: "transcribe-1" } });
        });

        expect(fromClient.map((warning) => warning.message)).toEqual([expect.stringContaining("'transcribe-1'")]);
        expect(perCall.map((warning) => warning.message)).toEqual([expect.stringContaining("'transcribe-1'")]);
    });

    it("warns about the model sent, not the argument a per-call header replaced", async () => {
        const replaced = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s1", { headers: { Model: "s3-pro" } });
        });
        vi.resetModules();
        const replacing = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { model: "s1" } });
        });

        expect(replaced).toEqual([]);
        expect(replacing.map((warning) => warning.message)).toEqual([expect.stringContaining("Model 's1'")]);
    });

    it("checks each endpoint against its own models", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "transcribe-1");
            await client.speechToText.convert({ audio: new File([], "a.wav"), model: "s1" });
            await client.speechToText.convert({ audio: new File([], "a.wav"), model: "transcribe-1" });
        });

        expect(warnings.map((warning) => warning.message)).toEqual([expect.stringContaining("'transcribe-1'")]);
    });

    it("does not warn for the defaults or for current models", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" });
            await client.textToSpeech.convert({ text: "hi" }, "s2.1-pro");
            await client.speechToText.convert({ audio: new File([], "a.wav"), model: "transcribe-2-pro" });
            // Not an own key of the table.
            await client.textToSpeech.convert({ text: "hi" }, "toString");
        });

        expect(warnings).toEqual([]);
    });

    it.each([
        ["a promise", () => Promise.resolve("s1")],
        ["a function", () => () => "s1"],
        ["a string with spaces and tabs around it, which HTTP does not count", () => " \ts1 "],
    ])("warns for s1 given in a model header as %s: the value sent is checked", async (_name, make) => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { model: make() as string } });
        });

        expect(warnings.map((warning) => warning.message)).toEqual([expect.stringContaining("Model 's1'")]);
    });

    it("does not use up the s1 notice on a convertRealtime call that fails before its handshake", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const failing = new FishAudioClient({
                apiKey: () => {
                    throw new Error("no key");
                },
                baseUrl: "http://127.0.0.1:9",
            });
            await expect(failing.textToSpeech.convertRealtime({ text: "" }, [], "s1")).rejects.toThrow("no key");
        });

        expect(warnings).toEqual([]);
    });

    it("reads a per-call model header getter, and the function it gives, once per request, as before the check", async () => {
        let getterReads = 0;
        let functionCalls = 0;
        const headers = {
            get model() {
                getterReads++;
                return () => {
                    functionCalls++;
                    return "s1";
                };
            },
        } as unknown as Record<string, string>;
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers });
            await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers });
        });

        expect({ getterReads, functionCalls }).toEqual({ getterReads: 2, functionCalls: 2 });
        expect(warnings.map((warning) => warning.message)).toEqual([expect.stringContaining("Model 's1'")]);
    });

    it("does not warn for a model with a no-break space around it: that is a different model name to the server", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { model: "s1\u00a0" } });
        });

        expect(warnings).toEqual([]);
    });

    it("warns once for a transcription sent without a model, with the default and what changes", async () => {
        sentModels.length = 0;
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.speechToText.convert({ audio: new File([], "a.wav") });
            await client.speechToText.convert({ audio: new File([], "a.wav") });
        });

        expect(warnings).toHaveLength(1);
        expect(warnings[0]!.name).toBe("DeprecationWarning");
        expect(warnings[0]!.message).toBe(
            "No speech-to-text model was specified, so this request runs on the API's default model. " +
                "The default is 'transcribe-1' until it is retired on December 31, 2026. After that date, " +
                "requests without a model are served by 'transcribe-2-pro' and billed as 'transcribe-2-pro', " +
                "and transcripts can include speaker markers and audio-event tags. Specify a model to choose it " +
                "yourself, for example 'transcribe-2-pro'.",
        );
        // The request itself is unchanged: still no model.
        expect(sentModels).toEqual([null, null]);
    });

    it("gives the no-model notice apart from the transcribe-1 notice", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.speechToText.convert({ audio: new File([], "a.wav"), model: "transcribe-1" });
            await client.speechToText.convert({ audio: new File([], "a.wav") });
            await client.speechToText.convert({ audio: new File([], "a.wav") });
        });

        expect(warnings.map((warning) => warning.message)).toEqual([
            expect.stringContaining("Model 'transcribe-1' is deprecated"),
            expect.stringContaining("No speech-to-text model was specified"),
        ]);
    });

    it.each([
        ["the model argument", { model: "transcribe-2-pro" }, {}, undefined],
        ["a client-level model header", {}, { model: "transcribe-2-pro" }, undefined],
        ["a per-call model header", {}, {}, { model: "transcribe-2-pro" }],
        ["a per-call model header given as a function", {}, {}, { model: () => "transcribe-2-pro" }],
    ])("gives no no-model notice for a model given as %s", async (_name, request, clientHeaders, callHeaders) => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: clientHeaders });
            await client.speechToText.convert(
                { audio: new File([], "a.wav"), ...request },
                callHeaders ? { headers: callHeaders as Record<string, string> } : undefined,
            );
        });

        expect(warnings).toEqual([]);
    });

    it.each([
        ["undefined", () => undefined],
        ["null", () => null],
        ["a promise of undefined", () => Promise.resolve(undefined)],
    ])("counts a model header that gives %s when the request is sent as no model: the fetcher leaves it out", async (_name, make) => {
        sentModels.length = 0;
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.speechToText.convert({ audio: new File([], "a.wav") }, { headers: { model: make as unknown as string } });
        });

        expect(sentModels).toEqual([null]);
        expect(warnings.map((warning) => warning.message)).toEqual([expect.stringContaining("No speech-to-text model was specified")]);
    });

    it("gives no no-model notice for text to speech, which always sends a model", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { model: () => undefined } as unknown as Record<string, string> });
        });

        expect(warnings).toEqual([]);
    });

    it("sends the request where the runtime has no process.emitWarning (a browser, a worker)", async () => {
        const emitWarning = process.emitWarning;
        // @ts-expect-error a runtime without it
        process.emitWarning = undefined;
        try {
            const { FishAudioClient } = await import("../src/index.js");
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await expect(client.textToSpeech.convert({ text: "hi" }, "s1")).resolves.toBeDefined();
            await expect(
                client.speechToText.convert({ audio: new File(["a"], "a.wav"), model: "transcribe-1" }),
            ).resolves.toBeDefined();
            await expect(client.speechToText.convert({ audio: new File(["a"], "a.wav") })).resolves.toBeDefined();
        } finally {
            process.emitWarning = emitWarning;
        }
    });
});

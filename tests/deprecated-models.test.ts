/// <reference types="node" />
/**
 * `s1` and `transcribe-1` have been retired. A request that names one emits
 * a Node.js DeprecationWarning, once per model in each loaded copy of the
 * SDK, with the Python SDK's wording. The default models are unchanged.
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
    it("warns once for s1 on convert, with the replacement", async () => {
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.textToSpeech.convert({ text: "hi" }, "s1");
            await client.textToSpeech.convert({ text: "hi" }, "s1");
        });

        expect(warnings).toHaveLength(1);
        expect(warnings[0]!.name).toBe("DeprecationWarning");
        expect(warnings[0]!.message).toBe(
            "Model 's1' has been retired. Requests that specify it may be served and billed as another model. " +
                "Use 's3-pro' instead.",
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
            "Model 'transcribe-1' has been retired. Requests that specify it may be served and billed as another model. " +
                "Use 'transcribe-2-pro' instead.",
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

    it.each([
        ["left out", undefined],
        ["a header that gives undefined", () => undefined],
        ["a header that gives null", () => null],
        ["a header that gives a promise of undefined", () => Promise.resolve(undefined)],
    ])("gives no notice for a transcription sent without a model: %s", async (_name, model) => {
        sentModels.length = 0;
        const warnings = await warningsDuring(async ({ FishAudioClient }) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.speechToText.convert(
                { audio: new File([], "a.wav") },
                model ? { headers: { model: model as unknown as string } } : undefined,
            );
        });

        expect(sentModels).toEqual([null]);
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

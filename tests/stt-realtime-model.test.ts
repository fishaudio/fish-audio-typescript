import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startRealtimeServer, type FakeServer } from "./realtimeServer.js";

const servers: FakeServer[] = [];

afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
});

// A fresh copy of the SDK for each test, so "once per loaded copy" starts over.
beforeEach(() => {
    vi.resetModules();
});

/**
 * A server that names the serving model as the API does: transcribe-stream-2
 * when the model header names it exactly, transcribe-stream-1 for any other
 * value or none.
 */
async function serveAsTheApi(): Promise<FakeServer> {
    const server = await startRealtimeServer(async (connection) => {
        await connection.next();
        const model = connection.headers.model === "transcribe-stream-2" ? "transcribe-stream-2" : "transcribe-stream-1";
        connection.send({ type: "session_started", session_id: "s_1", request_id: "req_1", config: { model }, limits: {} });
        await connection.until("audio_done");
        connection.done();
    });
    servers.push(server);
    return server;
}

/** Runs one session per model and returns the model each was served by, and the warnings emitted. */
async function sessions(models: (string | undefined)[]): Promise<{ served: unknown[]; warnings: Error[] }> {
    const { FishAudioClient } = await import("../src/index.js");
    const server = await serveAsTheApi();
    const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
    const warnings: Error[] = [];
    const onWarning = (warning: Error) => warnings.push(warning);
    process.on("warning", onWarning);
    const served: unknown[] = [];
    try {
        for (const model of models) {
            const stream = client.speechToText.convertRealtime(model === undefined ? {} : { model }, [new Uint8Array(2)]);
            for await (const event of stream) {
                if (event.type === "session_started") {
                    served.push(event.config.model);
                }
            }
        }
        // process.emitWarning delivers on the next tick.
        await new Promise((resolve) => setImmediate(resolve));
    } finally {
        process.off("warning", onWarning);
    }
    return {
        served,
        warnings: warnings.filter((warning) => (warning as { code?: string }).code === "FISH_AUDIO_OTHER_MODEL_SERVED"),
    };
}

describe("realtime STT model", () => {
    it("defaults to transcribe-stream-2", async () => {
        const { served, warnings } = await sessions([undefined]);
        expect(served).toEqual(["transcribe-stream-2"]);
        expect(servers[0]!.connections[0]!.headerValues("model")).toEqual(["transcribe-stream-2"]);
        expect(warnings).toEqual([]);
    });

    it("does not warn when the session is served by the model asked for", async () => {
        // The last one is the legacy name of transcribe-stream-1.
        const { served, warnings } = await sessions([
            "transcribe-stream-1",
            "transcribe-stream-2",
            "transcribe-1-pro-realtime",
        ]);
        expect(served).toEqual(["transcribe-stream-1", "transcribe-stream-2", "transcribe-stream-1"]);
        expect(warnings).toEqual([]);
    });

    it("warns when a misspelled model is served by transcribe-stream-1, once per pair of names", async () => {
        const { served, warnings } = await sessions(["transcribe-steam-2", "transcribe-steam-2", "transcribe-stream-3"]);
        expect(served).toEqual(["transcribe-stream-1", "transcribe-stream-1", "transcribe-stream-1"]);
        expect(servers[0]!.connections.map((connection) => connection.headerValues("model"))).toEqual([
            ["transcribe-steam-2"],
            ["transcribe-steam-2"],
            ["transcribe-stream-3"],
        ]);
        expect(warnings.map((warning) => warning.message)).toEqual([
            expect.stringMatching(/asked for model 'transcribe-steam-2' and is served by 'transcribe-stream-1'/),
            expect.stringMatching(/asked for model 'transcribe-stream-3' and is served by 'transcribe-stream-1'/),
        ]);
        expect(warnings.every((warning) => warning.name === "Warning")).toBe(true);
    });

    it("does not warn for spaces and tabs around the name, which the header is sent without", async () => {
        const { served, warnings } = await sessions([" transcribe-stream-2\t"]);
        expect(served).toEqual(["transcribe-stream-2"]);
        expect(warnings).toEqual([]);
    });

    it("checks against the model the handshake asked for when the request object changes afterwards", async () => {
        const { FishAudioClient } = await import("../src/index.js");
        const server = await serveAsTheApi();
        const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
        const warnings: Error[] = [];
        const onWarning = (warning: Error) => warnings.push(warning);
        process.on("warning", onWarning);
        try {
            const request = { model: "transcribe-stream-1" };
            const stream = client.speechToText.convertRealtime(request, [new Uint8Array(2)]);
            request.model = "transcribe-stream-2"; // before the handshake is sent
            const served: unknown[] = [];
            for await (const event of stream) {
                if (event.type === "session_started") served.push(event.config.model);
            }
            await new Promise((resolve) => setImmediate(resolve));
            expect(server.connections[0]!.headerValues("model")).toEqual(["transcribe-stream-1"]);
            expect(served).toEqual(["transcribe-stream-1"]);
        } finally {
            process.off("warning", onWarning);
        }
        expect(warnings.filter((warning) => (warning as { code?: string }).code === "FISH_AUDIO_OTHER_MODEL_SERVED")).toEqual([]);
    });

    it("runs the session where the runtime has no process.emitWarning", async () => {
        const emitWarning = process.emitWarning;
        // @ts-expect-error a runtime without it
        process.emitWarning = undefined;
        try {
            const { served } = await sessions(["transcribe-steam-2"]);
            expect(served).toEqual(["transcribe-stream-1"]);
        } finally {
            process.emitWarning = emitWarning;
        }
    });
});

/// <reference types="node" />
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
    DuplexError,
    FishAudioClient,
    FishAudioConnectionError,
    FishAudioError,
    RealtimeEvents,
    RealtimeSTTError,
    RealtimeTTSError,
} from "../src/index.js";
import { startRealtimeServer, type FakeConnection, type FakeServer } from "./realtimeServer.js";

const SECRET = "sk-FAKE-SECRET-123";
const TOKEN = "ek-FAKE-TOKEN-123";

type HeaderMap = Record<string, string | null | undefined>;

const httpServers: Server[] = [];
const wsServers: FakeServer[] = [];

afterEach(async () => {
    await Promise.all([
        ...wsServers.splice(0).map((server) => server.close()),
        ...httpServers.splice(0).map(
            (server) =>
                new Promise<void>((resolve) => {
                    server.closeAllConnections();
                    server.close(() => resolve());
                }),
        ),
    ]);
});

async function startHttpServer(): Promise<{ url: string; headers: IncomingHttpHeaders[] }> {
    const headers: IncomingHttpHeaders[] = [];
    const server = createServer((req, res) => {
        headers.push(req.headers);
        req.resume();
        req.on("end", () => {
            res.setHeader("Content-Type", "application/json");
            if (req.url?.startsWith("/v1/tts")) {
                res.setHeader("Content-Type", "audio/mpeg");
                res.end(Buffer.from([1, 2, 3]));
                return;
            }
            if (req.url?.startsWith("/v1/agent/agents")) {
                res.end(JSON.stringify({ items: [], has_more: false, next_cursor: null }));
                return;
            }
            res.end(JSON.stringify({ _id: "voice-1" }));
        });
    });
    httpServers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}`, headers };
}

async function startWsServer(): Promise<FakeServer> {
    const server = await startRealtimeServer(async (connection) => {
        if (connection.url.endsWith("/v1/asr/realtime")) {
            await connection.start();
            await connection.until("audio_done");
            connection.done();
        } else if (connection.url.endsWith("/v1/duplex/converse")) {
            await connection.next(); // session.start
            connection.send({
                type: "session.started",
                session_id: "s_test",
                audio: { encoding: "pcm_s16le", sample_rate: 16000 },
                limits: { max_text_bytes: 4096, max_message_bytes: 131072 },
            });
            connection.socket.close(1000);
        }
    });
    wsServers.push(server);
    return server;
}

/** The error, its message, stack, JSON, and the same of each cause. */
function everything(error: unknown): string {
    const parts: string[] = [];
    for (let e = error, depth = 0; e != null && depth < 10; e = (e as { cause?: unknown }).cause, depth++) {
        let json = "";
        try {
            json = JSON.stringify(e) ?? "";
        } catch {
            // Circular objects cannot be serialized.
        }
        parts.push(String(e), (e as Error).stack ?? "", json);
    }
    return parts.join("\n");
}

async function catchError(work: Promise<unknown>): Promise<unknown> {
    try {
        await work;
    } catch (error) {
        return error;
    }
    throw new Error("expected the call to fail");
}

function expectNoLeak(error: unknown, leakedSecret?: string): void {
    if (leakedSecret !== undefined) {
        expect(everything(error)).not.toContain(leakedSecret);
    }
}

function expectHttpInputError(error: unknown, message: string, leakedSecret?: string): void {
    expect(error).toBeInstanceOf(FishAudioError);
    expect(error).not.toBeInstanceOf(FishAudioConnectionError);
    expect((error as FishAudioError).message).toBe(message);
    expectNoLeak(error, leakedSecret);
}

const HTTP_CALLS: readonly [string, (client: FishAudioClient, headers?: HeaderMap) => Promise<unknown>][] = [
    ["voices.get", (client, headers) => client.voices.get("v1", { maxRetries: 2, ...(headers ? { headers } : {}) })],
    ["agents.list", (client, headers) => client.agents.list({}, { maxRetries: 2, ...(headers ? { headers } : {}) })],
    [
        "client.request",
        (client, headers) => client.request("GET", "/v1/example", {}, { maxRetries: 2, ...(headers ? { headers } : {}) }),
    ],
    [
        "textToSpeech.convert",
        (client, headers) => client.textToSpeech.convert({ text: "hi" }, "s3-pro", { maxRetries: 2, ...(headers ? { headers } : {}) }),
    ],
    [
        "voices.ivc.create",
        (client, headers) =>
            client.voices.ivc.create(
                { title: "T", voices: [new File([Uint8Array.of(1)], "a.wav")] },
                { maxRetries: 2, ...(headers ? { headers } : {}) },
            ),
    ],
];

describe("HTTP header validation", () => {
    it.each(HTTP_CALLS)("%s refuses control characters in apiKey before sending", async (_name, call) => {
        const server = await startHttpServer();
        for (const apiKey of [`${SECRET}\x7f`, `${SECRET}\x01`, `${SECRET}\x1f`, `${SECRET}\nx`, `\r\n${SECRET}`]) {
            const client = new FishAudioClient({ apiKey, baseUrl: server.url, maxRetries: 2 });
            const error = await catchError(call(client));
            expectHttpInputError(error, "The Authorization header has a value that HTTP does not allow.", SECRET);
        }
        expect(server.headers).toHaveLength(0);
    });

    it.each(HTTP_CALLS)("%s refuses control characters in custom headers before sending", async (_name, call) => {
        const server = await startHttpServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url, maxRetries: 2 });
        for (const value of ["a\x7fb", "a\x01b", "a\x1fb", "a\nb", "a\rb"]) {
            const error = await catchError(call(client, { "X-Test": value }));
            expectHttpInputError(error, "The X-Test header has a value that HTTP does not allow.");
        }
        expect(server.headers).toHaveLength(0);
    });

    it("normalizes mixed-case header names in the error message", async () => {
        const server = await startHttpServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        const error = await catchError(client.voices.get("v1", { headers: { "X-CUSTOM": "a\x7fb" } }));
        expectHttpInputError(error, "The X-Custom header has a value that HTTP does not allow.");
        expect(server.headers).toHaveLength(0);
    });

    it("sends an apiKey with a trailing line break without it, as fetch does", async () => {
        const server = await startHttpServer();
        const client = new FishAudioClient({ apiKey: `${SECRET}\r\n`, baseUrl: server.url });
        await client.voices.get("v1");
        expect(server.headers[0]?.authorization).toBe(`Bearer ${SECRET}`);
    });

    it("still allows tabs and spaces in header values", async () => {
        const server = await startHttpServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        await client.voices.get("v1", { headers: { "X-Test": "a\tb c" } });
        expect(server.headers).toHaveLength(1);
        expect(server.headers[0]?.["x-test"]).toBe("a\tb c");
    });
});

interface WsTarget {
    name: string;
    expectError(error: unknown, message: string, leakedSecret?: string): void;
    open(client: FishAudioClient, options?: { headers?: HeaderMap; model?: string }): Promise<void>;
}

const WS_TARGETS: readonly WsTarget[] = [
    {
        name: "TTS",
        expectError(error, message, leakedSecret) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect(error).not.toBeInstanceOf(RealtimeTTSError);
            expect((error as FishAudioError).message).toBe(message);
            expectNoLeak(error, leakedSecret);
        },
        async open(client, options = {}) {
            const connection = await client.textToSpeech.convertRealtime(
                { text: "" },
                [],
                options.model ?? "s3-pro",
                options.headers ? { headers: options.headers } : undefined,
            );
            await new Promise<void>((resolve, reject) => {
                connection.on(RealtimeEvents.OPEN, () => {
                    connection.close();
                    resolve();
                });
                connection.on(RealtimeEvents.ERROR, (error) => {
                    connection.close();
                    reject(error);
                });
            });
        },
    },
    {
        name: "STT",
        expectError(error, message, leakedSecret) {
            expect(error).toBeInstanceOf(RealtimeSTTError);
            expect((error as RealtimeSTTError).message).toBe(message);
            expectNoLeak(error, leakedSecret);
        },
        async open(client, options = {}) {
            const stream = client.speechToText.convertRealtime(
                options.model !== undefined ? { model: options.model } : {},
                [],
                options.headers ? { headers: options.headers } : undefined,
            );
            for await (const _event of stream) {
                // drain
            }
        },
    },
    {
        name: "Duplex",
        expectError(error, message, leakedSecret) {
            expect(error).toBeInstanceOf(DuplexError);
            expect((error as DuplexError).message).toBe(message);
            expectNoLeak(error, leakedSecret);
        },
        async open(client, options = {}) {
            const stream = client.duplex.converse(
                { audio: { encoding: "pcm_s16le", sample_rate: 16000 } },
                [],
                options.headers ? { headers: options.headers } : undefined,
            );
            for await (const _event of stream) {
                // drain
            }
        },
    },
];

describe.each(WS_TARGETS)("$name WebSocket handshake header validation", (target) => {
    it.each([
        ["client headers", (headers: HeaderMap) => ({ apiKey: "valid-key", headers }), () => ({})],
        ["per-call headers", () => ({ apiKey: "valid-key" }), (headers: HeaderMap) => ({ headers })],
    ])("refuses a key placed in a header name (%s) without leaking it", async (_where, clientOpts, callOpts) => {
        const server = await startWsServer();
        for (const badName of [`Bearer ${SECRET}`, `Authorization: Bearer ${SECRET}`]) {
            const badHeaders = { [badName]: "x" };
            const client = new FishAudioClient({ baseUrl: server.url, ...clientOpts(badHeaders) });
            const error = await catchError(target.open(client, callOpts(badHeaders)));
            target.expectError(error, "A header name is not allowed by HTTP.", SECRET);
        }
        expect(server.connections).toHaveLength(0);
    });

    it.each([
        ["embedded LF", `${SECRET}\nx`],
        ["embedded CRLF", `${SECRET}\r\nx`],
        ["DEL 0x7f", `${SECRET}\x7f`],
        ["NUL 0x00", `${SECRET}\x00`],
        ["non-Latin-1", `${SECRET}密`],
    ])("refuses an apiKey with %s without leaking it", async (_kind, apiKey) => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey, baseUrl: server.url });
        const error = await catchError(target.open(client));
        target.expectError(error, "The Authorization header has a value that HTTP does not allow.", SECRET);
        expect(server.connections).toHaveLength(0);
    });

    it("refuses an invalid per-call Authorization header without leaking it", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        const error = await catchError(target.open(client, { headers: { authorization: `Bearer ${TOKEN}\x7f` } }));
        target.expectError(error, "The Authorization header has a value that HTTP does not allow.", TOKEN);
        expect(server.connections).toHaveLength(0);
    });

    it("allows a valid per-call Authorization header to override an invalid client apiKey", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: `${SECRET}\x7f`, baseUrl: server.url });
        await target.open(client, { headers: { Authorization: "Bearer valid-call-key" } });
        const connection: FakeConnection = await server.connection(0);
        expect(connection.headerValues("authorization")).toEqual(["Bearer valid-call-key"]);
    });

    it.each([
        ["X-Test", "a\r\nb", "The X-Test header has a value that HTTP does not allow."],
        ["X-TEST", "a\x7fb", "The X-Test header has a value that HTTP does not allow."],
        ["X-Test", "a\nb", "The X-Test header has a value that HTTP does not allow."],
        ["User-Agent", "my-app\r\nX-Injected: 1", "The User-Agent header has a value that HTTP does not allow."],
    ])("refuses an invalid %s header value", async (name, value, message) => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        const error = await catchError(target.open(client, { headers: { [name]: value } }));
        target.expectError(error, message);
        expect(server.connections).toHaveLength(0);
    });

    it("sends an apiKey with a trailing line break without it, as HTTP requests do", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: `${SECRET}\n`, baseUrl: server.url });
        await target.open(client, { headers: { "X-Test": " a " } });
        const connection: FakeConnection = await server.connection(0);
        expect(connection.headerValues("authorization")).toEqual([`Bearer ${SECRET}`]);
        expect(connection.headerValues("x-test")).toEqual(["a"]);
    });

    it("still allows a tab in a header value", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        await target.open(client, { headers: { "X-Test": "a\tb" } });
        const connection: FakeConnection = await server.connection(0);
        expect(connection.headerValues("x-test")).toEqual(["a\tb"]);
    });
});

describe("WebSocket model header validation", () => {
    it.each([
        ["TTS", WS_TARGETS[0]!, "s3-pro\nx"],
        ["STT", WS_TARGETS[1]!, "transcribe-stream-2\nx"],
    ] as const)("%s refuses a model header with a line break", async (_name, target, model) => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        const error = await catchError(target.open(client, { model }));
        target.expectError(error, "The Model header has a value that HTTP does not allow.");
        expect(server.connections).toHaveLength(0);
    });
});

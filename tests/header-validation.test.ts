/// <reference types="node" />
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { createServer as createTcpServer, type AddressInfo, type Server as TcpServer } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    DuplexError,
    FishAudioClient,
    FishAudioConnectionError,
    FishAudioError,
    RealtimeEvents,
    RealtimeSTTError,
    RealtimeTTSError,
} from "../src/index.js";
import { checkedHandshakeHeaders } from "../src/client/websocket/handshakeGuard.js";
import { SDK_USER_AGENT } from "../src/core/userAgent.js";
import { startRealtimeServer, type FakeConnection, type FakeServer } from "./realtimeServer.js";

const SECRET = "sk-FAKE-SECRET-123";
const TOKEN = "ek-FAKE-TOKEN-123";
/** A key that is also a legal header name, so only the value can be refused. */
const KEY_NAME = "0123456789abcdef0123456789abcdef";

type HeaderMap = Record<string, string | null | undefined>;

const httpServers: Server[] = [];
const wsServers: FakeServer[] = [];
const tcpServers: TcpServer[] = [];

afterEach(async () => {
    vi.unstubAllGlobals();
    await Promise.all([
        ...tcpServers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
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

async function startHttpServer(): Promise<{ url: string; headers: IncomingHttpHeaders[]; tcp: () => number }> {
    const headers: IncomingHttpHeaders[] = [];
    let tcp = 0;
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
    server.on("connection", () => tcp++);
    httpServers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}`, headers, tcp: () => tcp };
}

/** A plain TCP server that counts connections and closes each: nothing may reach it. */
async function startTcpCounter(): Promise<{ url: string; count: () => number }> {
    let count = 0;
    const server = createTcpServer((socket) => {
        count++;
        socket.destroy();
    });
    tcpServers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}`, count: () => count };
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

/** The error, its message, stack, JSON, and the same of each cause, in lower case. */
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
    return parts.join("\n").toLowerCase();
}


async function catchError(work: Promise<unknown>): Promise<unknown> {
    try {
        await work;
    } catch (error) {
        return error;
    }
    throw new Error("expected the call to fail");
}

/** No secret anywhere in the error or its causes, in any casing. */
function expectNoLeak(error: unknown, ...secrets: string[]): void {
    for (const secret of secrets) {
        expect(everything(error)).not.toContain(secret.toLowerCase());
    }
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
];

describe("HTTP header errors", () => {
    it.each(HTTP_CALLS)("%s does not name a custom header whose value HTTP does not allow", async (_name, call) => {
        const server = await startHttpServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url, maxRetries: 2 });
        const error = await catchError(call(client, { [KEY_NAME]: "bad\nvalue" }));
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error).not.toBeInstanceOf(FishAudioConnectionError);
        expect((error as FishAudioError).message).toBe("A custom header has a value that HTTP does not allow.");
        expectNoLeak(error, KEY_NAME, "bad\nvalue");
        expect(server.tcp()).toBe(0);
    });

    it("still sends an apiKey with a trailing line break without it, as 0.19.0 does", async () => {
        const server = await startHttpServer();
        const client = new FishAudioClient({ apiKey: `${SECRET}\r\n`, baseUrl: server.url });
        await client.voices.get("v1");
        expect(server.headers[0]?.authorization).toBe(`Bearer ${SECRET}`);
    });

    it("still sends a User-Agent with other whitespace around it, as 0.19.0 does", async () => {
        const server = await startHttpServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        await client.voices.get("v1", { headers: { "User-Agent": "\vapp\f" } });
        expect(server.headers[0]?.["user-agent"]).toBe(`${SDK_USER_AGENT} app`);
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
    /** The message of the stream's error for an SDK message. */
    message(text: string): string;
    errorClass: typeof FishAudioError;
    open(client: FishAudioClient, options?: { headers?: HeaderMap; model?: string }): Promise<void>;
}

const WS_TARGETS: readonly WsTarget[] = [
    {
        name: "TTS",
        message: (text) => text,
        errorClass: FishAudioError,
        async open(client, options = {}) {
            const connection = await client.textToSpeech.convertRealtime(
                { text: "" },
                [],
                (options.model ?? "s3-pro") as "s3-pro",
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
        message: (text) => `Could not open the realtime connection: ${text}`,
        errorClass: RealtimeSTTError,
        async open(client, options = {}) {
            const stream = client.speechToText.convertRealtime(
                options.model !== undefined ? { model: options.model as "transcribe-stream-2" } : {},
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
        message: (text) => `Could not open the realtime connection: ${text}`,
        errorClass: DuplexError,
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

describe.each(WS_TARGETS)("$name WebSocket handshake headers", (target) => {
    async function expectRefused(
        client: (url: string) => FishAudioClient,
        options: { headers?: HeaderMap; model?: string },
        text: string,
        ...secrets: string[]
    ): Promise<void> {
        const server = await startTcpCounter();
        const error = await catchError(target.open(client(server.url), options));
        expect(error).toBeInstanceOf(target.errorClass);
        if (target.name === "TTS") expect(error).not.toBeInstanceOf(RealtimeTTSError);
        expect((error as Error).message).toBe(target.message(text));
        expectNoLeak(error, ...secrets);
        expect(server.count()).toBe(0);
    }

    it.each([
        ["client headers", (headers: HeaderMap) => ({ apiKey: "valid-key", headers }), () => ({})],
        ["per-call headers", () => ({ apiKey: "valid-key" }), (headers: HeaderMap) => ({ headers })],
    ])("refuses a key in a header name (%s) without naming it", async (_where, clientOpts, callOpts) => {
        for (const badName of [`Bearer ${SECRET}`, `Authorization: Bearer ${SECRET}`]) {
            const badHeaders = { [badName]: "x" };
            await expectRefused(
                (baseUrl) => new FishAudioClient({ baseUrl, ...clientOpts(badHeaders) }),
                callOpts(badHeaders),
                "A header name is not allowed by HTTP.",
                SECRET,
            );
        }
    });

    it.each([
        ["client headers", (headers: HeaderMap) => ({ apiKey: "valid-key", headers }), () => ({})],
        ["per-call headers", () => ({ apiKey: "valid-key" }), (headers: HeaderMap) => ({ headers })],
    ])("refuses a bad value without naming its header, which may be a key (%s)", async (_where, clientOpts, callOpts) => {
        const badHeaders = { [KEY_NAME]: "bad\nvalue" };
        await expectRefused(
            (baseUrl) => new FishAudioClient({ baseUrl, ...clientOpts(badHeaders) }),
            callOpts(badHeaders),
            "A custom header has a value that HTTP does not allow.",
            KEY_NAME,
            "bad\nvalue",
        );
    });

    it.each([
        ["embedded LF", `${SECRET}\nx`],
        ["embedded CRLF", `${SECRET}\r\nx`],
        ["DEL 0x7f", `${SECRET}\x7f`],
        ["NUL 0x00", `${SECRET}\x00`],
        ["non-Latin-1", `${SECRET}密`],
    ])("refuses an apiKey with %s without quoting it", async (_kind, apiKey) => {
        await expectRefused(
            (baseUrl) => new FishAudioClient({ apiKey, baseUrl }),
            {},
            "The Authorization header has a value that HTTP does not allow.",
            SECRET,
        );
    });

    it("refuses a bad per-call Authorization header without quoting it", async () => {
        await expectRefused(
            (baseUrl) => new FishAudioClient({ apiKey: "valid-key", baseUrl }),
            { headers: { authorization: `Bearer ${TOKEN}\x7f` } },
            "The Authorization header has a value that HTTP does not allow.",
            TOKEN,
        );
    });

    it.each([
        ["X-Test", "a\r\nb", "A custom header has a value that HTTP does not allow."],
        ["X-TEST", "a\x7fb", "A custom header has a value that HTTP does not allow."],
        ["User-Agent", "my-app\r\nX-Injected: 1", "The User-Agent header has a value that HTTP does not allow."],
    ])("refuses a bad %s header value", async (name, value, text) => {
        await expectRefused(
            (baseUrl) => new FishAudioClient({ apiKey: "valid-key", baseUrl }),
            { headers: { [name]: value } },
            text,
            value,
        );
    });

    it("lets a valid per-call Authorization header replace a bad client apiKey", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: `${SECRET}\x7f`, baseUrl: server.url });
        await target.open(client, { headers: { Authorization: "Bearer valid-call-key" } });
        const connection: FakeConnection = await server.connection(0);
        expect(connection.headerValues("authorization")).toEqual(["Bearer valid-call-key"]);
    });

    it("connects with an apiKey that has a trailing line break, as HTTP requests do", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: `${SECRET}\n`, baseUrl: server.url });
        await target.open(client);
        const connection: FakeConnection = await server.connection(0);
        expect(connection.headerValues("authorization")).toEqual([`Bearer ${SECRET}`]);
    });

    it("connects without a global Headers or fetch", async () => {
        vi.stubGlobal("Headers", undefined);
        vi.stubGlobal("fetch", undefined);
        const server = await startWsServer();
        await target.open(new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url }));
        expect(server.connections).toHaveLength(1);
    });

    it("sends array values as 0.19.0 does", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        const headers = { Cookie: ["a=1", "b=2"], "X-Multi": ["a", "b"], "X-Empty": [] } as unknown as HeaderMap;
        await target.open(client, { headers });
        const connection: FakeConnection = await server.connection(0);
        const raw = connection.rawHeaders;
        const pairs: string[] = [];
        for (let i = 0; i < raw.length; i += 2) pairs.push(`${raw[i]!.toLowerCase()}: ${raw[i + 1]}`);
        expect(pairs.filter((pair) => /^(cookie|x-multi|x-empty):/.test(pair))).toEqual([
            "cookie: a=1; b=2",
            "x-multi: a",
            "x-multi: b",
        ]);
    });

    it("sends a User-Agent with other whitespace around it, as HTTP requests do", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        await target.open(client, { headers: { "User-Agent": "\vapp\f" } });
        const connection: FakeConnection = await server.connection(0);
        expect(connection.headerValues("user-agent")).toEqual([`${SDK_USER_AGENT} app`]);
    });

    it("still allows a tab in a header value", async () => {
        const server = await startWsServer();
        const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
        await target.open(client, { headers: { "X-Test": "a\tb" } });
        const connection: FakeConnection = await server.connection(0);
        expect(connection.headerValues("x-test")).toEqual(["a\tb"]);
    });
});

describe("WebSocket model header", () => {
    it.each([
        ["TTS", WS_TARGETS[0]!, "s3-pro\n"],
        ["STT", WS_TARGETS[1]!, "transcribe-stream-2\n"],
    ] as const)("%s still refuses a model with a line break before connecting, and warns as before", async (_name, target, model) => {
        const warnings: string[] = [];
        const listener = (warning: Error) => warnings.push(warning.message);
        process.on("warning", listener);
        try {
            const server = await startTcpCounter();
            const client = new FishAudioClient({ apiKey: "valid-key", baseUrl: server.url });
            const error = await catchError(target.open(client, { model }));
            expect(error).toBeInstanceOf(target.errorClass);
            expect(server.count()).toBe(0);
            await new Promise((resolve) => setImmediate(resolve));
            expect(warnings).toEqual([]);
        } finally {
            process.off("warning", listener);
        }
    });
});

describe("handshake header check", () => {
    it("takes linear time on long runs of whitespace", () => {
        const started = performance.now();
        checkedHandshakeHeaders({ "X-Test": "a" + " ".repeat(200_000) + "b", "X-Edge": " ".repeat(200_000) + "a" });
        expect(performance.now() - started).toBeLessThan(100);
    });
});

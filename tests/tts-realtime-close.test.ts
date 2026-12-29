/// <reference types="node" />
import { encode } from "@msgpack/msgpack";
import vm from "node:vm";
import WebSocket from "ws";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    CloseEvent,
    FishAudioClient,
    RealtimeEvents,
    StartEvent,
    TextEvent,
    type RealtimeConnection,
} from "../src/index.js";
import { startRealtimeServer, type FakeConnection, type FakeServer, type Message } from "./realtimeServer.js";

const servers: FakeServer[] = [];

/**
 * Reference audio of any kind the realtime client takes, typed as the `File`
 * that `ReferenceAudio` declares.
 */
const asFile = (audio: unknown) => audio as File;

afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function serve(
    handler: (connection: FakeConnection) => void | Promise<void>,
    options?: { refuse?: { status: number; body?: string } },
): Promise<FakeServer> {
    const server = await startRealtimeServer(handler, options);
    servers.push(server);
    return server;
}

/** Sends a `/v1/tts/live` server message. */
function send(connection: FakeConnection, message: Message): void {
    connection.socket.send(encode(message));
}

/** Reads client messages until the `stop` event. */
async function untilStop(connection: FakeConnection): Promise<void> {
    for (;;) {
        const message = await connection.next();
        if (!message) throw new Error('connection closed before "stop"');
        if (message.event === "stop") return;
    }
}

/** What a caller sees on a connection, in order. */
interface Seen {
    events: string[];
    audio: number;
    errors: Error[];
    /** Resolves when the given number of CLOSE events have arrived. */
    closed(count?: number): Promise<void>;
}

function watch(connection: RealtimeConnection): Seen {
    const waiting: Array<{ count: number; resolve: () => void }> = [];
    let closes = 0;
    const seen: Seen = {
        events: [],
        audio: 0,
        errors: [],
        closed(count = 1) {
            if (closes >= count) return Promise.resolve();
            return new Promise((resolve) => waiting.push({ count, resolve }));
        },
    };
    connection.on(RealtimeEvents.OPEN, () => seen.events.push("open"));
    connection.on(RealtimeEvents.AUDIO_CHUNK, (audio) => {
        seen.audio += (audio as Uint8Array).length;
    });
    connection.on(RealtimeEvents.ERROR, (error) => {
        seen.events.push("error");
        seen.errors.push(error as Error);
    });
    connection.on(RealtimeEvents.CLOSE, () => {
        seen.events.push("close");
        closes++;
        for (const waiter of waiting.splice(0)) {
            if (closes >= waiter.count) waiter.resolve();
            else waiting.push(waiter);
        }
    });
    return seen;
}

function connect(
    server: FakeServer,
    textStream: Iterable<string> | AsyncIterable<string> = ["Hello."],
): Promise<RealtimeConnection> {
    const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
    return client.textToSpeech.convertRealtime({ text: "" }, textStream);
}

/** Sockets that keep the event loop of this process alive. The fake server's end of a connection is one. */
function socketsHoldingTheProcess(): number {
    return process.getActiveResourcesInfo().filter((resource) => resource === "TCPSocketWrap").length;
}

/** The connection's own socket (private), for checks on the client side. */
function clientSocket(connection: RealtimeConnection): WebSocket {
    return (connection as unknown as { websocket: WebSocket }).websocket;
}

/** Long enough for an event that should not come to arrive. */
function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 50));
}

/** Runs `body` while uncaught exceptions are collected instead of failing the run. */
async function collectingUncaught(body: (uncaught: unknown[]) => Promise<void>): Promise<void> {
    const uncaught: unknown[] = [];
    const collect = (error: unknown) => uncaught.push(error);
    const listeners = process.listeners("uncaughtException");
    process.removeAllListeners("uncaughtException");
    process.on("uncaughtException", collect);
    try {
        await body(uncaught);
    } finally {
        process.off("uncaughtException", collect);
        for (const listener of listeners) process.on("uncaughtException", listener);
    }
}

describe("realtime TTS: the end of a stream", () => {
    it("stops keeping the process alive when the server finishes the stream, and leaves the socket open", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "audio", audio: Uint8Array.of(1, 2, 3) });
            send(connection, { event: "finish", reason: "stop" });
        });
        await settle();
        const before = socketsHoldingTheProcess();

        // Listeners only, no connection.close().
        const connection = await connect(server);
        const seen = watch(connection);
        await seen.closed();
        await settle();

        expect(seen.audio).toBe(3);
        expect(seen.events).toEqual(["open", "close"]);
        // Only the server's end still counts; the client's socket no longer does.
        expect(socketsHoldingTheProcess()).toBe(before + 1);
        // The socket is still usable.
        expect(() => connection.send(new TextEvent("more"))).not.toThrow();
    });

    it("runs a second stream on the same connection", async () => {
        const server = await serve(async (connection) => {
            for (let stream = 1; stream <= 2; stream++) {
                await untilStop(connection);
                send(connection, { event: "audio", audio: new Uint8Array(stream) });
                send(connection, { event: "finish", reason: "stop" });
            }
        });
        await settle();
        const before = socketsHoldingTheProcess();

        const connection = await connect(server);
        const seen = watch(connection);
        await seen.closed();
        expect(seen.audio).toBe(1);

        connection.send(new StartEvent({ text: "" }));
        // While the second stream runs, the socket keeps the process alive again.
        expect(socketsHoldingTheProcess()).toBe(before + 2);
        connection.send(new TextEvent("Again."));
        connection.send(new CloseEvent());
        await seen.closed(2);
        await settle();

        expect(seen.audio).toBe(3);
        expect(seen.events).toEqual(["open", "close", "close"]);
        expect(socketsHoldingTheProcess()).toBe(before + 1);
    });

    it("runs a second stream started with a start event that is not a StartEvent instance", async () => {
        // The CommonJS and ESM builds each have their own StartEvent class,
        // and the type accepts any object of the same shape.
        const server = await serve(async (connection) => {
            for (let stream = 1; stream <= 2; stream++) {
                await untilStop(connection);
                send(connection, { event: "audio", audio: new Uint8Array(stream) });
                send(connection, { event: "finish", reason: "stop" });
            }
        });
        await settle();
        const before = socketsHoldingTheProcess();

        const connection = await connect(server);
        const seen = watch(connection);
        await seen.closed();

        const start = { event: "start", request: { text: "" }, toJSON: () => ({ event: "start", request: { text: "" } }) } as const;
        connection.send(start);
        expect(socketsHoldingTheProcess()).toBe(before + 2);
        connection.send(new CloseEvent());
        await seen.closed(2);

        expect(seen.audio).toBe(3);
        expect(seen.events).toEqual(["open", "close", "close"]);
    });

    it("emits CLOSE once for a caller that calls close() after the stream", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
        });

        const connection = await connect(server);
        const seen = watch(connection);
        await seen.closed();
        connection.close();

        expect(await (await server.connection()).closed).toBe(1005);
        await settle();
        expect(seen.events).toEqual(["open", "close"]);
    });

    it("emits nothing more when the server closes the socket after the stream", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
            connection.socket.close(1000);
        });

        const seen = watch(await connect(server));
        await seen.closed();
        await (await server.connection()).closed;
        await settle();

        expect(seen.events).toEqual(["open", "close"]);
    });

    it.each([
        ["a finish with reason error", { event: "finish", reason: "error", message: "Model overloaded" }, "Model overloaded"],
        ["an error message", { event: "error", error: "Reference not found" }, "Reference not found"],
    ])("reports %s as ERROR, then CLOSE, and closes the connection", async (_name, message, text) => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, message);
        });
        await settle();
        const before = socketsHoldingTheProcess();

        const seen = watch(await connect(server));
        await seen.closed();
        await (await server.connection()).closed;
        await settle();

        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors.map((error) => error.message)).toEqual([text]);
        // Neither end holds the process any more: the connection is gone.
        expect(socketsHoldingTheProcess()).toBe(before);
    });

    it("ends a stream that finishes with another reason with CLOSE alone", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "finish", reason: "timeout", message: "Took too long" });
        });
        await settle();
        const before = socketsHoldingTheProcess();

        const seen = watch(await connect(server));
        await seen.closed();
        await settle();

        expect(seen.events).toEqual(["open", "close"]);
        expect(socketsHoldingTheProcess()).toBe(before + 1);
    });

    it("reports an error message without text as WebSocket error", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "error", error: { code: 7 } });
        });

        const seen = watch(await connect(server));
        await seen.closed();

        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors.map((error) => error.message)).toEqual(["WebSocket error"]);
    });

    it("closes the connection after an error message, so no second stream can be started on it", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "error", error: "Reference not found" });
            // What a server may still send for the failed stream: nothing of it
            // may reach a stream started after it.
            send(connection, { event: "finish", reason: "error", message: "Aborted" });
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
        });

        const connection = await connect(server);
        const seen = watch(connection);
        const startErrors: unknown[] = [];
        // Started from the CLOSE listener, before any late message could arrive.
        connection.on(RealtimeEvents.CLOSE, () => {
            try {
                connection.send(new StartEvent({ text: "" }));
            } catch (error) {
                startErrors.push(error);
            }
        });
        await seen.closed();
        await (await server.connection()).closed;
        await settle();

        expect(startErrors.map((error) => (error as Error).message)).toEqual(["WebSocket is not connected"]);
        expect(seen.audio).toBe(0);
        expect(seen.events).toEqual(["open", "error", "close"]);
        // The first stream's own text and stop, and no second start.
        expect((await server.connection()).received.map((message) => message.event)).toEqual(["start", "text", "stop"]);
    });

    it("sends no more text of a stream that is over into the next stream", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            // Over without a failure, so the connection stays open for the next stream.
            send(connection, { event: "finish", reason: "timeout" });
            await untilStop(connection); // the second stream
            send(connection, { event: "finish", reason: "stop" });
        });
        let releaseText!: () => void;
        const textGate = new Promise<void>((resolve) => (releaseText = resolve));
        const text = { returned: false };
        async function* firstText(): AsyncGenerator<string> {
            try {
                yield "first";
                await textGate;
                yield "first, late";
            } finally {
                text.returned = true;
            }
        }

        const connection = await connect(server, firstText());
        const seen = watch(connection);
        await seen.closed();
        connection.send(new StartEvent({ text: "" }));
        connection.send(new TextEvent("second"));
        releaseText();
        await settle();

        // Neither the late text nor the first stream's stop has been sent.
        const fake = await server.connection();
        expect(fake.received.map((message) => message.text ?? message.event)).toEqual([
            "start",
            "first",
            "start",
            "second",
        ]);
        expect(text.returned).toBe(true);

        connection.send(new CloseEvent());
        await seen.closed(2);
        expect(seen.events).toEqual(["open", "close", "close"]);
    });

    it("reports one failure when an error message is followed by a finish", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "error", error: "Rate limited" });
            send(connection, { event: "finish", reason: "error", message: "Aborted" });
        });

        const seen = watch(await connect(server));
        await seen.closed();
        await settle();

        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors.map((error) => error.message)).toEqual(["Rate limited"]);
    });

    it.each([
        ["closes without a status code", (connection: FakeConnection) => connection.socket.close(), 1005],
        ["closes with a status code", (connection: FakeConnection) => connection.socket.close(1011), 1011],
        ["drops the connection", (connection: FakeConnection) => connection.socket.terminate(), 1006],
    ])("reports ERROR, then CLOSE, when the server %s during a stream", async (_name, end, code) => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
            end(connection);
        });

        const seen = watch(await connect(server));
        await seen.closed();
        await settle();

        expect(seen.audio).toBe(1);
        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors.map((error) => error.message)).toEqual([
            `WebSocket closed before the stream finished (code ${code})`,
        ]);
    });

    it("emits CLOSE alone when the caller closes during a stream", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
        });

        const connection = await connect(server);
        const seen = watch(connection);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.AUDIO_CHUNK, () => resolve()));
        const listeners = clientSocket(connection).listenerCount("close");
        const clientClose = new Promise((resolve) => clientSocket(connection).once("close", resolve));
        connection.close();
        connection.close(); // a second call changes nothing
        await seen.closed();

        expect(await (await server.connection()).closed).toBe(1005);
        // The client read the server's reply: a dropped connection would be 1006.
        expect(await clientClose).toBe(1005);
        expect(clientSocket(connection).listenerCount("close")).toBeLessThanOrEqual(listeners); // nothing left behind
        await settle();
        expect(seen.events).toEqual(["open", "close"]);
    });

    it("drops the connection soon after close() when the server has stopped reading", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
            // Reads nothing more: the client's text and its close frame pile up.
            (connection.socket as unknown as { _socket: { pause(): void } })._socket.pause();
        });
        async function* text(): AsyncGenerator<string> {
            for (;;) {
                yield "x".repeat(1 << 20);
                await new Promise((resolve) => setTimeout(resolve, 5));
            }
        }

        const connection = await connect(server, text());
        const seen = watch(connection);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.AUDIO_CHUNK, () => resolve()));
        await new Promise((resolve) => setTimeout(resolve, 300));
        const start = Date.now();
        connection.close();
        const outcome = await Promise.race([
            seen.closed().then(() => "closed"),
            new Promise((resolve) => setTimeout(() => resolve("still open"), 3000)),
        ]);

        expect(outcome).toBe("closed");
        expect(Date.now() - start).toBeLessThan(2000);
        expect(clientSocket(connection).readyState).toBe(WebSocket.CLOSED);
        expect(seen.events).toEqual(["open", "close"]);
    });

    it("emits ERROR, then CLOSE once, when the connection is refused", async () => {
        const server = await serve(() => {}, { refuse: { status: 401 } });

        const seen = watch(await connect(server));
        await seen.closed();
        await settle();

        expect(seen.events).toEqual(["error", "close"]);
        expect(seen.errors[0]!.message).toContain("401");
    });

    it("throws an ERROR that has no listener, and still emits CLOSE", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "error", error: "Reference not found" });
        });

        await collectingUncaught(async (uncaught) => {
            const connection = await connect(server);
            await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
            await settle();

            expect(uncaught.map((error) => (error as Error).message)).toEqual(["Reference not found"]);
        });
    });

    it("still emits CLOSE when an ERROR listener throws", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "error", error: "Reference not found" });
        });

        await collectingUncaught(async (uncaught) => {
            const connection = await connect(server);
            connection.on(RealtimeEvents.ERROR, () => {
                throw new Error("listener failed");
            });
            let closes = 0;
            await new Promise<void>((resolve) =>
                connection.on(RealtimeEvents.CLOSE, () => {
                    closes++;
                    resolve();
                }),
            );
            await settle();

            expect(closes).toBe(1);
            expect(uncaught.map((error) => (error as Error).message)).toEqual(["listener failed"]);
        });
    });

    it("leaves the caller's ten CLOSE listeners without a listener warning", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
        });
        const warnings: Error[] = [];
        const onWarning = (warning: Error) => warnings.push(warning);
        process.on("warning", onWarning);
        try {
            const connection = await connect(server);
            const seen = watch(connection); // one CLOSE listener
            for (let i = 0; i < 9; i++) connection.on(RealtimeEvents.CLOSE, () => {});
            await seen.closed();
            await settle();

            expect(warnings.map((warning) => warning.name)).toEqual([]);
        } finally {
            process.off("warning", onWarning);
        }
    });
});

describe("a listener that throws on the event that ends the stream", () => {
    it("runs the ERROR listener once and still emits CLOSE", async () => {
        const { EventEmitter } = await import("node:events");
        const { RealtimeConnection: Connection } = await import("../src/client/websocket/connection.js");
        const socket = Object.assign(new EventEmitter(), { readyState: 1, terminate() {} });
        const connection = new Connection();
        connection.setWebSocket(socket as never);

        const seen: string[] = [];
        connection.on(RealtimeEvents.ERROR, () => {
            seen.push("error");
            throw new Error("listener failed");
        });
        connection.on(RealtimeEvents.CLOSE, () => seen.push("close"));

        expect(() => socket.emit("message", Buffer.from(encode({ event: "error", error: "boom" })), true)).toThrow(
            "listener failed",
        );
        expect(seen).toEqual(["error", "close"]);
    });
});

/** A text source that yields `first`, waits for `release()`, then throws `error`. */
function failingSource(error: unknown) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    async function* source(): AsyncGenerator<string> {
        yield "first";
        await gate;
        throw error;
    }
    return { source: source(), release };
}

describe("realtime TTS: a text source that throws", () => {
    it.each([
        [
            "an async generator",
            (error: Error): AsyncIterable<string> =>
                (async function* () {
                    throw error;
                })(),
        ],
        [
            "a sync generator",
            (error: Error): Iterable<string> =>
                (function* () {
                    throw error;
                })(),
        ],
    ])("before the first chunk (%s): ERROR with that error, then CLOSE, and the socket is closed", async (_name, make) => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.closed;
        });
        const thrown = new Error("Text source failed");

        const seen = watch(await connect(server, make(thrown)));
        await seen.closed();
        const fake = await server.connection();
        await fake.closed;
        await settle();

        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors[0]).toBe(thrown);
        // No stop: the server would finish the partial text as if it were complete.
        expect(fake.received.map((message) => message.event)).toEqual(["start"]);
    });

    it("after the first chunk: ERROR with that error, then CLOSE, and no audio after CLOSE", async () => {
        const thrown = new Error("Text source failed");
        const { source, release } = failingSource(thrown);
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            send(connection, { event: "audio", audio: Uint8Array.of(1, 2, 3) });
        });

        const connection = await connect(server, source);
        const seen = watch(connection);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.AUDIO_CHUNK, () => resolve()));
        release();
        await seen.closed();
        const fake = await server.connection();
        await fake.closed;
        await settle();

        expect(seen.audio).toBe(3);
        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors).toEqual([thrown]);
        expect(fake.received.map((message) => message.text ?? message.event)).toEqual(["start", "first"]);
    });

    it("reports a thrown value that is not an Error as an Error whose cause is that value", async () => {
        const { source, release } = failingSource("not an Error");
        release();
        const server = await serve(async (connection) => {
            await connection.closed;
        });

        const seen = watch(await connect(server, source));
        await seen.closed();

        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors[0]).toBeInstanceOf(Error);
        expect(seen.errors[0]!.cause).toBe("not an Error");
    });

    it("reports a text stream that is not iterable", async () => {
        const server = await serve(async (connection) => {
            await connection.closed;
        });

        const seen = watch(await connect(server, 42 as unknown as Iterable<string>));
        await seen.closed();

        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors[0]).toBeInstanceOf(TypeError);
    });

    it("emits CLOSE alone when the source throws after the caller closed the connection", async () => {
        const { source, release } = failingSource(new Error("Text source failed"));
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
        });

        const connection = await connect(server, source);
        const seen = watch(connection);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.AUDIO_CHUNK, () => resolve()));
        connection.close();
        release();
        await seen.closed();
        await settle();

        expect(seen.events).toEqual(["open", "close"]);
    });

    it("does not touch a later stream when the first stream's source throws after that stream ended", async () => {
        const { source, release } = failingSource(new Error("too late"));
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            send(connection, { event: "finish", reason: "timeout" });
            await untilStop(connection); // the second stream
            send(connection, { event: "finish", reason: "stop" });
        });

        const connection = await connect(server, source);
        const seen = watch(connection);
        await seen.closed();
        connection.send(new StartEvent({ text: "" }));
        release();
        await settle();
        connection.send(new CloseEvent());
        await seen.closed(2);
        await settle();

        expect(seen.events).toEqual(["open", "close", "close"]);
        expect(seen.errors).toEqual([]);
    });
});

describe("realtime TTS: audio belongs to a live stream", () => {
    it("emits no audio that arrives after the stream finished", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
            send(connection, { event: "audio", audio: Uint8Array.of(1, 2, 3) });
        });

        const seen = watch(await connect(server));
        await seen.closed();
        await settle();

        expect(seen.audio).toBe(0);
        expect(seen.events).toEqual(["open", "close"]);
    });

    it("emits no audio after the caller calls close(), also audio already received", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            for (let i = 0; i < 3; i++) send(connection, { event: "audio", audio: Uint8Array.of(1, 2) });
            send(connection, { event: "finish", reason: "stop" });
        });

        const connection = await connect(server);
        const seen = watch(connection);
        let chunks = 0;
        connection.on(RealtimeEvents.AUDIO_CHUNK, () => {
            chunks++;
            connection.close();
        });
        await seen.closed();
        await settle();

        expect(chunks).toBe(1);
        expect(seen.events).toEqual(["open", "close"]);
    });
});

describe("realtime TTS: outside review round 1", () => {
    it("emits CLOSE alone when the caller closes while a server failure is already queued", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
            send(connection, { event: "error", error: "Rate limited" });
        });

        const connection = await connect(server);
        const seen = watch(connection);
        connection.on(RealtimeEvents.AUDIO_CHUNK, () => connection.close());
        await seen.closed();
        await settle();

        expect(seen.events).toEqual(["open", "close"]);
    });

    it.each([
        ["an object without a prototype", () => Object.create(null)],
        ["a symbol", () => Symbol("no text")],
    ])("reports a source that throws %s with a fixed message, without crashing", async (_name, make) => {
        const thrown = make();
        const { source, release } = failingSource(thrown);
        release();
        const server = await serve(async (connection) => {
            await connection.closed;
        });

        await collectingUncaught(async (uncaught) => {
            const seen = watch(await connect(server, source));
            await seen.closed();
            await settle();

            expect(uncaught).toEqual([]);
            expect(seen.events).toEqual(["open", "error", "close"]);
            expect(seen.errors[0]!.message).toBe("The text source threw a value that is not an Error");
            expect(seen.errors[0]!.cause).toBe(thrown);
        });
    });

    it("reports a source that throws a revoked Proxy, which cannot even be inspected: ERROR, then CLOSE, and the socket is dropped", async () => {
        const { proxy, revoke } = Proxy.revocable({}, {});
        revoke();
        const { source, release } = failingSource(proxy);
        release();
        const server = await serve(async (connection) => {
            await connection.closed;
        });

        await collectingUnhandled(async (unhandled) => {
            await collectingUncaught(async (uncaught) => {
                const connection = await connect(server, source);
                const seen = watch(connection);
                await seen.closed();
                await settle();

                expect(unhandled).toEqual([]);
                expect(uncaught).toEqual([]);
                expect(seen.events).toEqual(["open", "error", "close"]);
                expect(seen.errors[0]!.message).toBe("The text source threw a value that is not an Error");
                expect(seen.errors[0]!.cause).toBeUndefined();
                const socket = (connection as unknown as { websocket: { readyState: number } }).websocket;
                expect(socket.readyState).toBe(3); // CLOSED: terminated
            });
        });
    });

    it("passes on an Error from another realm as it is", async () => {
        const { runInNewContext } = await import("node:vm");
        const thrown = runInNewContext('new Error("from vm")') as Error;
        const { source, release } = failingSource(thrown);
        release();
        const server = await serve(async (connection) => {
            await connection.closed;
        });

        const seen = watch(await connect(server, source));
        await seen.closed();

        expect(seen.errors[0]).toBe(thrown);
    });

    it("does not turn an exception of an AUDIO_CHUNK listener into ERROR", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
            send(connection, { event: "finish", reason: "stop" });
        });

        await collectingUncaught(async (uncaught) => {
            const connection = await connect(server);
            const seen = watch(connection);
            connection.on(RealtimeEvents.AUDIO_CHUNK, () => {
                throw "listener failed";
            });
            await vi.waitFor(() => expect(uncaught).toEqual(["listener failed"]));
            await settle();
            connection.close();

            // Thrown from the listener, like an exception from any event listener;
            // never delivered to ERROR listeners, which are typed (error: Error).
            expect(seen.events).not.toContain("error");
        });
    });

    it("drops the socket at once after a source failure, even if the server never answers the close", async () => {
        const { source, release } = failingSource(new Error("Text source failed"));
        // The server stops reading after the first text, so it never answers a close frame.
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            connection.socket.pause();
            release();
            await connection.closed;
        });

        const connection = await connect(server, source);
        const seen = watch(connection);
        await seen.closed();
        await settle();

        // close() would leave it CLOSING, with a 30 s timer that keeps the process alive.
        const socket = (connection as unknown as { websocket: { readyState: number } }).websocket;
        expect(socket.readyState).toBe(3); // CLOSED
    });
});

describe("realtime TTS: outside review round 2", () => {
    it("fails the stream, with nothing uncaught, when the start message cannot be encoded as the socket opens", async () => {
        const server = await serve(() => {});
        const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
        const audio = Uint8Array.of(1, 2, 3);

        await collectingUncaught(async (uncaught) => {
            const connection = await client.textToSpeech.convertRealtime({ text: "", references: [{ audio: asFile(audio), text: "hi" }] }, ["Hi"]);
            const seen = watch(connection);
            // Before OPEN: the caller's buffer is transferred, so it can no longer be encoded.
            structuredClone(audio.buffer, { transfer: [audio.buffer] });
            await seen.closed();
            await settle();

            expect(uncaught).toEqual([]);
            expect(seen.events).toEqual(["open", "error", "close"]);
            expect(seen.errors[0]).toBeInstanceOf(TypeError);
        });
        expect((await server.connection()).received).toEqual([]);
    });

    it("emits CLOSE alone and throws nothing when the caller closes from an OPEN listener", async () => {
        const server = await serve(() => {});

        await collectingUncaught(async (uncaught) => {
            const connection = await connect(server);
            const seen = watch(connection);
            connection.on(RealtimeEvents.OPEN, () => connection.close());
            await seen.closed();
            await settle();

            expect(uncaught).toEqual([]);
            expect(seen.events).toEqual(["open", "close"]);
        });
    });

    it("emits CLOSE alone when the caller closes during the handshake", async () => {
        const server = await serve(() => {});

        const connection = await connect(server);
        const seen = watch(connection);
        connection.close();
        await seen.closed();
        await settle();

        expect(seen.events).toEqual(["close"]);
    });

    it("resolves an apiKey promise made in another realm for the handshake", async () => {
        const server = await serve(() => {});
        const apiKey = vm.runInNewContext('Promise.resolve("from-vm")') as Promise<string>;
        const connection = await new FishAudioClient({ apiKey, baseUrl: server.url }).textToSpeech.convertRealtime({ text: "" }, []);
        watch(connection);

        expect((await server.connection()).headers.authorization).toBe("Bearer from-vm");
        connection.close();
    });
});


/** Runs `body` while unhandled rejections are collected instead of failing the run. */
async function collectingUnhandled(body: (unhandled: unknown[]) => Promise<void>): Promise<void> {
    const unhandled: unknown[] = [];
    const collect = (reason: unknown) => unhandled.push(reason);
    const listeners = process.listeners("unhandledRejection");
    process.removeAllListeners("unhandledRejection");
    process.on("unhandledRejection", collect);
    try {
        await body(unhandled);
    } finally {
        process.off("unhandledRejection", collect);
        for (const listener of listeners) process.on("unhandledRejection", listener);
    }
}


describe("realtime TTS: outside review round 3", () => {
    it("rejects with the error of a rejected apiKey promise, also with reference audio in the request, and leaves no unhandled rejection", async () => {
        const audio = new Blob([new Uint8Array(1024)]);
        await collectingUnhandled(async (unhandled) => {
            const apiKey = Promise.reject(new Error("refresh failed"));
            const client = new FishAudioClient({ apiKey, baseUrl: "http://127.0.0.1:9" });
            await expect(
                client.textToSpeech.convertRealtime({ text: "", references: [{ audio: asFile(audio), text: "a" }] }, []),
            ).rejects.toThrow("refresh failed");
            await settle();
            expect(unhandled).toEqual([]);
        });
    });

    it("emits no socket error after the stream's CLOSE", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
            // A frame with a reserved opcode: the client's socket fails on it.
            (connection.socket as unknown as { _socket: { write(bytes: Uint8Array): void } })._socket.write(
                Uint8Array.of(0x83, 0x00),
            );
        });

        const connection = await connect(server);
        const seen = watch(connection);
        await seen.closed();
        await (await server.connection()).closed;
        await settle();

        expect(seen.events).toEqual(["open", "close"]);
    });

});

describe("a text source with a read pending when the stream ends", () => {
    /** A queue the caller goes on using after the stream; return() ends the pending read. */
    function queue() {
        const items = ["first"];
        let wake: (() => void) | undefined;
        let stopped = false;
        const calls = { next: 0, return: 0 };
        const source: AsyncIterableIterator<string> = {
            [Symbol.asyncIterator]() {
                return this;
            },
            async next() {
                calls.next++;
                while (items.length === 0 && !stopped) await new Promise<void>((resolve) => (wake = resolve));
                return stopped ? { done: true, value: undefined } : { done: false, value: items.shift()! };
            },
            async return() {
                calls.return++;
                stopped = true;
                wake?.();
                return { done: true, value: undefined };
            },
        };
        const push = (item: string) => {
            items.push(item);
            wake?.();
        };
        return { source, items, calls, push };
    }

    it.each([
        ["the server finishes the stream", { event: "finish", reason: "timeout" }, ["open", "close"]],
        ["the server fails the stream", { event: "error", error: "boom" }, ["open", "error", "close"]],
        ["the caller closes the connection", undefined, ["open", "close"]],
    ])("%s: return() is called at once, and the next item stays with the caller", async (_, end, events) => {
        const text = queue();
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            send(connection, end ?? { event: "audio", audio: Uint8Array.of(1) });
        });

        const connection = await connect(server, text.source);
        const seen = watch(connection);
        if (end) {
            await seen.closed();
        } else {
            await new Promise<void>((resolve) => connection.on(RealtimeEvents.AUDIO_CHUNK, () => resolve()));
            connection.close();
        }
        expect(text.calls.return).toBe(1);
        text.push("for the next stream");
        await seen.closed();
        await settle();

        expect(text.items).toEqual(["for the next stream"]);
        expect(text.calls).toEqual({ next: 2, return: 1 });
        expect(seen.events).toEqual(events);
        expect((await server.connection()).received.map((message) => message.event)).toEqual(["start", "text"]);
    });

    it("stops the source when the socket fails, before its close event", async () => {
        const text = queue();
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            connection.socket.pause(); // never answers the close that ws starts
            // A binary frame with a reserved opcode: a protocol error.
            (connection.socket as unknown as { _socket: { write(data: Buffer): void } })._socket.write(Buffer.from([0x83, 0x00]));
        });

        const connection = await connect(server, text.source);
        const failed = new Promise<void>((resolve) => connection.on(RealtimeEvents.ERROR, () => resolve()));
        await failed;
        expect(text.calls.return).toBe(1);
        (await server.connection()).socket.terminate();
    });

    it("runs the cleanup of a sync generator that closes the connection itself", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
        });
        let cleaned = false;
        const connection: { current?: RealtimeConnection } = {};
        function* text(): Generator<string> {
            try {
                connection.current!.close();
                yield "dropped";
            } finally {
                cleaned = true;
            }
        }
        connection.current = await connect(server, text());
        const seen = watch(connection.current);
        await seen.closed();
        expect(cleaned).toBe(true);
        expect(seen.events).toEqual(["open", "close"]);
    });

    it("stops a source that closes the connection while its iterator is made, and reads nothing", async () => {
        const text = queue();
        const server = await serve(async (connection) => {
            await connection.next(); // start
        });
        const connection: { current?: RealtimeConnection } = {};
        connection.current = await connect(server, {
            [Symbol.asyncIterator]() {
                connection.current!.close();
                return text.source;
            },
        });
        await watch(connection.current).closed();
        expect(text.calls).toEqual({ next: 0, return: 1 });
    });

    it("looks up next once, as for await does, and reads nothing when that closes the connection", async () => {
        const text = queue();
        const server = await serve(async (connection) => {
            await connection.next(); // start
        });
        const connection: { current?: RealtimeConnection } = {};
        let lookups = 0;
        connection.current = await connect(server, {
            [Symbol.asyncIterator]: () => ({
                get next() {
                    lookups++;
                    connection.current!.close();
                    return text.source.next;
                },
                return: text.source.return!,
            }),
        });
        await watch(connection.current).closed();
        expect(lookups).toBe(1);
        expect(text.calls).toEqual({ next: 0, return: 1 });
    });

    it("names textStream in the error when it is not iterable, such as a promise that was not awaited", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
        });
        const connection = await connect(server, Promise.resolve([]) as never);
        const failed = new Promise<Error>((resolve) => connection.on(RealtimeEvents.ERROR, resolve));
        expect((await failed).message).toMatch(/^textStream is not/);
    });

    it("looks up next once for a whole stream, as for await does", async () => {
        const items = ["one", "two", "three"];
        let lookups = 0;
        const source: AsyncIterable<string> = {
            [Symbol.asyncIterator]: () => ({
                get next() {
                    lookups++;
                    return async (): Promise<IteratorResult<string>> =>
                        items.length > 0 ? { done: false, value: items.shift()! } : { done: true, value: undefined };
                },
            }),
        };
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
        });

        await watch(await connect(server, source)).closed();
        expect(lookups).toBe(1);
        const texts = (await server.connection()).received.filter((message) => message.event === "text");
        expect(texts.map((message) => message.text)).toEqual(["one", "two", "three"]);
    });

    it("stops a source that gave an item that cannot be sent", async () => {
        const text = queue();
        text.items.splice(0, 1, (() => {}) as never); // a function cannot be encoded
        const server = await serve(async (connection) => {
            await connection.next(); // start
        });

        const seen = watch(await connect(server, text.source));
        await seen.closed();
        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(text.calls).toEqual({ next: 1, return: 1 });
    });

    it("does not call return() on a source that threw", async () => {
        const text = queue();
        const failure = new Error("source failed");
        const source: AsyncIterable<string> = {
            [Symbol.asyncIterator]: () => ({
                next: async () => {
                    throw failure;
                },
                return: text.source.return!,
            }),
        };
        const server = await serve(async (connection) => {
            await connection.next(); // start
        });

        const seen = watch(await connect(server, source));
        await seen.closed();
        expect(seen.errors).toEqual([failure]);
        expect(text.calls.return).toBe(0);
    });

    it("does not call return() on a source that finished by itself", async () => {
        const text = queue();
        const source: AsyncIterable<string> = {
            [Symbol.asyncIterator]: () => ({
                next: async () =>
                    text.items.length > 0 ? { done: false, value: text.items.shift()! } : { done: true, value: undefined },
                return: text.source.return!,
            }),
        };
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
        });

        const connection = await connect(server, source);
        await watch(connection).closed();
        connection.close();
        expect(text.calls.return).toBe(0);
    });
});

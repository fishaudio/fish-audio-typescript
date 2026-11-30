/// <reference types="node" />
import { encode } from "@msgpack/msgpack";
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
    ])("reports %s as ERROR, then CLOSE, and stops keeping the process alive", async (_name, message, text) => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, message);
        });
        await settle();
        const before = socketsHoldingTheProcess();

        const seen = watch(await connect(server));
        await seen.closed();
        await settle();

        expect(seen.events).toEqual(["open", "error", "close"]);
        expect(seen.errors.map((error) => error.message)).toEqual([text]);
        expect(socketsHoldingTheProcess()).toBe(before + 1);
    });

    it("runs a second stream on the same connection after an error message", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "error", error: "Reference not found" });
            await untilStop(connection); // the rest of the first stream
            await untilStop(connection);
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
            send(connection, { event: "finish", reason: "stop" });
        });

        const connection = await connect(server);
        const seen = watch(connection);
        await seen.closed();
        connection.send(new StartEvent({ text: "" }));
        connection.send(new CloseEvent());
        await seen.closed(2);

        expect(seen.audio).toBe(1);
        expect(seen.events).toEqual(["open", "error", "close", "close"]);
    });

    it("sends no more text of a stream that is over into the next stream", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            await connection.next(); // the first text
            send(connection, { event: "error", error: "Reference not found" });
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
        expect(seen.events).toEqual(["open", "error", "close", "close"]);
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
        connection.close();
        await seen.closed();

        expect(await (await server.connection()).closed).toBe(1005);
        await settle();
        expect(seen.events).toEqual(["open", "close"]);
    });

    it("ends the text source when sending its next chunk fails after close()", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "audio", audio: Uint8Array.of(1) });
        });
        let releaseText!: () => void;
        const textGate = new Promise<void>((resolve) => (releaseText = resolve));
        const text = { returned: false };
        async function* slowText(): AsyncGenerator<string> {
            try {
                for (;;) {
                    yield "More text. ";
                    await textGate;
                }
            } finally {
                text.returned = true;
            }
        }

        const connection = await connect(server, slowText());
        const seen = watch(connection);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.AUDIO_CHUNK, () => resolve()));
        connection.close();
        await seen.closed();
        releaseText();
        await settle();

        expect(text.returned).toBe(true);
        expect((await server.connection()).received.map((message) => message.event)).toEqual(["start", "text"]);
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

    it("tells a text source that is waiting on a read to stop when the stream ends", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            send(connection, { event: "error", error: "Reference not found" });
        });
        const source = { returned: 0 };
        const neverYields: AsyncIterable<string> = {
            [Symbol.asyncIterator]: () => ({
                next: () => new Promise<IteratorResult<string>>(() => {}),
                return: async () => {
                    source.returned++;
                    return { done: true, value: undefined };
                },
            }),
        };

        const seen = watch(await connect(server, neverYields));
        await seen.closed();
        await settle();

        expect(source.returned).toBe(1);
        expect((await server.connection()).received.map((message) => message.event)).toEqual(["start"]);
    });

    it("does not tell a text source that has finished to stop", async () => {
        const server = await serve(async (connection) => {
            await untilStop(connection);
            send(connection, { event: "finish", reason: "stop" });
        });
        const source = { returned: 0 };
        const chunks = ["One. ", "Two."];
        const finishes: AsyncIterable<string> = {
            [Symbol.asyncIterator]: () => ({
                next: async () => (chunks.length > 0 ? { done: false, value: chunks.shift()! } : { done: true, value: undefined }),
                return: async () => {
                    source.returned++;
                    return { done: true, value: undefined };
                },
            }),
        };

        const seen = watch(await connect(server, finishes));
        await seen.closed();
        await settle();

        expect(source.returned).toBe(0);
        expect((await server.connection()).received.map((message) => message.text ?? message.event)).toEqual([
            "start",
            "One. ",
            "Two.",
            "stop",
        ]);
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

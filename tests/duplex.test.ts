/// <reference types="node" />
// Duplex API Converse against a fake server. The test names follow the
// Verification table of docs/dev/realtime/duplex-converse.md. The fixtures are
// the AsyncAPI examples and frames from a live session of 2026-12-14.
import { decode, encode } from "@msgpack/msgpack";
import { getEventListeners } from "node:events";
import { createServer, type Server } from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import {
    DuplexError,
    type DuplexAudioEvent,
    type DuplexUnknownEvent,
    FishAudioClient,
    ForbiddenError,
    PaymentRequiredError,
    TooManyRequestsError,
    UnauthorizedError,
    type DuplexEvent,
    type DuplexRequest,
    type DuplexRequestOptions,
    type DuplexStream,
} from "../src/index.js";
import { startRealtimeServer, type FakeConnection, type FakeServer, type Message } from "./realtimeServer.js";

const servers: FakeServer[] = [];
const rawServers: Server[] = [];

afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(servers.splice(0).map((server) => server.close()));
    for (const server of rawServers.splice(0)) server.close();
});

async function serve(
    handler: (connection: FakeConnection) => void | Promise<void>,
    options?: Parameters<typeof startRealtimeServer>[1],
): Promise<FakeServer> {
    const server = await startRealtimeServer(handler, options);
    servers.push(server);
    return server;
}

const PCM16: DuplexRequest = { audio: { encoding: "pcm_s16le", sample_rate: 16000 } };

/** `session.started` of a live session on 2026-12-14. */
const STARTED = {
    type: "session.started",
    session_id: "20261214-052942-def061",
    limits: {
        max_session_s: 1800,
        idle_s: 30,
        max_text_bytes: 4096,
        max_held_bytes: 8192,
        max_held_s: 15,
        max_message_bytes: 131072,
    },
    text_rules: { numbers: "written", ack_in_t: false, avoid: ["colon", "semicolon", "spaced_dash"] },
    audio: { encoding: "pcm_s16le", sample_rate: 16000, output_sample_rate: 16000 },
    noise_cancellation: { on: false, delay_ms: 0 },
};

/** Reads `session.start` and answers with `session.started`, with `changes` applied. */
async function accept(connection: FakeConnection, changes: Message = {}): Promise<Message> {
    const start = await connection.next();
    connection.send({ ...STARTED, ...changes });
    return start!;
}

function converse(
    server: { url: string },
    audio: Iterable<Uint8Array> | AsyncIterable<Uint8Array>,
    request: DuplexRequest = PCM16,
    options: DuplexRequestOptions = {},
    clientOptions: FishAudioClient.Options = {},
): DuplexStream {
    const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url, ...clientOptions });
    return client.duplex.converse(request, audio, options);
}

/** Reads the stream to its end: the events, and the error it ended with. */
async function run(stream: AsyncIterable<DuplexEvent>): Promise<{ events: DuplexEvent[]; error: unknown }> {
    const events: DuplexEvent[] = [];
    try {
        for await (const event of stream) events.push(event);
    } catch (error) {
        return { events, error };
    }
    return { events, error: undefined };
}

/**
 * An audio source the test drives: `push` a chunk, `end` it, `fail` it. A read
 * waits for the next of these. `return()` ends a pending read; it is counted.
 */
class Source implements AsyncIterable<Uint8Array> {
    reads = 0;
    returns = 0;
    #items: Array<{ chunk?: Uint8Array; error?: Error; end?: true }> = [];
    #wake: (() => void) | undefined;
    #returned = false;

    push(chunk: Uint8Array): void {
        this.#items.push({ chunk });
        this.#wake?.();
    }
    end(): void {
        this.#items.push({ end: true });
        this.#wake?.();
    }
    fail(error: Error): void {
        this.#items.push({ error });
        this.#wake?.();
    }

    [Symbol.asyncIterator](): AsyncIterator<Uint8Array> {
        return {
            next: async () => {
                this.reads++;
                for (;;) {
                    if (this.#returned) return { done: true, value: undefined };
                    const item = this.#items.shift();
                    if (item?.chunk) return { done: false, value: item.chunk };
                    if (item?.error) throw item.error;
                    if (item?.end) return { done: true, value: undefined };
                    await new Promise<void>((resolve) => (this.#wake = resolve));
                }
            },
            return: async () => {
                this.returns++;
                this.#returned = true;
                this.#wake?.();
                return { done: true, value: undefined };
            },
        };
    }
}

/** The client frames of type `audio` after the first `skip` frames, as bytes. */
function audioFrames(connection: FakeConnection, skip = 0): Uint8Array[] {
    return connection.received.slice(skip).filter((m) => m.type === "audio").map((m) => m.data as Uint8Array);
}

// The real one, also while a test fakes timers.
const realSetTimeout = globalThis.setTimeout;

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => realSetTimeout(resolve, ms));
}

/** Blocks the event loop, as a busy consumer would. */
function block(ms: number): void {
    const until = performance.now() + ms;
    while (performance.now() < until) {
        // busy
    }
}

async function until(condition: () => boolean, ms = 3000): Promise<void> {
    const deadline = performance.now() + ms;
    while (!condition()) {
        if (performance.now() > deadline) throw new Error("condition not met in time");
        await sleep(5);
    }
}

/** Timers and sockets of this process, to see that a session leaves none behind. */
function resources(): { timers: number; sockets: number } {
    const active = process.getActiveResourcesInfo();
    return {
        timers: active.filter((name) => name === "Timeout").length,
        sockets: active.filter((name) => name === "TCPSocketWrap").length,
    };
}

/** The resources once what earlier tests left closing has gone: unchanged for 300 ms. */
async function quietResources(): Promise<{ timers: number; sockets: number }> {
    let last = JSON.stringify(resources());
    let since = performance.now();
    const deadline = since + 3000;
    while (performance.now() - since < 300 && performance.now() < deadline) {
        await sleep(20);
        const now = JSON.stringify(resources());
        if (now !== last) {
            last = now;
            since = performance.now();
        }
    }
    return resources();
}

async function settlesTo(baseline: { timers: number; sockets: number }): Promise<void> {
    const within = () => resources().timers <= baseline.timers && resources().sockets <= baseline.sockets;
    await until(within, 3000).catch(() => {
        expect(resources()).toEqual(baseline);
    });
}

/** One example of every server event, with every field (AsyncAPI examples and the live session). */
const EVERY_EVENT: Message[] = [
    STARTED,
    { type: "audio", data: new Uint8Array([1, 0, 2, 0]) },
    {
        type: "turn.eager",
        eager_id: "e_01",
        turn_id: "t_01",
        text: "Can I get a burger meal",
        language: "en",
        audio_start_ms: null,
        audio_end_ms: null,
        agent: { reply_id: null, state: "idle", heard_text: "", basis: "aligned" },
    },
    { type: "turn.resumed", eager_id: "e_01" },
    {
        type: "turn.committed",
        turn_id: "t_01",
        text: "Can I get a burger meal",
        language: "en",
        audio_start_ms: null,
        audio_end_ms: null,
        kind: "turn",
        approved_eager_id: "e_01",
        lead_ms: 280,
        agent: { reply_id: "r-1-9f3a", state: "pending", heard_text: "", basis: "aligned" },
    },
    {
        type: "turn.dropped",
        turn_id: "t_02",
        reason: "echo",
        agent: { reply_id: "r-1-9f3a", state: "speaking", heard_text: "Got it", basis: "estimated" },
    },
    { type: "turn.backchannel", text: "mm-hmm", at_ms: 3120 },
    { type: "turn.interim", turn_id: "t_03", text: "and a", language: "en" },
    { type: "turn.speech_started", turn_id: "t_03", at_ms: 4000, audio_start_ms: null },
    { type: "turn.speech_ended", turn_id: "t_03" },
    { type: "reply.started", reply_id: "r-1-9f3a", at_ms: 1200 },
    { type: "reply.progress", reply_id: "r-1-9f3a", spoken_chars: 12, basis: "aligned" },
    {
        type: "reply.interrupted",
        reply_id: "r-1-9f3a",
        by: "caller",
        heard_text: "Got it, adding a burger meal.",
        basis: "aligned",
        final: true,
    },
    {
        type: "reply.done",
        reply_id: "r-1-9f3a",
        status: "interrupted",
        reason: "stopped_early",
        by: "caller",
        heard_text: "Got it, adding a burger meal.",
        unheard_text: " What drink would you like with that?",
        heard_chars: 30,
        basis: "aligned",
        audio_end_ms: 4120,
    },
    { type: "agent.speech", kind: "own", start_ms: 372, end_ms: 1115 },
    { type: "session.ending", in_s: 120 },
    { type: "error", code: "invalid_message", message: "unknown key", recoverable: true, lane: "caller" },
];

describe("duplex session start", () => {
    it("transcribed session start bytes are unchanged", async () => {
        const server = await serve(async (connection) => {
            await connection.next();
            connection.socket.close(1000);
        });
        await run(converse(server, new Source()));
        const turns = { eager: true, backchannel: false, interim: true, speech_started: true };
        await run(converse(server, new Source(), { ...PCM16, turns }));
        const frames = server.connections.map((c) => Buffer.from(c.frames[0]!).toString("hex"));
        expect(frames).toEqual([
            "82a474797065ad73657373696f6e2e7374617274a5617564696f82a8656e636f64696e67a970636d5f7331366c65ab73616d706c655f72617465cd3e80",
            "83a474797065ad73657373696f6e2e7374617274a5617564696f82a8656e636f64696e67a970636d5f7331366c65ab73616d706c655f72617465cd3e80" +
                "a57475726e7384a56561676572c3ab6261636b6368616e6e656cc2a7696e746572696dc3ae7370656563685f73746172746564c3",
        ]);
    });

    it("session start sends transcription and eagerness", async () => {
        const server = await serve(async (connection) => {
            await connection.next();
            connection.socket.close(1000);
        });
        const turns = { transcription: false, eagerness: "low", eager: true } satisfies DuplexRequest["turns"];
        await run(converse(server, new Source(), { ...PCM16, turns }));
        await run(converse(server, new Source(), { ...PCM16, turns: { eager: true } }));
        expect(server.connections.map((c) => c.received[0]!.turns)).toStrictEqual([turns, { eager: true }]);
    });

    it("session start is the first frame with only given fields", async () => {
        const starts: Message[] = [];
        const server = await serve(async (connection) => {
            starts.push((await connection.next())!);
            connection.socket.close(1000);
        });

        // The least a request can say: the audio format alone.
        await run(converse(server, new Source(), PCM16));
        // Every field.
        const full: DuplexRequest = {
            audio: { encoding: "mulaw", sample_rate: 8000, output_sample_rate: 24000, noise_cancellation: true },
            voice: { reference_id: "1c8ce946e6c847e6a3b32a88cce2a1e4" },
            language: "de",
            keyterms: ["Fish Audio", "小鱼"],
            turns: { eager: true, backchannel: false, interim: true, speech_started: true },
            own_speech: "quiet",
            backchannel: { strength: 3 },
            playback: { delay_ms: 260 },
            session_ending: true,
        };
        await run(converse(server, new Source(), full));
        // Nested objects with nothing to send, and fields that are not in the protocol.
        await run(
            converse(server, new Source(), {
                audio: { encoding: "pcm_s16le", sample_rate: 24000, extra: 1 },
                keyterms: [],
                turns: {},
                backchannel: {},
                playback: { delay_ms: undefined },
                model: "live-3",
            } as unknown as DuplexRequest),
        );

        expect(starts[0]).toEqual({ type: "session.start", audio: { encoding: "pcm_s16le", sample_rate: 16000 } });
        expect(starts[1]).toEqual({ type: "session.start", ...full });
        expect(starts[2]).toEqual({ type: "session.start", audio: { encoding: "pcm_s16le", sample_rate: 24000 } });
        expect(Object.keys(starts[0]!)[0]).toBe("type");

        // No model header; a model among the client's or the call's extra headers is dropped.
        await run(
            converse(server, new Source(), PCM16, { headers: { Model: "live-4", "X-Extra": "1" } }, {
                headers: { model: "live-5" },
            }),
        );
        const connection = server.connections[3]!;
        expect(server.connections.every((c) => c.headerValues("model").length === 0)).toBe(true);
        expect(connection.headerValues("authorization")).toEqual(["Bearer test-key"]);
        expect(connection.headerValues("x-extra")).toEqual(["1"]);
        expect(connection.url).toBe("/v1/duplex/converse");
    });

    it("listed values are checked only in python", async () => {
        // TypeScript checks no values: mulaw at 16000 is sent as given, and the server decides.
        const server = await serve(async (connection) => {
            await connection.next();
            connection.socket.close(1000);
        });
        await run(converse(server, new Source(), { audio: { encoding: "mulaw", sample_rate: 16000 }, language: "xx" } as unknown as DuplexRequest));
        expect(server.connections[0]!.received[0]).toEqual({
            type: "session.start",
            audio: { encoding: "mulaw", sample_rate: 16000 },
            language: "xx",
        });

        const turns = { eagerness: "medium" };
        await run(converse(server, new Source(), { ...PCM16, turns } as unknown as DuplexRequest));
        expect(server.connections[1]!.received[0]!.turns).toEqual(turns);
    });

    it("close before session started is an error", async () => {
        for (const code of [1000, 4400]) {
            const server = await serve(async (connection) => {
                await connection.next();
                connection.socket.close(code);
            });
            const { events, error } = await run(converse(server, new Source()));
            expect(events).toEqual([]);
            expect(error).toBeInstanceOf(DuplexError);
            expect(error).toMatchObject({ closeCode: code, code: undefined });
        }

        // The caller's own close or cancellation before it: no error.
        const slow = await serve(async (connection) => {
            await connection.next();
        });
        const closed = converse(slow, new Source());
        const reading = run(closed);
        await until(() => slow.connections[0]?.received.length === 1);
        await closed.close();
        expect((await reading).error).toBeUndefined();

        const controller = new AbortController();
        const reason = new Error("stop");
        const cancelled = run(converse(slow, new Source(), PCM16, { abortSignal: controller.signal }));
        await until(() => slow.connections[1]?.received.length === 1);
        controller.abort(reason);
        expect((await cancelled).error).toBe(reason);
        expect((await cancelled).error).not.toBeInstanceOf(DuplexError);
    });

    it("missing audio format is refused before connecting", async () => {
        const server = await serve(() => {});
        for (const request of [
            { audio: { sample_rate: 16000 } },
            { audio: { encoding: "pcm_s16le" } },
            { audio: {} },
            {},
        ]) {
            const source = new Source();
            const { events, error } = await run(converse(server, source, request as DuplexRequest));
            expect(events).toEqual([]);
            expect(error).toBeInstanceOf(DuplexError);
            expect((error as DuplexError).message).toMatch(/audio\.encoding and audio\.sample_rate/);
            expect(source.reads).toBe(0);
        }
        await sleep(50);
        expect(server.connections).toHaveLength(0);
    });

    it("no audio before session started", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => (release = resolve));
        const server = await serve(async (connection) => {
            await connection.next();
            await released;
            connection.send(STARTED);
        });
        const source = new Source();
        source.push(new Uint8Array(640));
        const stream = converse(server, source);
        const connection = await server.connection();
        await until(() => connection.received.length === 1);
        await sleep(100);
        expect(source.reads).toBe(0);
        expect(connection.received.map((m) => m.type)).toEqual(["session.start"]);

        release();
        await until(() => connection.received.length === 2);
        expect(connection.received.map((m) => m.type)).toEqual(["session.start", "audio"]);
        await stream.close();
    });

    it("a fatal error before session started is not replaced by the start timeout", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const server = await serve(async (connection) => {
            await connection.next();
        });
        const result = run(converse(server, new Source()));
        const connection = await server.connection();
        await until(() => connection.received.length === 1);
        await vi.advanceTimersByTimeAsync(27_500);
        connection.send({ type: "error", code: "invalid_session_start", message: "bad", recoverable: false });
        await until(() => false, 100).catch(() => {});
        await vi.advanceTimersByTimeAsync(3000);
        connection.socket.close(4400);
        const { error } = await result;
        expect(error).toMatchObject({ code: "invalid_session_start", closeCode: 4400 });
    });

    it("session started timeout", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const server = await serve(async (connection) => {
            await connection.next();
        });
        const source = new Source();
        const baseline = await quietResources();
        const stream = converse(server, source);
        const result = run(stream);
        const connection = await server.connection();
        await until(() => connection.received.length === 1);
        await vi.advanceTimersByTimeAsync(29_999);
        expect(connection.socket.readyState).toBe(1);
        await vi.advanceTimersByTimeAsync(1);
        const { events, error } = await result;
        expect(events).toEqual([]);
        expect(error).toBeInstanceOf(DuplexError);
        expect(error).toMatchObject({ code: undefined, closeCode: undefined });
        expect((error as Error).message).toMatch(/session\.started did not arrive within 30 s/);
        expect(await connection.closed).toBe(1000);
        vi.useRealTimers();
        expect(source.reads).toBe(0);
        await settlesTo(baseline);
    });
});

describe("duplex sending", () => {
    it("audio is bin one map per chunk", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
        });
        const first = new Uint8Array(640).fill(7);
        const buffer = new Uint8Array([1, 2, 3, 4, 5, 6]).buffer;
        const view = new Uint16Array(new Uint8Array([9, 9, 1, 2, 3, 4, 9, 9]).buffer, 2, 2);
        const stream = converse(server, [first, new Uint8Array(0), buffer, view] as Uint8Array[], PCM16, {
            silenceFill: false,
        });
        await run(stream);
        const connection = server.connections[0]!;
        const frames = connection.frames.slice(1);
        expect(frames).toHaveLength(3);
        for (const frame of frames) {
            // One MessagePack map with two keys.
            expect(frame[0]).toBe(0x82);
        }
        expect(frames.map((frame) => decode(frame))).toEqual([
            { type: "audio", data: first },
            { type: "audio", data: new Uint8Array([1, 2, 3, 4, 5, 6]) },
            { type: "audio", data: new Uint8Array([1, 2, 3, 4]) },
        ]);
        // `bin`, not a string or an array: bin 16 for 640 bytes, bin 8 for the others.
        expect(Buffer.from(frames[0]!).includes(Buffer.from([0xc5, 0x02, 0x80]))).toBe(true);
        expect(Buffer.from(frames[1]!).includes(Buffer.from([0xc4, 0x06]))).toBe(true);
    });

    it("for only on the first frame of a reply id", async () => {
        const server = await serve(async (connection) => {
            await accept(connection, { limits: { max_text_bytes: 10 } });
        });
        const stream = converse(server, new Source());
        await stream.next();
        await stream.replyText("r1", "One. ", { for: "e_01" });
        await stream.replyText("r1", "Two. ", { for: "e_01" });
        // A first frame refused locally does not count as the first.
        await expect(stream.replyText("r2", "far too long text", { for: "e_02" })).rejects.toBeInstanceOf(DuplexError);
        await stream.replyText("r2", "Three. ", { for: "e_02" });
        // A different `for` on a later frame, or one where the first frame had none: refused, nothing sent.
        await expect(stream.replyText("r2", "Four. ", { for: "e_03" })).rejects.toThrow(DuplexError);
        await stream.replyText("r3", "Five. ");
        await expect(stream.replyText("r3", "Six. ", { for: "e_04" })).rejects.toThrow(DuplexError);
        await stream.replyText("r2", "", { for: "e_02", last: true });
        const connection = server.connections[0]!;
        await until(() => connection.received.length === 6);
        expect(connection.received.slice(1)).toEqual([
            { type: "reply.text", reply_id: "r1", text: "One. ", for: "e_01" },
            { type: "reply.text", reply_id: "r1", text: "Two. " },
            { type: "reply.text", reply_id: "r2", text: "Three. ", for: "e_02" },
            { type: "reply.text", reply_id: "r3", text: "Five. " },
            { type: "reply.text", reply_id: "r2", text: "", last: true },
        ]);
        await stream.close();
    });

    it("set keyterms replaces and clears", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
        });
        const stream = converse(server, new Source(), { ...PCM16, keyterms: ["Fish Audio"] }, { silenceFill: false });
        await stream.next();
        await stream.setKeyterms(["小鱼", "New York"]);
        await stream.setKeyterms([]);
        const connection = server.connections[0]!;
        await until(() => connection.received.length === 3);
        expect(connection.received.slice(1)).toStrictEqual([
            { type: "session.keyterms", keyterms: ["小鱼", "New York"] },
            { type: "session.keyterms", keyterms: [] },
        ]);
        await stream.close();
    });

    it("flush and last only when true", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
        });
        const stream = converse(server, new Source());
        await stream.next();
        await stream.replyText("r1", "a", { flush: false, last: false });
        await stream.replyText("r1", "b", { flush: true });
        await stream.replyText("r1", "c", { last: true, flush: true });
        await stream.cancelReply("r1");
        await stream.pauseListening();
        await stream.resumeListening();
        const connection = server.connections[0]!;
        await until(() => connection.received.length === 7);
        expect(connection.received.slice(1)).toEqual([
            { type: "reply.text", reply_id: "r1", text: "a" },
            { type: "reply.text", reply_id: "r1", text: "b", flush: true },
            { type: "reply.text", reply_id: "r1", text: "c", flush: true, last: true },
            { type: "reply.cancel", reply_id: "r1" },
            { type: "listen.pause" },
            { type: "listen.resume" },
        ]);
        await stream.close();
    });

    it("oversize reply text is refused and the session goes on", async () => {
        const server = await serve(async (connection) => {
            await accept(connection, connection === server.connections[0] ? { limits: { max_text_bytes: 6 } } : { limits: {} });
        });
        // The limit from session.started, counted in UTF-8 bytes: "été" is 5 bytes.
        const limited = converse(server, new Source());
        await limited.next();
        await expect(limited.replyText("r1", "étés!")).rejects.toThrow(/7 bytes in UTF-8; the session takes at most 6/);
        await limited.replyText("r1", "été!", { last: true });
        // The default, when the server leaves the limit out.
        const defaulted = converse(server, new Source());
        await defaulted.next();
        await expect(defaulted.replyText("r1", "x".repeat(4097))).rejects.toBeInstanceOf(DuplexError);
        await defaulted.replyText("r1", "x".repeat(4096), { last: true });

        await until(() => server.connections[1]?.received.length === 2);
        expect(server.connections[0]!.received.slice(1)).toEqual([
            { type: "reply.text", reply_id: "r1", text: "été!", last: true },
        ]);
        expect(server.connections[1]!.received[1]!.text).toHaveLength(4096);
        expect(server.connections[0]!.socket.readyState).toBe(1);
        await Promise.all([limited.close(), defaulted.close()]);
    });

    it("oversize audio chunk ends the session", async () => {
        const server = await serve(async (connection) => {
            await accept(connection, { limits: { max_message_bytes: 200 } });
        });
        const source = new Source();
        const stream = converse(server, source, PCM16, { silenceFill: false });
        const result = run(stream);
        source.push(new Uint8Array(100));
        source.push(new Uint8Array(300));
        const { events, error } = await result;
        expect(events.map((e) => e.type)).toEqual(["session.started"]);
        expect(error).toBeInstanceOf(DuplexError);
        expect(error).toMatchObject({ code: undefined, closeCode: undefined, sessionId: STARTED.session_id });
        expect((error as Error).message).toMatch(/at most 200/);
        const connection = server.connections[0]!;
        expect(await connection.closed).toBe(1000);
        expect(audioFrames(connection)).toEqual([new Uint8Array(100)]);
        expect(source.returns).toBe(1);
    });

    it("senders raise when the session is not open", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => (release = resolve));
        const server = await serve(async (connection) => {
            await connection.next();
            await released;
            connection.send(STARTED);
        });
        const stream = converse(server, new Source());
        const connection = await server.connection();
        await until(() => connection.received.length === 1);
        const senders = (s: DuplexStream) => [
            s.replyText("r1", "Hi."),
            s.cancelReply("r1"),
            s.setKeyterms([]),
            s.pauseListening(),
            s.resumeListening(),
        ];
        // Before session.started.
        for (const sent of senders(stream)) {
            await expect(sent).rejects.toThrow(DuplexError);
            await expect(sent).rejects.toThrow("The duplex session is not open.");
        }
        release();
        await stream.next();
        // After the end.
        await stream.close();
        for (const sent of senders(stream)) {
            await expect(sent).rejects.toThrow("The duplex session is not open.");
        }
        expect(connection.received.map((m) => m.type)).toEqual(["session.start"]);
    });
});

describe("duplex events", () => {
    it("every server event decodes into its type", async () => {
        const server = await serve(async (connection) => {
            await connection.next();
            for (const event of EVERY_EVENT) connection.send(event);
            connection.socket.close(1000);
        });
        const { events, error } = await run(converse(server, new Source()));
        expect(error).toBeUndefined();
        expect(events).toHaveLength(17);
        expect(new Set(events.map((e) => e.type)).size).toBe(17);
        const audio = events[1]!;
        expect(audio.type === "audio" && audio.data).toBeInstanceOf(Uint8Array);
        const plain = events.map((e) => (e.type === "audio" ? { ...e, data: new Uint8Array(e.data) } : e));
        expect(plain).toEqual(EVERY_EVENT.map((event, seq) => ({ seq, ...event })));
        for (const event of events) {
            if (event.type === "turn.eager" || event.type === "turn.committed") {
                expect(event.audio_start_ms).toBeNull();
                expect(event.audio_end_ms).toBeNull();
            } else if (event.type === "turn.speech_started") {
                expect(event.audio_start_ms).toBeNull();
            }
        }
    });

    it("audio only turn events decode", async () => {
        const sent = [
            { seq: 41, type: "turn.speech_started", turn_id: "t_01", at_ms: 2000, audio_start_ms: 1920 },
            {
                seq: 42,
                type: "turn.eager",
                eager_id: "e_01",
                turn_id: "t_01",
                text: null,
                language: null,
                audio_start_ms: 1920,
                audio_end_ms: 10720,
                agent: { reply_id: null, state: "idle", heard_text: "", basis: "aligned" },
            },
            {
                seq: 49,
                type: "turn.committed",
                turn_id: "t_01",
                text: null,
                language: null,
                audio_start_ms: 1920,
                audio_end_ms: 11200,
                kind: "turn",
                approved_eager_id: "e_01",
                lead_ms: 480,
                agent: { reply_id: "r-1-9f3a", state: "pending", heard_text: "", basis: "aligned" },
            },
            { seq: 50, type: "turn.backchannel", text: null, at_ms: 12000 },
        ] satisfies DuplexEvent[];
        const server = await serve(async (connection) => {
            await accept(connection);
            for (const event of sent) connection.send(event);
            connection.socket.close(1000);
        });
        const audioOnly: DuplexRequest = {
            ...PCM16,
            turns: { transcription: false, eager: true, backchannel: true, speech_started: true },
        };
        const { events, error } = await run(converse(server, new Source(), audioOnly, { silenceFill: false }));
        expect(error).toBeUndefined();
        expect(events.slice(1)).toStrictEqual(sent);
        for (const event of events) {
            if (event.type === "turn.eager" || event.type === "turn.committed") {
                expectTypeOf(event.text).toEqualTypeOf<string | null>();
                expectTypeOf(event.audio_start_ms).toEqualTypeOf<number | null | undefined>();
                expectTypeOf(event.audio_end_ms).toEqualTypeOf<number | null | undefined>();
            } else if (event.type === "turn.speech_started") {
                expectTypeOf(event.audio_start_ms).toEqualTypeOf<number | null | undefined>();
            } else if (event.type === "turn.backchannel") {
                expectTypeOf(event.text).toEqualTypeOf<string | null>();
            }
        }
    });

    it("omitted and null fields are none", async () => {
        const sent: Message[] = [
            { ...STARTED, limits: {} },
            {
                type: "turn.committed",
                turn_id: "t_01",
                text: "Hi",
                kind: "turn",
                approved_eager_id: null,
                agent: { reply_id: null, state: "idle", heard_text: "", basis: "aligned" },
            },
            { type: "turn.eager", eager_id: "e", turn_id: "t", text: "Hi", language: null, agent: { state: "idle", heard_text: "", basis: "aligned" } },
            {
                type: "reply.done",
                reply_id: "r1",
                status: "completed",
                reason: null,
                heard_text: "Hi.",
                unheard_text: "",
                heard_chars: 3,
                basis: "aligned",
                audio_end_ms: null,
            },
            { type: "error", code: "invalid_message", message: "m", recoverable: true },
            {
                type: "turn.committed",
                turn_id: "t_02",
                text: null,
                kind: "turn",
                audio_start_ms: null,
                audio_end_ms: null,
                agent: { state: "idle", heard_text: "", basis: "aligned" },
            },
        ];
        const server = await serve(async (connection) => {
            await connection.next();
            for (const event of sent) connection.send(event);
        });
        const stream = converse(server, new Source());
        const events: DuplexEvent[] = [];
        for await (const event of stream) {
            events.push(event);
            if (events.length === sent.length) break;
        }
        expect(events).toEqual(sent.map((event, seq) => ({ seq, ...event })));
        const [started, committed, eager, done, error] = events as [any, any, any, any, any];
        expect(started.limits.max_text_bytes).toBeUndefined();
        expect(committed.lead_ms).toBeUndefined();
        expect(committed.approved_eager_id).toBeNull();
        expect(committed.language).toBeUndefined();
        expect(committed.agent.reply_id).toBeNull();
        expect(eager.language).toBeNull();
        expect(eager.agent.reply_id).toBeUndefined();
        expect(done.reason).toBeNull();
        expect(done.by).toBeUndefined();
        expect(done.audio_end_ms).toBeNull();
        expect(error.lane).toBeUndefined();
        expect(committed.audio_start_ms).toBeUndefined();
        expect(committed.audio_end_ms).toBeUndefined();
        const turn = events[5]!;
        expect.assert(turn.type === "turn.committed");
        expect(turn.text).toBeNull();
        expect(turn.audio_start_ms).toBeNull();
        expect(turn.audio_end_ms).toBeNull();
    });

    it("unknown event type is yielded as unknown", async () => {
        const server = await serve(async (connection) => {
            await connection.next();
            connection.send(STARTED);
            connection.send({ type: "turn.something_new", x: 1, nested: { y: [1, 2] } });
            connection.send({ type: "session.ending", in_s: 30 });
            connection.socket.close(1000);
        });
        const { events, error } = await run(converse(server, new Source()));
        expect(error).toBeUndefined();
        expect(events).toEqual([
            { seq: 0, ...STARTED },
            {
                type: "unknown",
                seq: 1,
                wire_type: "turn.something_new",
                raw: { seq: 1, type: "turn.something_new", x: 1, nested: { y: [1, 2] } },
            },
            { seq: 2, type: "session.ending", in_s: 30 },
        ]);

        // Type level: `switch (event.type)` still narrows the known types.
        const handle = (event: DuplexEvent): string => {
            switch (event.type) {
                case "audio":
                    expectTypeOf(event).toEqualTypeOf<DuplexAudioEvent>();
                    return "audio";
                case "turn.committed":
                    if (event.text === null) return event.type;
                    expectTypeOf(event.text).toEqualTypeOf<string>();
                    return event.text;
                case "unknown":
                    expectTypeOf(event).toEqualTypeOf<DuplexUnknownEvent>();
                    return event.wire_type;
                default:
                    return event.type;
            }
        };
        expect(events.map(handle)).toEqual(["session.started", "turn.something_new", "session.ending"]);
    });

    it("text and non map frames are skipped", async () => {
        const server = await serve(async (connection) => {
            await connection.next();
            connection.send(STARTED);
            connection.socket.send("a text frame", { binary: false });
            connection.socket.send(encode([1, 2, 3]));
            connection.socket.send(encode(42));
            connection.socket.send(encode(new Uint8Array([1, 2])));
            connection.socket.send(encode({ no_type: true }));
            connection.socket.send(encode({ type: 7 }));
            connection.socket.send(new Uint8Array([0xc1]));
            connection.send({ type: "session.ending", in_s: 30 });
            connection.socket.close(1000);
        });
        const { events, error } = await run(converse(server, new Source()));
        expect(error).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(["session.started", "session.ending"]);
    });

    it("unknown fields", async () => {
        const server = await serve(async (connection) => {
            await accept(connection, { region: "us", limits: { ...STARTED.limits, max_tools: 4 } });
            connection.send({ type: "reply.started", reply_id: "r1", at_ms: 1, voice_ms: 20 });
            connection.socket.close(1000);
        });
        const { events } = await run(converse(server, new Source()));
        expect(events[0]).toMatchObject({ region: "us", limits: { max_tools: 4 } });
        expect(events[1]).toMatchObject({ type: "reply.started", voice_ms: 20 });
    });

    it("malformed known event", async () => {
        // TypeScript checks no field at runtime: a known event is yielded as it came,
        // and a malformed session.started does not break the session.
        const server = await serve(async (connection) => {
            await accept(connection, { session_id: 5, limits: "none", audio: null });
            connection.send({ type: "turn.eager", eager_id: 1, text: ["x"] });
            await connection.until("reply.text");
            connection.socket.close(1000);
        });
        const stream = converse(server, new Source());
        const started = await stream.next();
        expect(started.value).toMatchObject({ type: "session.started", limits: "none", audio: null });
        await expect(stream.replyText("r1", "x".repeat(4096))).resolves.toBeUndefined();
        const { events, error } = await run(stream);
        expect(error).toBeUndefined();
        expect(events).toEqual([{ seq: 1, type: "turn.eager", eager_id: 1, text: ["x"] }]);
    });
});

describe("duplex errors", () => {
    it("recoverable error is yielded", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
            connection.send({ type: "error", code: "invalid_message", message: "bad", recoverable: true });
            connection.send({ type: "session.ending", in_s: 30 });
            connection.socket.close(1000);
        });
        const { events, error } = await run(converse(server, new Source()));
        expect(error).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(["session.started", "error", "session.ending"]);
        expect(events[1]).toMatchObject({ code: "invalid_message", recoverable: true });
    });

    it("fatal error then close gives duplex error", async () => {
        // At the start.
        const atStart = await serve(async (connection) => {
            await connection.next();
            connection.send({
                type: "error",
                code: "invalid_session_start",
                message: "unknown key: noise_cancel",
                recoverable: false,
            });
            connection.socket.close(4400);
        });
        const start = await run(converse(atStart, new Source()));
        expect(start.events).toEqual([]);
        expect(start.error).toBeInstanceOf(DuplexError);
        expect(start.error).toMatchObject({
            code: "invalid_session_start",
            message: "unknown key: noise_cancel",
            recoverable: false,
            closeCode: 4400,
            sessionId: undefined,
        });

        // Mid-session: the events before the close are delivered, and the SDK stops sending.
        let afterFatal = 0;
        const midSession = await serve(async (connection) => {
            await accept(connection);
            await connection.until("audio");
            connection.send({ type: "error", code: "asr_failed", message: "ASR lost", recoverable: false });
            const mark = connection.received.length;
            // Within the 5 s wait, and later than a 1 s wait would allow.
            await sleep(1500);
            connection.send({ type: "reply.done", reply_id: "r1", status: "failed", heard_text: "", unheard_text: "Hi", heard_chars: 0, basis: "estimated" });
            await sleep(300);
            afterFatal = connection.received.length - mark;
            connection.socket.close(4500);
        });
        const source = new Source();
        source.push(new Uint8Array(640));
        const mid = await run(converse(midSession, source));
        expect(mid.events.map((e) => e.type)).toEqual(["session.started", "reply.done"]);
        expect(mid.error).toMatchObject({ code: "asr_failed", recoverable: false, closeCode: 4500, sessionId: STARTED.session_id });
        expect(afterFatal).toBe(0);
        expect(source.returns).toBe(1);

        // A fatal error event, then a close with 1000: still the error.
        const closesNormally = await serve(async (connection) => {
            await accept(connection);
            connection.send({ type: "error", code: "internal", message: "boom", recoverable: false });
            connection.socket.close(1000);
        });
        const normal = await run(converse(closesNormally, new Source()));
        expect(normal.error).toBeInstanceOf(DuplexError);
        expect(normal.error).toMatchObject({ code: "internal", recoverable: false, closeCode: 1000 });

        // The wait for the close runs out.
        const neverCloses = await serve(async (connection) => {
            await accept(connection);
            connection.send({ type: "error", code: "internal", message: "boom", recoverable: false });
        });
        const startedAt = performance.now();
        const never = await run(converse(neverCloses, new Source()));
        expect(never.error).toMatchObject({ code: "internal", closeCode: undefined });
        const waited = performance.now() - startedAt;
        expect(waited).toBeGreaterThan(4900);
        expect(waited).toBeLessThan(7000);
    }, 20_000);

    it("close codes", async () => {
        const codes = [1002, 4400, 1009, 1012, 4002, 4408, 4409, 4413, 4429, 4500, 4999];
        const server = await serve(async (connection) => {
            const start = await accept(connection);
            const code = start.language === "en" ? 1000 : codes[server.connections.indexOf(connection) - 1]!;
            connection.socket.close(code, code === 4409 ? "client too slow" : undefined);
        });
        const normal = await run(converse(server, new Source(), { ...PCM16, language: "en" }));
        expect(normal.error).toBeUndefined();
        for (const code of codes) {
            const { error } = await run(converse(server, new Source()));
            expect(error).toBeInstanceOf(DuplexError);
            expect(error).toMatchObject({ closeCode: code, code: undefined, recoverable: undefined });
            expect((error as Error).message).toBe(
                code === 4409 ? "client too slow" : `The connection closed unexpectedly (code ${code}).`,
            );
        }

    });

    it("a fatal error during shutdown does not extend the bounds", async () => {
        // The source ends, then a fatal error event arrives and the server never closes:
        // dropped 5 s after the source ended, not 5 s after the event.
        const source = new Source();
        const late = await serve(async (connection) => {
            await accept(connection);
            await connection.until("audio");
            connection.socket.pause();
            source.end();
            await sleep(1500);
            connection.send({ type: "error", code: "internal", message: "boom", recoverable: false });
        });
        source.push(new Uint8Array(640));
        const startedAt = performance.now();
        const { error } = await run(converse(late, source, PCM16, { silenceFill: false }));
        expect(error).toMatchObject({ code: "internal" });
        expect(performance.now() - startedAt).toBeLessThan(6000);

        // close() called by the source's own cleanup after a fatal error: 1 s, not 5 s.
        const unanswered = await serve(async (connection) => {
            await accept(connection);
            await connection.until("audio");
            connection.socket.pause();
            connection.send({ type: "error", code: "internal", message: "boom", recoverable: false });
        });
        let closedIn = 0;
        let stream!: DuplexStream;
        const cleanup = {
            [Symbol.asyncIterator]: () => {
                let sent = false;
                return {
                    next: async () => {
                        if (!sent) {
                            sent = true;
                            return { done: false as const, value: new Uint8Array(640) };
                        }
                        return new Promise<IteratorResult<Uint8Array>>(() => {});
                    },
                    return: async () => {
                        const at = performance.now();
                        await stream.close();
                        closedIn = performance.now() - at;
                        return { done: true as const, value: undefined };
                    },
                };
            },
        };
        stream = converse(unanswered, cleanup, PCM16, { silenceFill: false });
        await run(stream);
        await until(() => closedIn > 0, 8000);
        expect(closedIn).toBeLessThan(1500);
    }, 20_000);

    it("recoverable error before close is not the cause", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
            connection.send({ type: "error", code: "invalid_message", message: "bad", recoverable: true });
            connection.socket.close(4002);
        });
        const { events, error } = await run(converse(server, new Source()));
        expect(events.map((e) => e.type)).toEqual(["session.started", "error"]);
        expect(error).toBeInstanceOf(DuplexError);
        expect(error).toMatchObject({ closeCode: 4002, code: undefined, recoverable: undefined });
        expect((error as Error).message).toBe("The connection closed unexpectedly (code 4002).");
    });

    it("connection lost", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
            if (server.connections.indexOf(connection) === 1) {
                connection.send({ type: "error", code: "internal", message: "boom", recoverable: false });
            }
            await sleep(20);
            if (server.connections.indexOf(connection) === 2) {
                // A reset, as when the peer's host goes away.
                (connection.socket as unknown as { _socket: { resetAndDestroy(): void } })._socket.resetAndDestroy();
            } else {
                connection.socket.terminate();
            }
        });
        const lost = await run(converse(server, new Source()));
        expect(lost.error).toBeInstanceOf(DuplexError);
        expect(lost.error).toMatchObject({ closeCode: 1006, code: undefined });
        expect((lost.error as Error).cause).toBeInstanceOf(Error);
        const afterFatal = await run(converse(server, new Source()));
        expect(afterFatal.error).toMatchObject({ code: "internal", closeCode: 1006 });
        expect((afterFatal.error as Error).cause).toBeInstanceOf(Error);
        const reset = await run(converse(server, new Source()));
        expect(reset.error).toMatchObject({ closeCode: 1006 });
        expect((reset.error as Error).cause).toMatchObject({ code: "ECONNRESET" });
    });

    it("cannot connect gives a DuplexError with the cause and no close code", async () => {
        const closed = createServer();
        await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
        const { port } = closed.address() as AddressInfo;
        await new Promise<void>((resolve) => closed.close(() => resolve()));
        const { error } = await run(converse({ url: `http://127.0.0.1:${port}` }, new Source()));
        expect(error).toBeInstanceOf(DuplexError);
        expect(error).toMatchObject({ closeCode: undefined });
        expect((error as Error).cause).toBeInstanceOf(Error);

        // The connect timeout runs out: a server that accepts the connection and never answers.
        const accepted: Array<{ destroy(): void }> = [];
        const mute = createServer((socket) => void accepted.push(socket));
        rawServers.push(mute);
        await new Promise<void>((resolve) => mute.listen(0, "127.0.0.1", resolve));
        const timedOut = await run(
            converse({ url: `http://127.0.0.1:${(mute.address() as AddressInfo).port}` }, new Source(), PCM16, {
                timeoutInSeconds: 0.2,
            }),
        );
        for (const socket of accepted) socket.destroy();
        expect(timedOut.error).toBeInstanceOf(DuplexError);
        expect(timedOut.error).toMatchObject({ closeCode: undefined });
        expect((timedOut.error as Error).cause).toMatchObject({ name: "TimeoutError" });
    });

    it("refused handshake uses status classes", async () => {
        const cases = [
            [401, UnauthorizedError],
            [402, PaymentRequiredError],
            [403, ForbiddenError],
            [429, TooManyRequestsError],
        ] as const;
        for (const [status, type] of cases) {
            const server = await serve(() => {}, {
                refuse: { status, body: JSON.stringify({ message: "refused" }), headers: ["Retry-After: 7"] },
            });
            const { error } = await run(converse(server, new Source()));
            expect(error).toBeInstanceOf(type);
            expect(error).not.toBeInstanceOf(DuplexError);
            if (status === 429) expect((error as TooManyRequestsError).retryAfter).toBe(7);
        }
    });
});

describe("duplex ending", () => {
    it("end of source closes normally", async () => {
        const source = new Source();
        const server = await serve(async (connection) => {
            await accept(connection);
            await connection.until("audio");
            // Stop reading, so the client's close frame waits while these events go out.
            connection.socket.pause();
            source.end();
            await sleep(100);
            connection.send({ type: "reply.done", reply_id: "r1", status: "completed", heard_text: "Bye.", unheard_text: "", heard_chars: 4, basis: "aligned" });
            connection.socket.resume();
        });
        source.push(new Uint8Array(640));
        const { events, error } = await run(converse(server, source, PCM16));
        expect(error).toBeUndefined();
        expect(events.map((e) => e.type)).toEqual(["session.started", "reply.done"]);
        expect(await server.connections[0]!.closed).toBe(1000);

        // A server that never answers the close: dropped after the bound, still a normal end.
        const silent = await serve(async (connection) => {
            await accept(connection);
            connection.socket.pause();
        });
        const quiet = new Source();
        quiet.push(new Uint8Array(640));
        quiet.end();
        const startedAt = performance.now();
        expect((await run(converse(silent, quiet))).error).toBeUndefined();
        const waited = performance.now() - startedAt;
        expect(waited).toBeGreaterThan(4900);
        expect(waited).toBeLessThan(7000);
    }, 20_000);

    it("end of source with a full event buffer keeps the server's close code", async () => {
        const source = new Source();
        const server = await serve(async (connection) => {
            await accept(connection);
            await connection.until("audio");
            // More events than the buffer takes, while the consumer is not reading;
            // large enough to span many reads of the socket.
            const pad = "x".repeat(20_000);
            for (let i = 0; i < 300; i++) connection.send({ type: "session.ending", in_s: i, pad });
            connection.socket.close(4413);
        });
        source.push(new Uint8Array(640));
        const stream = converse(server, source, PCM16, { silenceFill: false });
        await stream.next();
        await sleep(300);
        source.end();
        // Still not reading, past the SDK's 5 s bound on the closing handshake.
        await sleep(5500);
        const { events, error } = await run(stream);
        expect(events).toHaveLength(300);
        expect(error).toBeInstanceOf(DuplexError);
        expect(error).toMatchObject({ closeCode: 4413 });
    }, 20_000);

    it("a close code that arrived is kept when the SDK cuts a slow close", async () => {
        const source = new Source();
        const server = await serve(async (connection) => {
            await accept(connection);
            await connection.until("audio");
            // A restart: the server's close frame goes out, then it reads nothing more,
            // so the transport does not finish closing.
            connection.socket.close(1012);
            connection.socket.pause();
            await sleep(100);
            source.end();
        });
        source.push(new Uint8Array(640));
        const { error } = await run(converse(server, source, PCM16, { silenceFill: false }));
        expect(error).toBeInstanceOf(DuplexError);
        expect(error).toMatchObject({ closeCode: 1012 });
    }, 20_000);

    it("close drops unread events", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
            for (let i = 0; i < 5; i++) connection.send({ type: "session.ending", in_s: i });
        });
        const stream = converse(server, new Source());
        await stream.next();
        await sleep(100);
        await stream.close();
        await expect(stream.next()).resolves.toEqual({ done: true, value: undefined });

        // A read that is pending when close() is called ends without an error.
        const quiet = await serve(async (connection) => {
            await accept(connection);
        });
        const waiting = converse(quiet, new Source());
        await waiting.next();
        const pending = waiting.next();
        await waiting.close();
        await expect(pending).resolves.toEqual({ done: true, value: undefined });

        // A server that never answers the close: close() returns after at most 1 s.
        const deaf = await serve(async (connection) => {
            await accept(connection);
            connection.socket.pause();
        });
        const unanswered = converse(deaf, new Source());
        await unanswered.next();
        const startedAt = performance.now();
        await unanswered.close();
        expect(performance.now() - startedAt).toBeLessThan(1500);

        // Also while the SDK waits up to 5 s for the close after the source ended.
        const ended = new Source();
        const ending = converse(deaf, ended);
        await ending.next();
        ended.end();
        await sleep(100);
        const closedAt = performance.now();
        await ending.close();
        expect(performance.now() - closedAt).toBeLessThan(1500);
    });

    it("leaving the loop closes", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
            await connection.until("audio");
            connection.send({ type: "session.ending", in_s: 30 });
        });
        const source = new Source();
        source.push(new Uint8Array(640));
        const baseline = await quietResources();
        for await (const event of converse(server, source)) {
            if (event.type === "session.ending") break;
        }
        expect(await server.connections[0]!.closed).toBe(1000);
        expect(source.returns).toBe(1);
        await settlesTo(baseline);
    });

    it("close concurrently and twice", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
        });
        const stream = converse(server, new Source());
        await stream.next();
        const senders = Array.from({ length: 20 }, (_, i) =>
            (async () => {
                await sleep(i);
                await stream.replyText(`r${i}`, "Hello. ");
            })().then(
                () => "sent",
                (error: unknown) => (error instanceof DuplexError ? "refused" : error),
            ),
        );
        await sleep(5);
        await Promise.all([stream.close(), stream.close(), (async () => stream.close())()]);
        const outcomes = await Promise.all(senders);
        expect(outcomes.every((outcome) => outcome === "sent" || outcome === "refused")).toBe(true);
        expect(outcomes).toContain("refused");
        await stream.close();
        await expect(stream.next()).resolves.toEqual({ done: true, value: undefined });
    });

    it("close returns when the server stops reading", async () => {
        // On session.start: the server never reads anything.
        const never = await serve((connection) => connection.socket.pause());
        const first = converse(never, new Source());
        await never.connection();
        let startedAt = performance.now();
        await first.close();
        expect(performance.now() - startedAt).toBeLessThan(2500);

        // On audio: the server stops reading while large audio frames are being written.
        const stalls = await serve(async (connection) => {
            await accept(connection, { limits: { max_message_bytes: 2_000_000 } });
            connection.socket.pause();
        });
        let reads = 0;
        const flood = {
            [Symbol.iterator]: () => ({
                next: () => {
                    reads++;
                    return { done: false as const, value: new Uint8Array(1_000_000) };
                },
                return: () => ({ done: true as const, value: undefined }),
            }),
        };
        const second = converse(stalls, flood, PCM16, { silenceFill: false });
        await second.next();
        await until(() => reads >= 1);
        await sleep(200);
        const stalledAt = reads;
        await sleep(100);
        expect(reads).toBe(stalledAt);
        startedAt = performance.now();
        await second.close();
        expect(performance.now() - startedAt).toBeLessThan(2500);

        // On the close frame: the source ends and the server never reads the close.
        const deaf = await serve(async (connection) => {
            await accept(connection);
            connection.socket.pause();
        });
        startedAt = performance.now();
        expect((await run(converse(deaf, [new Uint8Array(640)]))).error).toBeUndefined();
        expect(performance.now() - startedAt).toBeLessThan(6500);

        // On the server's own close: it sends its close frame and never reads the answer.
        const closes = await serve(async (connection) => {
            await accept(connection);
            connection.socket.close(1012);
            connection.socket.pause();
        });
        const closing = converse(closes, new Source());
        await closing.next();
        await sleep(50);
        startedAt = performance.now();
        await closing.close();
        expect(performance.now() - startedAt).toBeLessThan(2500);
    }, 20_000);

    it("close stops the source, which is not read again", async () => {
        // The server stops reading, so a write of the source's audio is pending when
        // close() is called, and reads again after it, so that write then completes.
        let resumeReading!: () => void;
        const resumed = new Promise<void>((resolve) => (resumeReading = resolve));
        const server = await serve(async (connection) => {
            await accept(connection, { limits: { max_message_bytes: 2_000_000 } });
            connection.socket.pause();
            await resumed;
            connection.socket.resume();
        });
        const calls: string[] = [];
        const source = {
            [Symbol.asyncIterator]: () => ({
                next: async () => {
                    calls.push("next");
                    return { done: false as const, value: new Uint8Array(1_000_000) };
                },
                return: async () => {
                    calls.push("return");
                    return { done: true as const, value: undefined };
                },
            }),
        };
        const stream = converse(server, source, PCM16, { silenceFill: false });
        await stream.next();
        await until(() => calls.length >= 1);
        await sleep(200);
        const closed = stream.close();
        await sleep(20);
        resumeReading();
        await closed;
        await sleep(100);
        expect(calls.at(-1)).toBe("return");
        expect(calls.filter((call) => call === "return")).toHaveLength(1);
    });

    it("cancel at each stage", async () => {
        const reason = new Error("stop");
        const baseline = await quietResources();

        // Before connect.
        const server = await serve(async (connection) => {
            await accept(connection);
        });
        const aborted = new AbortController();
        aborted.abort(reason);
        const before = await run(converse(server, new Source(), PCM16, { abortSignal: aborted.signal }));
        expect(before.error).toBe(reason);
        await sleep(50);
        expect(server.connections).toHaveLength(0);

        // During the handshake: a server that accepts the connection and never answers.
        const muted: Array<{ destroy(): void }> = [];
        const mute = createServer((socket) => void muted.push(socket));
        rawServers.push(mute);
        await new Promise<void>((resolve) => mute.listen(0, "127.0.0.1", resolve));
        const handshake = new AbortController();
        const pendingHandshake = run(
            converse({ url: `http://127.0.0.1:${(mute.address() as AddressInfo).port}` }, new Source(), PCM16, {
                abortSignal: handshake.signal,
            }),
        );
        await sleep(100);
        handshake.abort(reason);
        expect((await pendingHandshake).error).toBe(reason);

        // While waiting for session.started.
        const slow = await serve(async (connection) => {
            await connection.next();
        });
        const waiting = new AbortController();
        const pendingStart = run(converse(slow, new Source(), PCM16, { abortSignal: waiting.signal }));
        const slowConnection = await slow.connection();
        await until(() => slowConnection.received.length === 1);
        waiting.abort(reason);
        expect((await pendingStart).error).toBe(reason);

        // On the first write: as soon as the server has the connection.
        const firstWrite = new AbortController();
        const writes = await serve(() => firstWrite.abort(reason));
        const source = new Source();
        expect((await run(converse(writes, source, PCM16, { abortSignal: firstWrite.signal }))).error).toBe(reason);

        // Mid-stream.
        const midStream = new AbortController();
        const flowing = await serve(async (connection) => {
            await accept(connection);
            connection.send({ type: "session.ending", in_s: 30 });
        });
        const mid = converse(flowing, new Source(), PCM16, { abortSignal: midStream.signal });
        const events: DuplexEvent[] = [];
        let error: unknown;
        try {
            for await (const event of mid) {
                events.push(event);
                if (event.type === "session.ending") midStream.abort(reason);
            }
        } catch (thrown) {
            error = thrown;
        }
        expect(error).toBe(reason);
        expect(events.map((e) => e.type)).toEqual(["session.started", "session.ending"]);

        // An earlier listener of the signal stops its propagation.
        const stopped = new AbortController();
        stopped.signal.addEventListener("abort", (event) => event.stopImmediatePropagation());
        const shielded = await serve(async (connection) => {
            await accept(connection);
        });
        const shieldedSource = new Source();
        const pendingShielded = run(converse(shielded, shieldedSource, PCM16, { abortSignal: stopped.signal }));
        await until(() => shielded.connections[0]?.received.length === 1);
        await sleep(50);
        stopped.abort(reason);
        expect((await pendingShielded).error).toBe(reason);
        expect(shieldedSource.returns).toBe(1);

        // After a normal end: nothing changes.
        const after = new AbortController();
        const ends = await serve(async (connection) => {
            await accept(connection);
            connection.socket.close(1000);
        });
        const finished = converse(ends, new Source(), PCM16, { abortSignal: after.signal });
        expect((await run(finished)).error).toBeUndefined();
        after.abort(reason);
        await expect(finished.next()).resolves.toEqual({ done: true, value: undefined });

        for (const signal of [aborted, handshake, waiting, firstWrite, midStream, after].map((c) => c.signal)) {
            expect(getEventListeners(signal, "abort")).toHaveLength(0);
        }
        // The test's own server keeps its side of the handshake connection; the SDK's side is closed.
        for (const socket of muted) socket.destroy();
        mute.close();
        await Promise.all(servers.splice(0).map((s) => s.close()));
        await settlesTo(baseline);
    });

    it("source of empty chunks does not block the session", async () => {
        let frames = 0;
        const server = await serve(async (connection) => {
            connection.socket.on("message", () => frames++);
            await accept(connection);
        });
        // A line that polls a buffer and gets nothing yet.
        let polls = 0;
        const polling = {
            [Symbol.iterator]: () => ({
                next: () => {
                    polls++;
                    return { done: false as const, value: new Uint8Array(0) };
                },
            }),
        };
        const controller = new AbortController();
        const reason = new Error("stop");
        const stream = converse(server, polling, PCM16, { abortSignal: controller.signal });
        await stream.next();
        const abortAt = performance.now();
        setTimeout(() => controller.abort(reason), 300);
        const { error } = await run(stream);
        expect(error).toBe(reason);
        expect(performance.now() - abortAt).toBeLessThan(500);
        expect(polls).toBeGreaterThan(10);
        // Silence fill went on meanwhile.
        expect(frames).toBeGreaterThan(1);
    });

    it("source that fails never ends or blocks", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
        });
        // Its error ends the session, and it is stopped exactly once.
        const failing = new Source();
        failing.push(new Uint8Array(640));
        const broken = new Error("microphone unplugged");
        const result = run(converse(server, failing, PCM16, { silenceFill: false }));
        await until(() => audioFrames(server.connections[0] ?? ({ received: [] } as never)).length === 1);
        failing.fail(broken);
        const { error } = await result;
        expect(error).toBe(broken);
        expect(await server.connections[0]!.closed).toBe(1000);
        expect(failing.returns).toBe(1);

        // A source that never ends is stopped on close, once.
        const endless = new Source();
        const stream = converse(server, endless);
        await stream.next();
        await until(() => endless.reads === 1);
        await stream.close();
        await stream.close();
        expect(endless.returns).toBe(1);
    });
});

describe("duplex silence fill", () => {
    /** Receive times (`performance.now()`) of the client's audio frames, with their sizes. */
    function recordAudio(connection: FakeConnection): Array<{ at: number; data: Uint8Array }> {
        const frames: Array<{ at: number; data: Uint8Array }> = [];
        connection.socket.on("message", (data) => {
            const message = decode(new Uint8Array(data as Buffer)) as Message;
            if (message.type === "audio") frames.push({ at: performance.now(), data: message.data });
        });
        return frames;
    }

    it("silence fill after 200 ms lag", async () => {
        const recorded: Array<Array<{ at: number; data: Uint8Array }>> = [];
        let sentStartedAt = 0;
        const server = await serve(async (connection) => {
            recorded.push(recordAudio(connection));
            const start = await connection.next();
            sentStartedAt = performance.now();
            // mulaw is served at 8 kHz, its only rate; the pcm_s16le session that asks for 8 kHz is served at 16 kHz.
            const rate = start!.audio.encoding === "mulaw" ? 8000 : 16000;
            connection.send({
                ...STARTED,
                audio: { encoding: start!.audio.encoding, sample_rate: rate, output_sample_rate: rate },
            });
        });

        // pcm_s16le at 16 kHz: 32 bytes per ms. The consumer blocks for 400 ms right after session.started.
        const pcm = converse(server, new Source());
        await pcm.next();
        block(400);
        await until(() => recorded[0]!.length >= 3);
        const pcmFrames = recorded[0]!.slice();
        await pcm.close();
        expect(pcmFrames[0]!.data.byteLength).toBe(100 * 32);
        let sum = 0;
        for (const { at, data } of pcmFrames) {
            expect(data.byteLength % (20 * 32)).toBe(0);
            expect(data.byteLength).toBeGreaterThanOrEqual(20 * 32);
            expect(data.byteLength).toBeLessThanOrEqual(100 * 32);
            expect(data.every((byte) => byte === 0)).toBe(true);
            sum += data.byteLength / 32;
            // A 20 ms frame goes out once the lag passes 200 ms: never more than real time minus 180 ms.
            expect(sum).toBeLessThanOrEqual(at - sentStartedAt - 180);
        }

        // mulaw at 8 kHz: 8 bytes per ms, and silence is 0xFF.
        const mulaw = converse(server, new Source(), { audio: { encoding: "mulaw", sample_rate: 8000 } });
        await mulaw.next();
        const mulawStartedAt = sentStartedAt;
        block(400);
        await until(() => recorded[1]!.length >= 3);
        const mulawFrames = recorded[1]!.slice();
        await mulaw.close();
        expect(mulawFrames[0]!.data.byteLength).toBe(100 * 8);
        let mulawMs = 0;
        for (const { at, data } of mulawFrames) {
            expect(data.byteLength % (20 * 8)).toBe(0);
            expect(data.every((byte) => byte === 0xff)).toBe(true);
            mulawMs += data.byteLength / 8;
            expect(mulawMs).toBeLessThanOrEqual(at - mulawStartedAt - 180);
        }

        // The negotiated rate: 16 kHz, not the 8 kHz asked for.
        const negotiated = converse(server, new Source(), { audio: { encoding: "pcm_s16le", sample_rate: 8000 } });
        await negotiated.next();
        await until(() => recorded[2]!.length >= 1);
        await negotiated.close();
        expect(recorded[2]![0]!.data.byteLength % (20 * 32)).toBe(0);

        // Never while the source keeps up: two seconds of audio at once are ahead of real time.
        const source = new Source();
        source.push(new Uint8Array(2000 * 32).fill(1));
        const ahead = converse(server, source);
        await ahead.next();
        await sleep(400);
        await ahead.close();
        expect(recorded[3]!.map((f) => f.data.byteLength)).toEqual([2000 * 32]);
    });

    it("silence fill off", async () => {
        let frames: Array<{ at: number; data: Uint8Array }> = [];
        const server = await serve(async (connection) => {
            frames = recordAudio(connection);
            await accept(connection);
        });
        const stream = converse(server, new Source(), PCM16, { silenceFill: false });
        await stream.next();
        block(300);
        await sleep(300);
        await stream.close();
        expect(frames).toEqual([]);
    });

    it("silence fill suspended while paused and rebased on resume", async () => {
        const server = await serve(async (connection) => {
            await accept(connection);
        });
        const source = new Source();
        const stream = converse(server, source);
        await stream.next();
        const connection = server.connections[0]!;
        const paused = stream.pauseListening();
        block(400);
        await paused;
        // The caller's audio is still forwarded while paused.
        source.push(new Uint8Array(640).fill(7));
        await sleep(200);
        const resumedAt = performance.now();
        await stream.resumeListening();
        const recorded: Array<{ at: number; ms: number }> = [];
        connection.socket.on("message", (data) => {
            const message = decode(new Uint8Array(data as Buffer)) as Message;
            if (message.type === "audio") recorded.push({ at: performance.now(), ms: message.data.byteLength / 32 });
        });
        await until(() => recorded.length >= 3);
        const afterResume = recorded.slice();

        // A resume while listening sets no new baseline: the lag built up meanwhile is still filled.
        block(400);
        await stream.resumeListening();
        const mark = recorded.length;
        await until(() => recorded.length > mark);
        expect(recorded[mark]!.ms).toBe(100);
        await stream.close();

        const received = connection.received;
        const pauseAt = received.findIndex((m) => m.type === "listen.pause");
        const resumeAt = received.findIndex((m) => m.type === "listen.resume");
        // Between the pause and the resume: the source's chunk, and no fill.
        expect(received.slice(pauseAt + 1, resumeAt)).toEqual([{ type: "audio", data: new Uint8Array(640).fill(7) }]);
        // After the resume, only what real time since then calls for: the pause is never filled.
        let sum = 0;
        for (const { at, ms } of afterResume) {
            sum += ms;
            expect(sum).toBeLessThanOrEqual(at - resumedAt - 180);
        }
    });
});

describe("duplex resources", () => {
    it("nothing left running", async () => {
        const baseline = await quietResources();
        const scenarios: Array<[string, (connection: FakeConnection) => Promise<void>, (stream: DuplexStream) => Promise<void>]> = [
            ["normal end", async (c) => { c.socket.close(1000); }, async (s) => void (await run(s))],
            ["close", async (c) => { c.send({ type: "session.ending", in_s: 1 }); }, async (s) => { await s.next(); await s.next(); await s.close(); }],
            ["leaving the loop", async (c) => { c.send({ type: "session.ending", in_s: 1 }); }, async (s) => { for await (const e of s) if (e.type === "session.ending") break; }],
            ["fatal error", async (c) => { c.send({ type: "error", code: "x", message: "x", recoverable: false }); c.socket.close(4500); }, async (s) => void (await run(s))],
            ["close code", async (c) => { c.socket.close(4413); }, async (s) => void (await run(s))],
            ["connection lost", async (c) => { c.socket.terminate(); }, async (s) => void (await run(s))],
        ];
        for (const [name, end, consume] of scenarios) {
            // The server ends the session once the source has been read.
            const server = await startRealtimeServer(async (connection) => {
                await accept(connection);
                await connection.until("audio");
                await end(connection);
            });
            const source = new Source();
            source.push(new Uint8Array(640));
            await consume(converse(server, source));
            await server.close();
            expect(source.returns, name).toBe(1);
            await settlesTo(baseline);
        }
    });
});

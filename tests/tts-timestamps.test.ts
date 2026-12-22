/// <reference types="node" />
// textToSpeech.streamWithTimestamps() and convertWithTimestamps() against a local
// HTTP server that answers as POST /v1/tts/stream/with-timestamp does: Server-Sent
// Events, one JSON object with a base64 audio chunk per `message` event.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { decode } from "@msgpack/msgpack";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
    BadRequestError,
    FishAudioClient,
    FishAudioConnectionError,
    FishAudioError,
    TTSStreamError,
    type TTSStreamErrorKind,
    type TTSTimestampEvent,
} from "../src/index.js";
import { serializeTtsRequest } from "../src/api/resources/textToSpeech/serialize.js";
import { SSEDecoder, TTSTimestampStream, parseTimestampEvent } from "../src/api/resources/textToSpeech/timestamps.js";
import type { RawResponse } from "../src/core/index.js";

interface Seen {
    method: string;
    url: string;
    headers: IncomingMessage["headers"];
    body: Buffer;
}
type Handler = (request: IncomingMessage, response: ServerResponse) => void;

let server: Server;
let baseUrl: string;
let seen: Seen[] = [];
let reply: Handler;
/** Responses the server closed, by the order they were opened in. */
let closed: Promise<void>[] = [];

beforeAll(async () => {
    server = createServer((request, response) => {
        closed.push(new Promise((resolve) => response.on("close", () => resolve())));
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", () => {
            seen.push({ method: request.method!, url: request.url!, headers: request.headers, body: Buffer.concat(chunks) });
            reply(request, response);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
    seen = [];
    closed = [];
});

function client(): FishAudioClient {
    return new FishAudioClient({ apiKey: "test-key", baseUrl, maxRetries: 0 });
}

const b64 = (text: string) => Buffer.from(text).toString("base64");

function event(fields: Record<string, unknown>): string {
    return `event: message\ndata: ${JSON.stringify(fields)}\n\n`;
}

const segs = (...words: [string, number, number][]) => words.map(([text, start, end]) => ({ text, start, end }));

/** Two text chunks; the second starts at 2 s. The first has two snapshots, the second one. */
const TWO_CHUNKS = [
    event({ audio_base64: b64("aa"), content: "Hello world.", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: 0 }),
    event({
        audio_base64: b64("bb"),
        content: "Hello world.",
        alignment: { segments: segs(["Hello", 0, 0.4]), audio_duration: 0.5 },
        chunk_seq: 0,
        chunk_audio_offset_sec: 0,
    }),
    event({
        audio_base64: b64("cc"),
        content: "Hello world.",
        alignment: { segments: segs(["Hello", 0, 0.4], ["world", 0.5, 1.9]), audio_duration: 2 },
        chunk_seq: 0,
        chunk_audio_offset_sec: 0,
    }),
    event({
        audio_base64: b64("dd"),
        content: "Bye.",
        alignment: { segments: segs(["Bye", 0.1, 0.6]), audio_duration: 0.8 },
        chunk_seq: 1,
        chunk_audio_offset_sec: 2,
    }),
];

/** Writes each frame on its own after `gap` ms, then ends, unless `end` is false. */
const sse =
    (frames: string[], { gap = 2, end = true, headers = {} as Record<string, string> } = {}): Handler =>
    (_q, r) => {
        r.writeHead(200, { "Content-Type": "text/event-stream", "X-Fish-Trace-Id": "trace-1", ...headers });
        r.flushHeaders();
        let i = 0;
        const next = () => {
            if (r.destroyed) {
                return;
            }
            if (i === frames.length) {
                if (end) {
                    r.end();
                }
                return;
            }
            r.write(frames[i++]);
            setTimeout(next, gap);
        };
        next();
    };

describe("the request", () => {
    it("is the POST /v1/tts request, to the timestamp path, asking for an event stream", async () => {
        reply = sse(TWO_CHUNKS);
        const request = { text: "Hello world. Bye.", reference_id: "voice-1", format: "opus" as const, latency: "balanced" as const };
        await client().textToSpeech.convertWithTimestamps(request, "s2.1-pro");
        const [sent] = seen;
        expect(sent!.method).toBe("POST");
        expect(sent!.url).toBe("/v1/tts/stream/with-timestamp");
        expect(sent!.headers.model).toBe("s2.1-pro");
        expect(sent!.headers.accept).toBe("text/event-stream");
        expect(sent!.headers["content-type"]).toBe("application/msgpack");
        expect(sent!.headers.authorization).toBe("Bearer test-key");
        expect(sent!.body).toEqual(Buffer.from(await serializeTtsRequest(request)));
        expect(decode(sent!.body)).toMatchObject({ text: "Hello world. Bye.", reference_id: "voice-1" });
    });

    it("uses s3-pro unless told otherwise", async () => {
        reply = sse(TWO_CHUNKS);
        await client().textToSpeech.convertWithTimestamps({ text: "Hi" });
        expect(seen[0]!.headers.model).toBe("s3-pro");
    });

    it("throws the status error from the call, before any stream", async () => {
        reply = (_q, r) => {
            r.writeHead(400, { "Content-Type": "application/json" });
            r.end(JSON.stringify({ message: "Reference not found", status: 400 }));
        };
        const call = client().textToSpeech.streamWithTimestamps({ text: "Hi", reference_id: "nope" });
        await expect(call).rejects.toBeInstanceOf(BadRequestError);
        await expect(call).rejects.toThrow("Reference not found");
    });
});

describe("the stream", () => {
    it("yields typed events as they arrive and keeps the timeline", async () => {
        reply = sse(TWO_CHUNKS);
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hello world. Bye." });
        expect(stream.rawResponse.headers.get("x-fish-trace-id")).toBe("trace-1");
        const seenSegments: string[][] = [];
        const audio: string[] = [];
        for await (const e of stream) {
            audio.push(Buffer.from(e.audio).toString());
            seenSegments.push(stream.segments.map((s) => s.text));
        }
        expect(audio).toEqual(["aa", "bb", "cc", "dd"]);
        // Each snapshot replaces the one before for its chunk, never appends to it.
        expect(seenSegments).toEqual([[], ["Hello"], ["Hello", "world"], ["Hello", "world", "Bye"]]);
        expect(stream.segments).toEqual(segs(["Hello", 0, 0.4], ["world", 0.5, 1.9], ["Bye", 2.1, 2.6]));
    });

    it("collect() returns the audio, the segments on the whole timeline and the duration", async () => {
        reply = sse(TWO_CHUNKS);
        const result = await client().textToSpeech.convertWithTimestamps({ text: "Hello world. Bye." });
        expect(Buffer.from(result.audio).toString()).toBe("aabbccdd");
        expect(result.segments.map((s) => [s.text, s.start, s.end])).toEqual([
            ["Hello", 0, 0.4],
            ["world", 0.5, 1.9],
            ["Bye", 2.1, 2.6],
        ]);
        expect(result.duration).toBe(2.8);
    });

    it("withRawResponse() gives the headers with the result", async () => {
        reply = sse(TWO_CHUNKS);
        const { data, rawResponse } = await client().textToSpeech.convertWithTimestamps({ text: "Hi" }).withRawResponse();
        expect(data.duration).toBe(2.8);
        expect(rawResponse.headers.get("x-fish-trace-id")).toBe("trace-1");
    });

    it("audio the API cannot time has no segments and no duration", async () => {
        reply = sse([event({ audio_base64: b64("aa"), content: "[sigh]", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: 0 })]);
        const result = await client().textToSpeech.convertWithTimestamps({ text: "[sigh]" });
        expect(Buffer.from(result.audio).toString()).toBe("aa");
        expect(result.segments).toEqual([]);
        expect(result.duration).toBeNull();
    });

    it("a last chunk without timings leaves the duration unknown, not that of an earlier chunk", async () => {
        reply = sse([
            TWO_CHUNKS[1]!,
            event({ audio_base64: b64("zz"), content: "[sigh]", alignment: null, chunk_seq: 1, chunk_audio_offset_sec: 0.5 }),
        ]);
        const result = await client().textToSpeech.convertWithTimestamps({ text: "Hello [sigh]" });
        expect(result.segments.map((s) => s.text)).toEqual(["Hello"]);
        expect(result.duration).toBeNull();
    });

    it("an empty audio event that only corrects timings is kept", async () => {
        reply = sse([
            TWO_CHUNKS[1]!,
            event({ audio_base64: "", content: "Hello", alignment: { segments: segs(["Hello", 0, 0.45]), audio_duration: 0.5 }, chunk_seq: 0, chunk_audio_offset_sec: 0 }),
        ]);
        const result = await client().textToSpeech.convertWithTimestamps({ text: "Hello" });
        expect(Buffer.from(result.audio).toString()).toBe("bb");
        expect(result.segments).toEqual(segs(["Hello", 0, 0.45]));
    });

    it("keeps fields the API adds and skips events of other names and comments", async () => {
        reply = sse([": keep-alive\n\n", "event: ping\ndata: {}\n\n", event({ audio_base64: b64("aa"), content: "x", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: 0, extra: 1 })]);
        const events: TTSTimestampEvent[] = [];
        for await (const e of await client().textToSpeech.streamWithTimestamps({ text: "x" })) {
            events.push(e);
        }
        expect(events).toHaveLength(1);
        expect(events[0]!.extra).toBe(1);
        expect(events[0]!).not.toHaveProperty("audio_base64");
    });

    it("collect() after iteration has started is refused", async () => {
        reply = sse(TWO_CHUNKS);
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        await stream.next();
        await expect(stream.collect()).rejects.toThrow("collect() must be called before iterating");
        await stream.close();
    });

    it("two next() calls at once get the events in order", async () => {
        reply = sse(TWO_CHUNKS);
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        const results = await Promise.all([stream.next(), stream.next(), stream.next(), stream.next(), stream.next()]);
        expect(results.map((r) => (r.done ? "done" : Buffer.from(r.value.audio).toString()))).toEqual(["aa", "bb", "cc", "dd", "done"]);
        expect(stream.segments.map((s) => s.text)).toEqual(["Hello", "world", "Bye"]);
    });

    it("an empty body is an empty result", async () => {
        reply = sse([]);
        const result = await client().textToSpeech.convertWithTimestamps({ text: "Hi" });
        expect(result).toEqual({ audio: new Uint8Array(0), segments: [], duration: null });
    });
});

describe("failures while streaming", () => {
    it("an error event throws a FishAudioError with the trace id, after the events before it", async () => {
        reply = sse([TWO_CHUNKS[0]!, "event: error\ndata: synthesis failed\n\n", TWO_CHUNKS[1]!], { end: false });
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        const audio: string[] = [];
        const error = await (async () => {
            try {
                for await (const e of stream) {
                    audio.push(Buffer.from(e.audio).toString());
                }
            } catch (err) {
                return err;
            }
        })();
        expect(audio).toEqual(["aa"]);
        expect(error).toBeInstanceOf(TTSStreamError);
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as TTSStreamError).kind).toBe("server_error");
        expect((error as Error).message).toBe("Text-to-speech stream failed: synthesis failed");
        expect((error as FishAudioError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
        expect((error as FishAudioError).traceId).toBe("trace-1");
        expect("errorCode" in (error as FishAudioError)).toBe(false);
        await closed[0];
    });

    it.each([
        ["data that is not JSON", "data: {not json\n\n"],
        ["JSON that is not an object", "data: [1]\n\n"],
        ["no audio", `data: ${JSON.stringify({ content: "x", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: 0 })}\n\n`],
        ["audio that is not base64", `data: ${JSON.stringify({ audio_base64: "%%%", chunk_seq: 0 })}\n\n`],
        ["a malformed alignment", `data: ${JSON.stringify({ audio_base64: "", alignment: { segments: "x" }, chunk_seq: 0 })}\n\n`],
        ["a segment without times", `data: ${JSON.stringify({ audio_base64: "", alignment: { segments: [{ text: "a" }], audio_duration: 1 }, chunk_seq: 0 })}\n\n`],
        ["a fractional chunk_seq", `data: ${JSON.stringify({ audio_base64: "", alignment: null, chunk_seq: 1.5 })}\n\n`],
        ["a null chunk_seq", `data: ${JSON.stringify({ audio_base64: "", alignment: null, chunk_seq: null })}\n\n`],
        ["a null offset", `data: ${JSON.stringify({ audio_base64: "", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: null })}\n\n`],
        ["a null content", `data: ${JSON.stringify({ audio_base64: "", content: null, alignment: null, chunk_seq: 0 })}\n\n`],
        ["base64 without padding", `data: ${JSON.stringify({ audio_base64: "QQ", chunk_seq: 0 })}\n\n`],
        ["an offset that is a string", `data: ${JSON.stringify({ audio_base64: "", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: "1" })}\n\n`],
    ])("an event with %s throws a malformed_event TTSStreamError and closes the connection", async (_name, frame) => {
        reply = sse([TWO_CHUNKS[0]!, frame, TWO_CHUNKS[1]!], { end: false });
        const error = await client().textToSpeech.convertWithTimestamps({ text: "Hi" }).catch((err: unknown) => err);
        expect(error).toBeInstanceOf(TTSStreamError);
        expect((error as TTSStreamError).kind).toBe("malformed_event");
        expect((error as Error).message).toMatch(/^Unexpected event in text-to-speech stream: /);
        expect((error as TTSStreamError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
        await closed[0];
    });

    it.each([
        ["inside a line", TWO_CHUNKS[1]!.slice(0, 40)],
        ["after data lines without the closing blank line", TWO_CHUNKS[1]!.slice(0, -1)],
        ["after an event line only", "event: message\n"],
        ["after an error event line only", "event: error\r\n"],
    ])("a stream that ends %s throws an incomplete TTSStreamError instead of returning part of the audio", async (_name, last) => {
        reply = sse([TWO_CHUNKS[0]!, last]);
        const error = await client().textToSpeech.convertWithTimestamps({ text: "Hi" }).catch((err: unknown) => err);
        expect(error).toBeInstanceOf(TTSStreamError);
        expect((error as TTSStreamError).kind).toBe("incomplete");
        expect((error as Error).message).toContain("ended in the middle of an event");
    });

    it("a connection that breaks throws FishAudioConnectionError that says the audio may be billed", async () => {
        reply = (q, r) => {
            sse([TWO_CHUNKS[0]!], { end: false })(q, r);
            setTimeout(() => r.socket?.destroy(), 30);
        };
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        const audio: string[] = [];
        const error = await (async () => {
            try {
                for await (const e of stream) {
                    audio.push(Buffer.from(e.audio).toString());
                }
            } catch (err) {
                return err;
            }
        })();
        expect(audio).toEqual(["aa"]);
        expect(error).toBeInstanceOf(FishAudioConnectionError);
        expect((error as FishAudioError).traceId).toBe("trace-1");
        expect((error as Error).message).toMatch(/^Connection lost while reading POST \/v1\/tts\/stream\/with-timestamp: /);
        expect((error as Error).message).toMatch(/The API may have generated the audio; sending it again is safe, but may bill it twice\.$/);
        expect((error as Error).cause).toBeDefined();
        expect((error as FishAudioConnectionError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
    });
});

describe("stopping the stream", () => {
    it("leaving the loop closes the connection", async () => {
        reply = sse(TWO_CHUNKS, { end: false });
        for await (const e of await client().textToSpeech.streamWithTimestamps({ text: "Hi" })) {
            expect(Buffer.from(e.audio).toString()).toBe("aa");
            break;
        }
        await closed[0];
    });

    it("close() while a read is waiting ends the iteration and closes the connection", async () => {
        reply = sse([TWO_CHUNKS[0]!], { end: false });
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        expect((await stream.next()).done).toBe(false);
        const waiting = stream.next();
        await new Promise((resolve) => setTimeout(resolve, 20));
        await stream.close();
        expect(await waiting).toEqual({ done: true, value: undefined });
        expect((await stream.next()).done).toBe(true);
        await stream.close();
        await closed[0];
    });

    it("close() before reading closes the connection", async () => {
        reply = sse(TWO_CHUNKS, { end: false });
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        await stream.close();
        expect((await stream.next()).done).toBe(true);
        await closed[0];
    });

    it("abortSignal stops a waiting read with its reason and closes the connection", async () => {
        reply = sse([TWO_CHUNKS[0]!], { end: false });
        const controller = new AbortController();
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", { abortSignal: controller.signal });
        expect((await stream.next()).done).toBe(false);
        const waiting = stream.next();
        const reason = new Error("listener hung up");
        setTimeout(() => controller.abort(reason), 20);
        await expect(waiting).rejects.toBe(reason);
        await closed[0];
    });

    it("an abortSignal that fires before the headers rejects the call", async () => {
        reply = () => {};
        const controller = new AbortController();
        const call = client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", { abortSignal: controller.signal });
        setTimeout(() => controller.abort(), 20);
        await expect(call).rejects.toThrow("The user aborted a request");
        await closed[0];
    });
});

describe("SSE framing", () => {
    const BODY = 'event: message\ndata: {"a":1}\n\ndata: line 1\ndata: line 2\n\nevent: error\ndata: x\n\n';
    const EXPECTED = [
        { event: "message", data: '{"a":1}' },
        { event: "message", data: "line 1\nline 2" },
        { event: "error", data: "x" },
    ];

    function decodeIn(parts: Uint8Array[]) {
        const decoder = new SSEDecoder();
        return parts.flatMap((part) => decoder.feed(part));
    }

    it("an event split across any byte boundaries decodes the same", () => {
        const bytes = new TextEncoder().encode(BODY);
        for (let i = 0; i <= bytes.length; i++) {
            expect(decodeIn([bytes.slice(0, i), bytes.slice(i)])).toEqual(EXPECTED);
        }
        expect(decodeIn([...bytes].map((b) => new Uint8Array([b])))).toEqual(EXPECTED);
    });

    it.each(["\r\n", "\r", "\n"])("every line ending %j at every chunk boundary", (newline) => {
        const bytes = new TextEncoder().encode(BODY.replaceAll("\n", newline));
        for (let i = 0; i <= bytes.length; i++) {
            expect(decodeIn([bytes.slice(0, i), bytes.slice(i)])).toEqual(EXPECTED);
        }
    });

    it("a CR-terminated event is dispatched without waiting for more bytes", () => {
        expect(new SSEDecoder().feed(new TextEncoder().encode("data: x\r\r"))).toEqual([{ event: "message", data: "x" }]);
    });

    it("a multi-byte character split across chunks stays whole", () => {
        const bytes = new TextEncoder().encode("data: 你好\n\n");
        expect(decodeIn([bytes.slice(0, 8), bytes.slice(8)])).toEqual([{ event: "message", data: "你好" }]);
    });

    it("one leading UTF-8 BOM is ignored; fields without a colon, comments and unknown fields are handled", () => {
        const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(": hi\nid: 1\nretry: 5\ndata\n\ndata:no space\n\n")]);
        expect(decodeIn([bytes])).toEqual([
            { event: "message", data: "" },
            { event: "message", data: "no space" },
        ]);
    });

    it("an event without data is not dispatched", () => {
        expect(decodeIn([new TextEncoder().encode("event: ping\n\n")])).toEqual([]);
    });

    it("a CRLF split from its LF, then a blank LF line, dispatches the event", () => {
        const enc = new TextEncoder();
        expect(decodeIn([enc.encode('data: {"audio_base64":"QQ=="}\r'), enc.encode("\n"), enc.encode("\n")])).toEqual([
            { event: "message", data: '{"audio_base64":"QQ=="}' },
        ]);
    });

    it("mixed line endings decode the same when fed byte by byte", () => {
        const body = "event: message\r\ndata: a\r\r\ndata: b\n\r\nevent: error\rdata: x\n\ndata: y\r\n\n";
        const want = [
            { event: "message", data: "a" },
            { event: "message", data: "b" },
            { event: "error", data: "x" },
            { event: "message", data: "y" },
        ];
        const bytes = new TextEncoder().encode(body);
        expect(decodeIn([...bytes].map((b) => new Uint8Array([b])))).toEqual(want);
        for (let i = 0; i <= bytes.length; i++) {
            for (let j = i; j <= bytes.length; j += 3) {
                expect(decodeIn([bytes.slice(0, i), bytes.slice(i, j), bytes.slice(j)])).toEqual(want);
            }
        }
    });

    it("a 16 MiB event decodes in linear time, in 4 KiB reads", () => {
        // A decoder that rescans the unfinished line on every read needs many seconds for this.
        const audio = "A".repeat(16 * 1024 * 1024);
        const bytes = new TextEncoder().encode(`data: {"audio_base64":"${audio}"}\n\n`);
        const started = performance.now();
        const decoder = new SSEDecoder();
        const events: { event: string; data: string }[] = [];
        for (let i = 0; i < bytes.length; i += 4096) {
            events.push(...decoder.feed(bytes.subarray(i, i + 4096)));
        }
        expect(events).toHaveLength(1);
        expect(parseTimestampEvent(events[0]!.data).audio.byteLength).toBe(12 * 1024 * 1024);
        expect(performance.now() - started).toBeLessThan(3000);
    });

    it("missing optional fields read as the Python SDK reads them", () => {
        expect(parseTimestampEvent(JSON.stringify({ audio_base64: "" }))).toEqual({
            audio: new Uint8Array(0),
            content: "",
            alignment: null,
            chunk_seq: 0,
            chunk_audio_offset_sec: 0,
        });
    });
});

/** All frames in one write, then the response stays open. */
const oneWrite =
    (frames: string[]): Handler =>
    (_q, r) => {
        r.writeHead(200, { "Content-Type": "text/event-stream", "X-Fish-Trace-Id": "trace-1" });
        r.write(frames.join(""));
    };

describe("nothing arrives after close or abort", () => {
    it("after close(), events the SDK already received are not delivered", async () => {
        reply = oneWrite(TWO_CHUNKS);
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        expect((await stream.next()).done).toBe(false);
        await stream.close();
        expect(await stream.next()).toEqual({ done: true, value: undefined });
        await closed[0];
    });

    it("after an abort, received events are not delivered: the next read throws the reason", async () => {
        reply = oneWrite(TWO_CHUNKS);
        const controller = new AbortController();
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", { abortSignal: controller.signal });
        expect((await stream.next()).done).toBe(false);
        const reason = new Error("stop");
        controller.abort(reason);
        await expect(stream.next()).rejects.toBe(reason);
        expect((await stream.next()).done).toBe(true);
        await closed[0];
    });
});

describe("collect() is the only reader and never returns part of the audio", () => {
    it("close() while collect() waits makes it throw a closed TTSStreamError", async () => {
        reply = sse([TWO_CHUNKS[0]!], { end: false });
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        const collecting = stream.collect().catch((err: unknown) => err);
        await new Promise((resolve) => setTimeout(resolve, 30));
        await stream.close();
        const error = await collecting;
        expect(error).toBeInstanceOf(TTSStreamError);
        expect((error as TTSStreamError).kind satisfies TTSStreamErrorKind).toBe("closed");
        await closed[0];
    });

    it("collect() on a stream closed before reading throws, not an empty result", async () => {
        reply = sse(TWO_CHUNKS, { end: false });
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        await stream.close();
        await expect(stream.collect()).rejects.toMatchObject({ kind: "closed" });
    });

    it("an abort while collect() waits throws the reason", async () => {
        reply = sse([TWO_CHUNKS[0]!], { end: false });
        const controller = new AbortController();
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", { abortSignal: controller.signal });
        const collecting = stream.collect();
        const reason = new Error("stop");
        setTimeout(() => controller.abort(reason), 30);
        await expect(collecting).rejects.toBe(reason);
        await closed[0];
    });

    it("next() while collect() runs, and a second collect(), are refused", async () => {
        reply = sse(TWO_CHUNKS);
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        const collecting = stream.collect();
        await expect(stream.next()).rejects.toThrow("collect() is then the only reader");
        await expect(stream.collect()).rejects.toThrow("collect() was already called");
        expect(Buffer.from((await collecting).audio).toString()).toBe("aabbccdd");
    });
});

describe("the answer must be an event stream", () => {
    it.each([
        ["200 application/json", 200, { "Content-Type": "application/json" }, '{"message":"failed"}\n', "content type application/json"],
        ["200 text/html", 200, { "Content-Type": "text/html" }, "<html>proxy error</html>\n", "content type text/html"],
        ["200 with 1 MiB of text", 200, { "Content-Type": "text/plain" }, "x".repeat(1 << 20), "content type text/plain"],
        ["204", 204, {}, "", "no body"],
    ])("%s is a FishAudioError with status and headers, the body unread and closed", async (_name, status, headers, body, problem) => {
        reply = (_q, r) => {
            r.writeHead(status, { ...headers, "X-Request-Id": "req-1", "X-Fish-Trace-Id": "trace-1" });
            r.end(body);
        };
        const error = await client().textToSpeech.convertWithTimestamps({ text: "Hi" }).catch((err: unknown) => err);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error).not.toBeInstanceOf(TTSStreamError);
        expect((error as FishAudioError).statusCode).toBe(status);
        expect((error as FishAudioError).body).toBeUndefined();
        expect((error as FishAudioError).requestId).toBe("req-1");
        expect((error as FishAudioError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
        expect((error as FishAudioError).traceId).toBe("trace-1");
        expect((error as Error).message).toBe(`POST /v1/tts/stream/with-timestamp answered ${status} with ${problem}, not an event stream.`);
        await closed[0];
    });

    it("a 200 that sends its headers and then nothing is refused at once and closed", async () => {
        reply = (_q, r) => {
            r.writeHead(200, { "Content-Type": "application/json" });
            r.flushHeaders();
        };
        const started = performance.now();
        await expect(client().textToSpeech.convertWithTimestamps({ text: "Hi" })).rejects.toThrow("not an event stream");
        expect(performance.now() - started).toBeLessThan(1000);
        await closed[0];
    });

    it.each([
        ["304", 304, {}],
        ["302 without Location", 302, { "Content-Type": "text/plain" }],
        ["307 with Location", 307, { Location: "/other" }],
    ])("%s is handled as convert() handles it", async (_name, status, headers) => {
        reply = (_q, r) => {
            r.writeHead(status, headers);
            r.end("busy\n");
        };
        const fromConvert = await client().textToSpeech.convert({ text: "Hi" }).catch((err: unknown) => err);
        const fromTimestamps = await client().textToSpeech.convertWithTimestamps({ text: "Hi" }).catch((err: unknown) => err);
        expect(seen).toHaveLength(2); // neither follows a redirect
        if (!(fromConvert instanceof Error)) {
            // convert() resolves with no audio (304 has no body); so does this, with an empty result.
            expect(fromConvert).toBeUndefined();
            expect(fromTimestamps).toEqual({ audio: new Uint8Array(0), segments: [], duration: null });
            return;
        }
        expect(fromTimestamps).toBeInstanceOf((fromConvert as object).constructor);
        expect((fromTimestamps as Error).message).toBe((fromConvert as Error).message.replace("/v1/tts", "/v1/tts/stream/with-timestamp"));
        expect((fromTimestamps as FishAudioError).statusCode).toBe((fromConvert as FishAudioError).statusCode);
    });

    it("the media type is read without its parameters and case", async () => {
        reply = sse(TWO_CHUNKS, { headers: { "Content-Type": "Text/Event-Stream; charset=utf-8" } });
        const result = await client().textToSpeech.convertWithTimestamps({ text: "Hi" });
        expect(Buffer.from(result.audio).toString()).toBe("aabbccdd");
    });
});

describe("what the caller holds is the caller's", () => {
    it("changing an event's alignment does not change the stream's timings", async () => {
        reply = sse(TWO_CHUNKS);
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        for await (const event of stream) {
            if (event.alignment !== null) {
                event.alignment.segments[0]!.text = "changed";
                event.alignment.segments[0]!.start = 99;
            }
        }
        expect(stream.segments).toEqual(segs(["Hello", 0, 0.4], ["world", 0.5, 1.9], ["Bye", 2.1, 2.6]));
    });
});

describe("the abort signal", () => {
    it("is read once, and its listener is removed when the stream ends", async () => {
        const controller = new AbortController();
        let reads = 0;
        const options = {
            get abortSignal() {
                reads++;
                return controller.signal;
            },
        };
        const { getEventListeners } = await import("node:events");
        const count = () => getEventListeners(controller.signal, "abort").length;
        for (let i = 0; i < 3; i++) {
            reply = sse(TWO_CHUNKS);
            await client().textToSpeech.convertWithTimestamps({ text: "Hi" }, "s3-pro", options);
            reply = sse(TWO_CHUNKS, { end: false });
            const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", options);
            const open = count();
            for await (const _event of stream) {
                break;
            }
            // The stream's own listener is gone; the core keeps one per call (inherited, not the stream's).
            expect(count()).toBe(open - 1);
        }
        expect(reads).toBe(6);
    });

    it("an abort after the call changed its options still throws the reason it was given", async () => {
        reply = sse([TWO_CHUNKS[0]!], { end: false });
        const controller = new AbortController();
        const options: { abortSignal?: AbortSignal } = { abortSignal: controller.signal };
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", options);
        options.abortSignal = new AbortController().signal;
        expect((await stream.next()).done).toBe(false);
        const reason = new Error("stop");
        setTimeout(() => controller.abort(reason), 20);
        await expect(stream.next()).rejects.toBe(reason);
        await closed[0];
    });
});

describe("the signal itself decides, also when a listener stops the abort event", () => {
    function stoppedSignal(): AbortController {
        const controller = new AbortController();
        // Registered before the SDK's own listeners: they never hear the abort.
        controller.signal.addEventListener("abort", (e) => e.stopImmediatePropagation());
        return controller;
    }

    it("collect() after an abort throws the reason, not the audio", async () => {
        reply = oneWrite([...TWO_CHUNKS]);
        const controller = stoppedSignal();
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", { abortSignal: controller.signal });
        controller.abort("stop");
        await expect(stream.collect()).rejects.toBe("stop");
        await closed[0];
    });

    it("after an abort, a received event is not delivered", async () => {
        reply = oneWrite(TWO_CHUNKS);
        const controller = stoppedSignal();
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" }, "s3-pro", { abortSignal: controller.signal });
        expect((await stream.next()).done).toBe(false);
        controller.abort("stop");
        await expect(stream.next()).rejects.toBe("stop");
        expect((await stream.next()).done).toBe(true);
        await closed[0];
    });
});

describe("many events in one chunk", () => {
    it("150,000 small events in a single chunk arrive in linear time", async () => {
        const body = new TextEncoder().encode(`data: {"audio_base64":"YQ=="}\n\n`.repeat(150_000));
        const rawResponse = { headers: new Headers({ "x-fish-trace-id": "trace-1" }), status: 200 } as unknown as RawResponse;
        const one = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(body);
                controller.close();
            },
        });
        const started = performance.now();
        const result = await new TTSTimestampStream(one, rawResponse).collect();
        expect(result.audio.byteLength).toBe(150_000);
        expect(performance.now() - started).toBeLessThan(3000);
    });
});

describe("misuse errors carry the response headers", () => {
    it("next() during collect(), a second collect() and collect() after next() are FishAudioErrors with rawResponse", async () => {
        reply = sse(TWO_CHUNKS);
        const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        const collecting = stream.collect();
        for (const error of [await stream.next().catch((e: unknown) => e), await stream.collect().catch((e: unknown) => e)]) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as FishAudioError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
        }
        await collecting;
        reply = sse(TWO_CHUNKS);
        const other = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
        await other.next();
        const error = await other.collect().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as Error).message).toMatch(/^collect\(\) must be called before iterating/);
        expect((error as FishAudioError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
        await other.close();
    });
});

describe("a fetch whose body is a Node.js stream (node-fetch)", () => {
    async function withNodeFetch(run: () => Promise<void>): Promise<void> {
        const nodeFetch = (await import("node-fetch")).default;
        vi.stubGlobal("fetch", nodeFetch);
        vi.stubGlobal("Response", undefined);
        try {
            await run();
        } finally {
            vi.unstubAllGlobals();
        }
    }

    it("reads the event stream", async () => {
        await withNodeFetch(async () => {
            reply = sse(TWO_CHUNKS);
            const result = await client().textToSpeech.convertWithTimestamps({ text: "Hi" });
            expect(Buffer.from(result.audio).toString()).toBe("aabbccdd");
            expect(result.segments.map((s) => s.text)).toEqual(["Hello", "world", "Bye"]);
        });
    });

    it.each([204, 205])("refuses a %i, also when it says text/event-stream", async (status) => {
        await withNodeFetch(async () => {
            reply = (_q, r) => {
                r.writeHead(status, { "Content-Type": "text/event-stream", "X-Request-Id": "req-1" });
                r.end();
            };
            const error = await client().textToSpeech.convertWithTimestamps({ text: "Hi" }).catch((e: unknown) => e);
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as FishAudioError).statusCode).toBe(status);
            expect((error as FishAudioError).requestId).toBe("req-1");
            expect((error as Error).message).toBe(`POST /v1/tts/stream/with-timestamp answered ${status} with no body, not an event stream.`);
        });
    });

    it("closes it on close(), and refuses a body that is not an event stream with its headers", async () => {
        await withNodeFetch(async () => {
            reply = sse(TWO_CHUNKS, { end: false });
            const stream = await client().textToSpeech.streamWithTimestamps({ text: "Hi" });
            expect((await stream.next()).done).toBe(false);
            await stream.close();
            await closed[0];
            reply = (_q, r) => {
                r.writeHead(200, { "Content-Type": "text/plain", "X-Fish-Trace-Id": "trace-1" });
                r.write("busy");
            };
            const error = await client().textToSpeech.convertWithTimestamps({ text: "Hi" }).catch((e: unknown) => e);
            expect((error as Error).message).toContain("not an event stream");
            expect((error as FishAudioError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
            await closed[1];
        });
    });
});

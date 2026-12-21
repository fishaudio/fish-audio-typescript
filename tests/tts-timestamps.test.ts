/// <reference types="node" />
// textToSpeech.streamWithTimestamps() and convertWithTimestamps() against a local
// HTTP server that answers as POST /v1/tts/stream/with-timestamp does: Server-Sent
// Events, one JSON object with a base64 audio chunk per `message` event.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { decode } from "@msgpack/msgpack";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
    BadRequestError,
    FishAudioClient,
    FishAudioConnectionError,
    FishAudioError,
    type TTSTimestampEvent,
} from "../src/index.js";
import { serializeTtsRequest } from "../src/api/resources/textToSpeech/serialize.js";
import { SSEDecoder, parseTimestampEvent } from "../src/api/resources/textToSpeech/timestamps.js";

interface Seen {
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
            seen.push({ url: request.url!, headers: request.headers, body: Buffer.concat(chunks) });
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
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as Error).message).toBe("Text-to-speech stream failed: synthesis failed");
        expect((error as FishAudioError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
        await closed[0];
    });

    it.each([
        ["data that is not JSON", "data: {not json\n\n"],
        ["JSON that is not an object", "data: [1]\n\n"],
        ["no audio", `data: ${JSON.stringify({ content: "x", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: 0 })}\n\n`],
        ["audio that is not base64", `data: ${JSON.stringify({ audio_base64: "%%%", chunk_seq: 0 })}\n\n`],
        ["a malformed alignment", `data: ${JSON.stringify({ audio_base64: "", alignment: { segments: "x" }, chunk_seq: 0 })}\n\n`],
        ["a segment without times", `data: ${JSON.stringify({ audio_base64: "", alignment: { segments: [{ text: "a" }], audio_duration: 1 }, chunk_seq: 0 })}\n\n`],
        ["a negative chunk_seq", `data: ${JSON.stringify({ audio_base64: "", alignment: null, chunk_seq: -1 })}\n\n`],
        ["an offset that is a string", `data: ${JSON.stringify({ audio_base64: "", alignment: null, chunk_seq: 0, chunk_audio_offset_sec: "1" })}\n\n`],
    ])("an event with %s throws a FishAudioError and closes the connection", async (_name, frame) => {
        reply = sse([TWO_CHUNKS[0]!, frame, TWO_CHUNKS[1]!], { end: false });
        const call = client().textToSpeech.convertWithTimestamps({ text: "Hi" });
        await expect(call).rejects.toBeInstanceOf(FishAudioError);
        await expect(call).rejects.toThrow("Unexpected event in text-to-speech stream: ");
        await closed[0];
    });

    it("a stream that ends inside an event throws instead of returning part of the audio", async () => {
        reply = sse([TWO_CHUNKS[0]!, TWO_CHUNKS[1]!.slice(0, 40)]);
        const call = client().textToSpeech.convertWithTimestamps({ text: "Hi" });
        await expect(call).rejects.toBeInstanceOf(FishAudioError);
        await expect(call).rejects.toThrow("ended in the middle of an event");
    });

    it("a stream that ends after data lines without the closing blank line throws too", async () => {
        reply = sse([TWO_CHUNKS[0]!, TWO_CHUNKS[1]!.slice(0, -1)]);
        await expect(client().textToSpeech.convertWithTimestamps({ text: "Hi" })).rejects.toThrow("ended in the middle of an event");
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
        expect((error as Error).message).toMatch(/^Connection lost while reading POST \/v1\/tts\/stream\/with-timestamp: /);
        expect((error as Error).message).toMatch(/The API may have generated the audio; sending it again is safe, but may bill it twice\.$/);
        expect((error as Error).cause).toBeDefined();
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

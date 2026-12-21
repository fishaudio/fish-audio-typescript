import type * as core from "../../../core/index.js";
import { FishAudioError } from "../../../errors/FishAudioError.js";
import { FishAudioConnectionError } from "../../../errors/FishAudioConnectionError.js";
import { lostNote } from "../../../http/lostConnection.js";

/** The endpoint of `streamWithTimestamps()` and `convertWithTimestamps()`. */
export const TIMESTAMP_PATH = "/v1/tts/stream/with-timestamp";

/** Timing of one piece of text, usually a word without punctuation, in seconds. */
export interface TTSTimestampSegment {
    /** The text it covers. Languages written without spaces, such as Chinese, come one character per segment. */
    text: string;
    /** Start time in seconds. */
    start: number;
    /** End time in seconds. */
    end: number;
}

/** The newest timing snapshot of one text chunk, with times from the start of that chunk's audio. */
export interface TTSAlignment {
    /** The timings produced so far for the chunk. */
    segments: TTSTimestampSegment[];
    /** Seconds of the chunk's audio rendered so far. */
    audio_duration: number;
}

/**
 * One event of {@link TTSTimestampStream}.
 *
 * Audio and timing travel together but are not aligned to each other: `audio` is the next piece of
 * the audio file, while `alignment` is the newest timing snapshot of text chunk `chunk_seq`, which
 * replaces the one before it. The stream does this bookkeeping for you: read `stream.segments`.
 * Fields the API adds later are kept as they arrive.
 */
export interface TTSTimestampEvent {
    /** The next audio bytes. Join them in arrival order for the complete audio. Can be empty. */
    audio: Uint8Array;
    /** Text of the chunk that `alignment` describes. Long input is split into several chunks. */
    content: string;
    /** Newest timing snapshot of chunk `chunk_seq`; `null` when there is none yet or the API cannot time the text. */
    alignment: TTSAlignment | null;
    /** Index of the text chunk that `content` and `alignment` describe. */
    chunk_seq: number;
    /** Where that chunk starts in the complete audio, in seconds. */
    chunk_audio_offset_sec: number;
    [key: string]: unknown;
}

/**
 * The complete audio and the timing of its text.
 *
 * The API cannot always time the text, for example text that is only punctuation or a sound tag
 * such as "[sigh]": the audio is complete then too, but `segments` is empty and `duration` is `null`.
 */
export interface TTSTimestampResult {
    /** The complete audio. */
    audio: Uint8Array;
    /** Timings (usually words) in speaking order, in seconds from the start of `audio`. */
    segments: TTSTimestampSegment[];
    /**
     * Length of `audio` in seconds as the API reports it with the timings, or `null` when the end of
     * the audio has no timings. It is never measured from the audio.
     */
    duration: number | null;
}

/** One dispatched Server-Sent Event. */
interface ServerSentEvent {
    event: string;
    data: string;
}

/**
 * Decodes a Server-Sent Events byte stream as it arrives. Lines end with CRLF, LF or CR, the three
 * endings the SSE specification allows; a leading UTF-8 BOM is dropped (`TextDecoder` does that).
 */
export class SSEDecoder {
    readonly #text = new TextDecoder();
    #buffer = "";
    #skipLf = false;
    #event = "";
    #data: string[] = [];

    /** Adds bytes of the stream and returns the events they complete. */
    feed(chunk: Uint8Array): ServerSentEvent[] {
        let text = this.#text.decode(chunk, { stream: true });
        // A CR ends its line at once; an LF right after it, maybe in the next chunk, is part of the same ending.
        if (this.#skipLf && text.startsWith("\n")) {
            text = text.slice(1);
        }
        if (text !== "") {
            this.#skipLf = text.endsWith("\r");
        }
        const lines = (this.#buffer + text).split(/\r\n|\r|\n/);
        this.#buffer = lines.pop() ?? "";
        const events: ServerSentEvent[] = [];
        for (const line of lines) {
            if (line === "") {
                if (this.#data.length > 0) {
                    events.push({ event: this.#event || "message", data: this.#data.join("\n") });
                }
                this.#event = "";
                this.#data = [];
                continue;
            }
            if (line.startsWith(":")) {
                continue; // a comment, sent by servers as a keep-alive
            }
            const colon = line.indexOf(":");
            const name = colon === -1 ? line : line.slice(0, colon);
            let value = colon === -1 ? "" : line.slice(colon + 1);
            if (value.startsWith(" ")) {
                value = value.slice(1);
            }
            if (name === "data") {
                this.#data.push(value);
            } else if (name === "event") {
                this.#event = value;
            }
        }
        return events;
    }

    /**
     * Called once, at the end of the stream: whether it stopped inside an event, with bytes of a
     * line or data lines but not the blank line that ends them.
     */
    endedInsideEvent(): boolean {
        return this.#buffer + this.#text.decode() !== "" || this.#data.length > 0;
    }
}

function isNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isSegment(value: unknown): value is TTSTimestampSegment {
    const segment = value as Record<string, unknown> | null;
    return (
        typeof segment === "object" &&
        segment !== null &&
        typeof segment.text === "string" &&
        isNumber(segment.start) &&
        isNumber(segment.end)
    );
}

function isAlignment(value: unknown): value is TTSAlignment {
    const alignment = value as Record<string, unknown> | null;
    return (
        typeof alignment === "object" &&
        alignment !== null &&
        Array.isArray(alignment.segments) &&
        alignment.segments.every(isSegment) &&
        isNumber(alignment.audio_duration)
    );
}

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function decodeBase64(text: string): Uint8Array {
    if (!BASE64.test(text)) {
        throw new TypeError("audio_base64 is not base64");
    }
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

/**
 * One event of the stream as the API sent it, checked. A missing `content`, `alignment`, `chunk_seq`
 * or `chunk_audio_offset_sec` reads as the Python SDK reads it (`""`, `null`, `0`, `0`); a value of
 * the wrong type is an error.
 */
export function parseTimestampEvent(data: string): TTSTimestampEvent {
    const payload: unknown = JSON.parse(data);
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
        throw new TypeError("the event is not a JSON object");
    }
    const { audio_base64, ...rest } = payload as Record<string, unknown>;
    if (typeof audio_base64 !== "string") {
        throw new TypeError("audio_base64 is missing");
    }
    const event = {
        ...rest,
        audio: decodeBase64(audio_base64),
        content: rest.content ?? "",
        alignment: rest.alignment ?? null,
        chunk_seq: rest.chunk_seq ?? 0,
        chunk_audio_offset_sec: rest.chunk_audio_offset_sec ?? 0,
    };
    if (typeof event.content !== "string") {
        throw new TypeError("content is not a string");
    }
    if (event.alignment !== null && !isAlignment(event.alignment)) {
        throw new TypeError("alignment is not a timing snapshot");
    }
    if (!Number.isSafeInteger(event.chunk_seq) || (event.chunk_seq as number) < 0) {
        throw new TypeError("chunk_seq is not a non-negative integer");
    }
    if (!isNumber(event.chunk_audio_offset_sec)) {
        throw new TypeError("chunk_audio_offset_sec is not a number");
    }
    return event as TTSTimestampEvent;
}

/** Keeps the newest timing snapshot of every text chunk. */
class Timeline {
    readonly #chunks = new Map<number, { offset: number; alignment: TTSAlignment }>();
    #lastSeq = -1;

    add(event: TTSTimestampEvent): void {
        this.#lastSeq = Math.max(this.#lastSeq, event.chunk_seq);
        if (event.alignment !== null) {
            this.#chunks.set(event.chunk_seq, { offset: event.chunk_audio_offset_sec, alignment: event.alignment });
        }
    }

    get segments(): TTSTimestampSegment[] {
        return [...this.#chunks.entries()]
            .sort(([a], [b]) => a - b)
            .flatMap(([, { offset, alignment }]) =>
                alignment.segments.map((segment) => ({
                    text: segment.text,
                    start: segment.start + offset,
                    end: segment.end + offset,
                })),
            );
    }

    /**
     * The end of the last text chunk. The API reports audio length only inside timing snapshots, so
     * without one for the last chunk the end of the audio is unknown.
     */
    get duration(): number | null {
        const last = this.#chunks.get(this.#lastSeq);
        return last === undefined ? null : last.offset + last.alignment.audio_duration;
    }
}

const ENDPOINT = `POST ${TIMESTAMP_PATH}`;

/**
 * Text-to-speech audio with word timings, as the API produces them: an async iterator of
 * {@link TTSTimestampEvent}, from `textToSpeech.streamWithTimestamps()`.
 *
 * - `segments` holds the timings received so far, on the timeline of the complete audio.
 * - Leaving a `for await` loop early (`break`, `return`, an error), `close()`, or aborting the call's
 *   `abortSignal` closes the connection.
 * - `collect()` reads the whole stream into a {@link TTSTimestampResult}.
 *
 * Errors while iterating: a `FishAudioError` when the API reports an error inside the stream, sends
 * an event the SDK cannot read, or ends the stream in the middle of an event; a
 * `FishAudioConnectionError` when the connection breaks; the `abortSignal`'s reason when it aborts.
 * Each closes the connection. `rawResponse` of a `FishAudioError` holds the response headers, such
 * as `x-fish-trace-id`.
 */
export class TTSTimestampStream implements AsyncIterableIterator<TTSTimestampEvent> {
    /** The response headers and status. */
    public readonly rawResponse: core.RawResponse;
    readonly #reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    readonly #abortSignal: AbortSignal | undefined;
    readonly #timeline = new Timeline();
    readonly #events: AsyncGenerator<TTSTimestampEvent, undefined>;
    #started = false;
    #closed = false;

    /** @internal Made by `textToSpeech.streamWithTimestamps()`. */
    constructor(body: ReadableStream<Uint8Array> | undefined, rawResponse: core.RawResponse, abortSignal?: AbortSignal) {
        this.rawResponse = rawResponse;
        this.#reader = body?.getReader();
        this.#abortSignal = abortSignal;
        this.#events = this.#read();
    }

    /**
     * The timings received so far, in speaking order, with times from the start of the complete
     * audio. Later events can still correct the last entries: read it again after each event
     * instead of keeping an earlier copy.
     */
    public get segments(): TTSTimestampSegment[] {
        return this.#timeline.segments;
    }

    public [Symbol.asyncIterator](): this {
        return this;
    }

    public async next(): Promise<IteratorResult<TTSTimestampEvent>> {
        this.#started = true;
        const result = await this.#events.next();
        if (!result.done) {
            this.#timeline.add(result.value);
        }
        return result;
    }

    /** Called when a `for await` loop is left early: closes the connection. */
    public async return(): Promise<IteratorResult<TTSTimestampEvent>> {
        await this.close();
        return { done: true, value: undefined };
    }

    /** Closes the connection. Safe to call more than once, and while a `next()` is waiting: that one then ends the iteration. */
    public async close(): Promise<void> {
        if (this.#closed) {
            return;
        }
        this.#closed = true;
        // Cancelling the reader ends a read that is waiting, so the generator can finish.
        await this.#reader?.cancel().catch(() => {});
        await this.#events.return(undefined);
    }

    /**
     * Reads the whole stream and returns the complete audio with the final timings. Call it instead
     * of iterating, not after: once iteration has started it throws, because events already read
     * are no longer available.
     */
    public async collect(): Promise<TTSTimestampResult> {
        if (this.#started) {
            throw new Error(
                "collect() must be called before iterating: events already read are no longer available. Join event.audio yourself and read stream.segments.",
            );
        }
        const parts: Uint8Array[] = [];
        for await (const event of this) {
            parts.push(event.audio);
        }
        const audio = new Uint8Array(parts.reduce((n, part) => n + part.byteLength, 0));
        let offset = 0;
        for (const part of parts) {
            audio.set(part, offset);
            offset += part.byteLength;
        }
        return { audio, segments: this.#timeline.segments, duration: this.#timeline.duration };
    }

    async *#read(): AsyncGenerator<TTSTimestampEvent, undefined> {
        const reader = this.#reader;
        if (reader === undefined) {
            return undefined;
        }
        const decoder = new SSEDecoder();
        try {
            while (true) {
                let chunk: ReadableStreamReadResult<Uint8Array>;
                try {
                    chunk = await reader.read();
                } catch (cause) {
                    if (this.#abortSignal?.aborted) {
                        throw this.#abortSignal.reason;
                    }
                    const message = cause instanceof Error ? cause.message : String(cause);
                    throw new FishAudioConnectionError(
                        `Connection lost while reading ${ENDPOINT}: ${message}.${lostNote({ kind: "billed", what: "audio" }, ENDPOINT, false)}`,
                        cause,
                    );
                }
                if (chunk.done) {
                    if (!this.#closed && decoder.endedInsideEvent()) {
                        throw this.#error("The text-to-speech stream ended in the middle of an event; the audio is incomplete.");
                    }
                    return undefined;
                }
                for (const sse of decoder.feed(chunk.value)) {
                    if (this.#closed) {
                        return undefined;
                    }
                    if (sse.event === "error") {
                        throw this.#error(`Text-to-speech stream failed: ${sse.data}`);
                    }
                    if (sse.event !== "message") {
                        continue;
                    }
                    let event: TTSTimestampEvent;
                    try {
                        event = parseTimestampEvent(sse.data);
                    } catch (cause) {
                        throw this.#error(`Unexpected event in text-to-speech stream: ${sse.data.slice(0, 200)}`, cause);
                    }
                    yield event;
                }
            }
        } finally {
            this.#closed = true;
            // Frees the connection after an error, an early return, or a normal end.
            await reader.cancel().catch(() => {});
        }
    }

    #error(message: string, cause?: unknown): FishAudioError {
        const error = new FishAudioError({ message, rawResponse: this.rawResponse });
        if (cause !== undefined) {
            error.cause = cause;
        }
        return error;
    }
}

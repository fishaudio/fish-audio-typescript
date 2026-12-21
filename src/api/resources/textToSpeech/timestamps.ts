import type * as core from "../../../core/index.js";
import { FishAudioError } from "../../../errors/FishAudioError.js";
import { FishAudioConnectionError } from "../../../errors/FishAudioConnectionError.js";
import { TTSStreamError, type TTSStreamErrorKind } from "../../../errors/TTSStreamError.js";
import { withResponse } from "../../../errors/httpErrorMessage.js";
import { lostNote } from "../../../http/lostConnection.js";

/** The endpoint of `streamWithTimestamps()` and `convertWithTimestamps()`. */
export const TIMESTAMP_PATH = "/v1/tts/stream/with-timestamp";

const ENDPOINT = `POST ${TIMESTAMP_PATH}`;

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
 * The event is yours: changing it does not change the stream's timings. Fields the API adds later
 * are kept as they arrive.
 */
export interface TTSTimestampEvent {
    /**
     * The next audio bytes. Join them in arrival order for the complete audio. Can be empty. Backed by
     * an `ArrayBuffer` (typed so on every TypeScript version), so `new Blob([audio])` compiles.
     */
    audio: Uint8Array & { readonly buffer: ArrayBuffer };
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
    /** The complete audio, backed by an `ArrayBuffer`, so `new Blob([audio])` compiles. */
    audio: Uint8Array & { readonly buffer: ArrayBuffer };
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
 * Decodes a Server-Sent Events byte stream as it arrives, in time linear in its length. Lines end
 * with CRLF, LF or CR, the three endings the SSE specification allows; a leading UTF-8 BOM is
 * dropped (`TextDecoder` does that).
 */
export class SSEDecoder {
    readonly #text = new TextDecoder();
    /** The pieces of the line not yet ended. */
    #line: string[] = [];
    #skipLf = false;
    #event = "";
    #eventSet = false;
    #data: string[] = [];

    /** Adds bytes of the stream and returns the events they complete. */
    feed(chunk: Uint8Array): ServerSentEvent[] {
        const text = this.#text.decode(chunk, { stream: true });
        const events: ServerSentEvent[] = [];
        let start = 0;
        // A CR ends its line at once; an LF right after it, maybe in the next chunk, is part of the same ending.
        if (this.#skipLf && text.length > 0) {
            this.#skipLf = false;
            if (text.charCodeAt(0) === 0x0a) {
                start = 1;
            }
        }
        for (let i = start; i < text.length; i++) {
            const code = text.charCodeAt(i);
            if (code !== 0x0a && code !== 0x0d) {
                continue;
            }
            this.#line.push(text.slice(start, i));
            const line = this.#line.length === 1 ? this.#line[0]! : this.#line.join("");
            this.#line = [];
            if (code === 0x0d) {
                if (i + 1 < text.length) {
                    if (text.charCodeAt(i + 1) === 0x0a) {
                        i++;
                    }
                } else {
                    this.#skipLf = true;
                }
            }
            start = i + 1;
            const event = this.#handle(line);
            if (event !== undefined) {
                events.push(event);
            }
        }
        if (start < text.length) {
            this.#line.push(text.slice(start));
        }
        return events;
    }

    #handle(line: string): ServerSentEvent | undefined {
        if (line === "") {
            const event = this.#data.length > 0 ? { event: this.#event || "message", data: this.#data.join("\n") } : undefined;
            this.#event = "";
            this.#eventSet = false;
            this.#data = [];
            return event;
        }
        if (line.startsWith(":")) {
            return undefined; // a comment, sent by servers as a keep-alive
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
            this.#eventSet = true;
        }
        return undefined;
    }

    /**
     * Called once, at the end of the stream: whether it stopped inside an event, with bytes of a
     * line, or `event` or `data` lines without the blank line that ends them.
     */
    endedInsideEvent(): boolean {
        return this.#line.some((part) => part !== "") || this.#text.decode() !== "" || this.#data.length > 0 || this.#eventSet;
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

/** One character outside the base64 alphabet: a single class, so the check is linear and needs no stack. */
const NOT_BASE64 = /[^A-Za-z0-9+/=]/;

function decodeBase64(text: string): Uint8Array & { readonly buffer: ArrayBuffer } {
    // atob also accepts spaces and missing padding; the API sends neither, so both are refused.
    if (text.length % 4 !== 0 || NOT_BASE64.test(text)) {
        throw new TypeError("audio_base64 is not base64");
    }
    let binary: string;
    try {
        binary = atob(text);
    } catch {
        throw new TypeError("audio_base64 is not base64");
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function copyAlignment(alignment: TTSAlignment): TTSAlignment {
    return {
        segments: alignment.segments.map(({ text, start, end }) => ({ text, start, end })),
        audio_duration: alignment.audio_duration,
    };
}

/**
 * One event of the stream as the API sent it, checked for its shape. A missing `content`,
 * `alignment`, `chunk_seq` or `chunk_audio_offset_sec` reads as the Python SDK reads it (`""`,
 * `null`, `0`, `0`); a `null` `content`, `chunk_seq` or `chunk_audio_offset_sec`, or a value of the
 * wrong type, is an error. Values are not checked against ranges.
 */
export function parseTimestampEvent(data: string): TTSTimestampEvent {
    const payload: unknown = JSON.parse(data);
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
        throw new TypeError("the event is not a JSON object");
    }
    const { audio_base64, ...rest } = payload as Record<string, unknown>;
    if (typeof audio_base64 !== "string") {
        throw new TypeError("audio_base64 is missing or not a string");
    }
    const field = (name: string, fallback: unknown) => (Object.hasOwn(rest, name) ? rest[name] : fallback);
    const event = {
        ...rest,
        audio: decodeBase64(audio_base64),
        content: field("content", ""),
        alignment: field("alignment", null),
        chunk_seq: field("chunk_seq", 0),
        chunk_audio_offset_sec: field("chunk_audio_offset_sec", 0),
    };
    if (typeof event.content !== "string") {
        throw new TypeError("content is not a string");
    }
    if (event.alignment !== null && !isAlignment(event.alignment)) {
        throw new TypeError("alignment is not a timing snapshot");
    }
    if (!Number.isSafeInteger(event.chunk_seq)) {
        throw new TypeError("chunk_seq is not an integer");
    }
    if (!isNumber(event.chunk_audio_offset_sec)) {
        throw new TypeError("chunk_audio_offset_sec is not a number");
    }
    return event as TTSTimestampEvent;
}

/** Keeps the newest timing snapshot of every text chunk, in copies of its own. */
class Timeline {
    readonly #chunks = new Map<number, { offset: number; alignment: TTSAlignment }>();
    #lastSeq: number | undefined;

    add(event: TTSTimestampEvent): void {
        if (this.#lastSeq === undefined || event.chunk_seq > this.#lastSeq) {
            this.#lastSeq = event.chunk_seq;
        }
        if (event.alignment !== null) {
            this.#chunks.set(event.chunk_seq, { offset: event.chunk_audio_offset_sec, alignment: copyAlignment(event.alignment) });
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
        const last = this.#lastSeq === undefined ? undefined : this.#chunks.get(this.#lastSeq);
        return last === undefined ? null : last.offset + last.alignment.audio_duration;
    }
}

/**
 * The body of a response as fetch gives it: a web `ReadableStream`, or a Node.js stream from a
 * fetch such as node-fetch, which `convert()` also hands over as it is.
 */
export type ResponseBody = ReadableStream<Uint8Array> | AsyncIterable<Uint8Array> | undefined;

/** Reads either kind of body. */
interface BodyReader {
    read(): Promise<ReadableStreamReadResult<Uint8Array>>;
    cancel(reason?: unknown): void;
    readonly closed: Promise<unknown>;
}

function readerOf(body: ResponseBody): BodyReader | undefined {
    if (body === undefined || body === null) {
        return undefined;
    }
    if (typeof (body as ReadableStream<Uint8Array>).getReader === "function") {
        const reader = (body as ReadableStream<Uint8Array>).getReader();
        return {
            read: () => reader.read(),
            cancel: (reason) => void reader.cancel(reason).catch(() => {}),
            closed: reader.closed,
        };
    }
    const destroy = () => (body as { destroy?: () => void }).destroy?.();
    if (typeof (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] !== "function") {
        destroy();
        throw new TypeError("the response body is neither a ReadableStream nor an async iterable");
    }
    const iterator = (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
    return {
        read: async () => {
            const result = await iterator.next();
            return result.done ? { done: true, value: undefined } : { done: false, value: result.value };
        },
        cancel: () => destroy(),
        closed: Promise.resolve(),
    };
}

/** Frees a body that will not be read, of either kind. */
function discard(body: ResponseBody): void {
    try {
        if (body !== undefined && body !== null && typeof (body as ReadableStream).cancel === "function") {
            void (body as ReadableStream).cancel().catch(() => {});
        } else {
            (body as { destroy?: () => void } | undefined)?.destroy?.();
        }
    } catch {
        // Freeing the connection is best effort; the error to report is the caller's.
    }
}

/**
 * Checks that a success response is an event stream. A 2xx with another content type, or with no
 * body (204 and 205 always, whatever their content type), is a `FishAudioError` with its status and headers (`requestId` and the trace
 * id as on any API error); the body is cancelled at once, unread. An empty `200 text/event-stream`
 * is a stream without events. Other statuses are handled as for `convert()`, before this.
 */
export function checkEventStream(body: ResponseBody, rawResponse: core.RawResponse): void {
    const type = rawResponse.headers.get("content-type") ?? "";
    if (rawResponse.status < 200 || rawResponse.status >= 300) {
        return;
    }
    // A 204 or 205 has no body, whatever its content type and whatever body object the fetch gives.
    const noContent = rawResponse.status === 204 || rawResponse.status === 205;
    if (!noContent && body !== undefined && body !== null && type.split(";")[0]!.trim().toLowerCase() === "text/event-stream") {
        return;
    }
    discard(body);
    const problem = noContent || body === undefined || body === null ? "no body" : type === "" ? "no content type" : `content type ${type}`;
    throw withResponse(
        new FishAudioError({ message: `${ENDPOINT} answered ${rawResponse.status} with ${problem}, not an event stream.` }),
        rawResponse.status,
        undefined,
        rawResponse,
    );
}

type State = "open" | "done" | "closed" | "aborted" | "failed";

/**
 * Text-to-speech audio with word timings, as the API produces them: an async iterator of
 * {@link TTSTimestampEvent}, from `textToSpeech.streamWithTimestamps()`.
 *
 * - `segments` holds the timings received so far, on the timeline of the complete audio.
 * - Leaving a `for await` loop early (`break`, `return`, an error), `close()`, or aborting the call's
 *   `abortSignal` closes the connection. After that no more events arrive, also none the SDK has
 *   already received.
 * - `collect()` reads the whole stream into a {@link TTSTimestampResult}; it is the only reader then.
 *
 * Errors while iterating: a {@link TTSStreamError} when the API reports an error inside the stream
 * (`kind` `"server_error"`), sends an event the SDK cannot read (`"malformed_event"`), or ends the
 * stream in the middle of an event (`"incomplete"`); a `FishAudioConnectionError` when the connection
 * breaks; the `abortSignal`'s reason when it aborts. Each closes the connection, and the errors of the
 * SDK carry the response headers, such as `x-fish-trace-id`, in `rawResponse`.
 */
export class TTSTimestampStream implements AsyncIterableIterator<TTSTimestampEvent> {
    /** The response headers and status. */
    public readonly rawResponse: core.RawResponse;
    readonly #reader: BodyReader | undefined;
    readonly #abortSignal: AbortSignal | undefined;
    readonly #onAbort = () => this.#stop("aborted");
    readonly #decoder = new SSEDecoder();
    readonly #timeline = new Timeline();
    /** Events received and not yet read, from `#head` on: no `shift()`, which is slow on a long queue. */
    #queue: ServerSentEvent[] = [];
    #head = 0;
    #eof = false;
    #state: State = "open";
    #started = false;
    #collecting = false;
    #turn: Promise<unknown> = Promise.resolve();

    /** @internal Made by `textToSpeech.streamWithTimestamps()`. */
    constructor(body: ResponseBody, rawResponse: core.RawResponse, abortSignal?: AbortSignal) {
        this.rawResponse = rawResponse;
        try {
            this.#reader = readerOf(body);
        } catch (cause) {
            throw this.#misuse(`${ENDPOINT} gave a response body the SDK cannot read`, cause);
        }
        this.#abortSignal = abortSignal;
        if (abortSignal?.aborted) {
            this.#stop("aborted");
        } else {
            abortSignal?.addEventListener("abort", this.#onAbort, { once: true });
        }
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

    /** The next event. Calls made at the same time get the events in order. Refused once `collect()` was called. */
    public next(): Promise<IteratorResult<TTSTimestampEvent, undefined>> {
        if (this.#collecting) {
            return Promise.reject(this.#misuse("next() cannot be used once collect() was called: collect() is then the only reader of the stream."));
        }
        this.#started = true;
        return this.#inTurn(() => this.#nextEvent());
    }

    /** Called when a `for await` loop is left early: closes the connection. */
    public async return(): Promise<IteratorResult<TTSTimestampEvent, undefined>> {
        await this.close();
        return { done: true, value: undefined };
    }

    /**
     * Closes the connection. Safe to call more than once, and while a `next()` is waiting: that one
     * then ends the iteration, and no more events arrive.
     */
    public async close(): Promise<void> {
        if (this.#state === "open") {
            this.#stop("closed");
        }
        await this.#reader?.closed.catch(() => {});
    }

    /**
     * Reads the whole stream and returns the complete audio with the final timings. Call it once,
     * instead of iterating: once iteration has started it throws, because events already read are
     * no longer available, and the stream stays open, so close it. While it runs it is the only
     * reader. A stream closed before its end throws a {@link TTSStreamError} of kind `"closed"`,
     * never part of the audio as a result; an abort throws the signal's reason.
     */
    public async collect(): Promise<TTSTimestampResult> {
        if (this.#collecting) {
            throw this.#misuse("collect() was already called: it reads the whole stream, so call it once.");
        }
        if (this.#started) {
            throw this.#misuse(
                "collect() must be called before iterating: events already read are no longer available. Join event.audio yourself and read stream.segments.",
            );
        }
        this.#collecting = true;
        const parts: Uint8Array[] = [];
        while (true) {
            const result = await this.#inTurn(() => this.#nextEvent());
            if (result.done) {
                break;
            }
            parts.push(result.value.audio);
        }
        if (this.#abortSignal?.aborted) {
            throw this.#abortSignal.reason; // also when a listener kept the SDK from hearing it
        }
        if (this.#state !== "done") {
            throw this.#error("closed", "The text-to-speech stream was closed before its end; the audio is incomplete.");
        }
        const audio = new Uint8Array(parts.reduce((n, part) => n + part.byteLength, 0));
        let offset = 0;
        for (const part of parts) {
            audio.set(part, offset);
            offset += part.byteLength;
        }
        return { audio, segments: this.#timeline.segments, duration: this.#timeline.duration };
    }

    /** Runs `step` after the steps before it, so that reads never overlap. */
    #inTurn<T>(step: () => Promise<T>): Promise<T> {
        const result = this.#turn.then(step);
        this.#turn = result.catch(() => {});
        return result;
    }

    async #nextEvent(): Promise<IteratorResult<TTSTimestampEvent, undefined>> {
        while (true) {
            // Read the signal itself: a listener before ours can stop the abort event.
            if (this.#abortSignal?.aborted && (this.#state === "open" || this.#state === "aborted")) {
                this.#stop("aborted");
                this.#state = "failed";
                throw this.#abortSignal.reason;
            }
            if (this.#state !== "open") {
                return { done: true, value: undefined };
            }
            if (this.#head < this.#queue.length) {
                const sse = this.#queue[this.#head++]!;
                if (sse.event === "error") {
                    throw this.#fail(this.#error("server_error", `Text-to-speech stream failed: ${sse.data}`));
                }
                if (sse.event !== "message") {
                    continue;
                }
                let event: TTSTimestampEvent;
                try {
                    event = parseTimestampEvent(sse.data);
                } catch (cause) {
                    throw this.#fail(this.#error("malformed_event", `Unexpected event in text-to-speech stream: ${sse.data.slice(0, 200)}`, cause));
                }
                if (this.#abortSignal?.aborted) {
                    continue; // aborted while the event was decoded: it is not delivered
                }
                this.#timeline.add(event);
                return { done: false, value: event };
            }
            if (this.#eof || this.#reader === undefined) {
                if (this.#decoder.endedInsideEvent()) {
                    throw this.#fail(this.#error("incomplete", "The text-to-speech stream ended in the middle of an event; the audio is incomplete."));
                }
                this.#stop("done");
                return { done: true, value: undefined };
            }
            let chunk: ReadableStreamReadResult<Uint8Array>;
            try {
                chunk = await this.#reader.read();
            } catch (cause) {
                if (this.#state !== "open") {
                    continue; // closed or aborted meanwhile
                }
                if (this.#abortSignal?.aborted) {
                    this.#stop("aborted");
                    continue;
                }
                const message = cause instanceof Error ? cause.message : String(cause);
                const error = new FishAudioConnectionError(
                    `Connection lost while reading ${ENDPOINT}: ${message}.${lostNote({ kind: "billed", what: "audio" }, ENDPOINT, false)}`,
                    cause,
                );
                throw this.#fail(Object.assign(error, { rawResponse: this.rawResponse }));
            }
            if (chunk.done) {
                this.#eof = true;
            } else {
                // The previous chunk's events are all read here, so the queue is replaced, not grown.
                this.#queue = this.#decoder.feed(chunk.value);
                this.#head = 0;
            }
        }
    }

    /** Ends the stream: frees the connection and the abort listener, and drops what was not read. */
    #stop(state: Exclude<State, "open">): void {
        if (this.#state !== "open") {
            return;
        }
        this.#state = state;
        this.#queue = [];
        this.#head = 0;
        this.#abortSignal?.removeEventListener("abort", this.#onAbort);
        this.#reader?.cancel(state === "aborted" ? this.#abortSignal?.reason : undefined);
    }

    #fail(error: unknown): unknown {
        this.#stop("failed");
        return error;
    }

    /** An error of the caller's use of the stream, with the response headers. */
    #misuse(message: string, cause?: unknown): FishAudioError {
        const error = new FishAudioError({ message, rawResponse: this.rawResponse });
        if (cause !== undefined) {
            error.cause = cause;
        }
        return error;
    }

    #error(kind: TTSStreamErrorKind, message: string, cause?: unknown): TTSStreamError {
        return new TTSStreamError({ message, kind, rawResponse: this.rawResponse, cause });
    }
}

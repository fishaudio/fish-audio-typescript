import { decode, encode } from "@msgpack/msgpack";
import type { RawResponse } from "../../core/fetcher/RawResponse.js";
import { DuplexError } from "../../errors/DuplexError.js";
import { RealtimeSession, isBytes, toError, toUint8Array, type RealtimeFailure } from "./realtimeSession.js";
import type {
    DuplexErrorEvent,
    DuplexEvent,
    DuplexReplyTextOptions,
    DuplexRequest,
    DuplexSessionStartedEvent,
} from "./duplexTypes.js";

/** Used when `session.started.limits` leaves a limit out. */
const DEFAULT_MAX_TEXT_BYTES = 4096;
const DEFAULT_MAX_MESSAGE_BYTES = 131_072;

/** How long the server may take to answer `session.start` with `session.started`. */
const SESSION_STARTED_TIMEOUT_MS = 30_000;

/**
 * How long the SDK waits for the server's close after a fatal `error` event,
 * and after the audio source ends (the close frame's write included). `close()`
 * waits 1 s, the shared realtime bound. The same in all three SDKs.
 */
const SERVER_CLOSE_TIMEOUT_MS = 5000;

/** Silence fill: how often the lag is checked, and how much lag is let be. */
const FILL_TICK_MS = 20;
const FILL_MAX_LAG_MS = 200;

const SERVER_EVENT_TYPES: ReadonlySet<string> = new Set<Exclude<DuplexEvent["type"], "unknown">>([
    "session.started",
    "audio",
    "turn.eager",
    "turn.resumed",
    "turn.committed",
    "turn.dropped",
    "turn.backchannel",
    "turn.interim",
    "turn.speech_started",
    "turn.speech_ended",
    "reply.started",
    "reply.progress",
    "reply.interrupted",
    "reply.done",
    "agent.speech",
    "session.ending",
    "error",
]);

/**
 * A Duplex API Converse session: one call.
 *
 * Iterate it for the server's events. Call `replyText()` and the other senders
 * to speak and steer; each resolves once its frame is handed to the connection.
 * The session ends normally when your audio source ends and the server closes,
 * or when you call `close()` or leave the loop.
 *
 * It throws {@link DuplexError} when the session fails, an API error such as
 * `UnauthorizedError` when the connection is refused, and the audio source's
 * own error when the audio source fails.
 *
 * @remarks
 * **Node.js only**: uses the `ws` package, like the other realtime clients.
 * Keep your API key on your backend.
 *
 * **Stopping the audio source**: whenever the session ends, the stream calls
 * `return()` on the audio source's iterator once, and does not wait for it. An
 * async generator suspended on a read that never completes cannot be stopped
 * that way: end what it waits for yourself when you close the session.
 */
export class DuplexStream implements AsyncIterableIterator<DuplexEvent> {
    readonly #session: DuplexSession;

    /** @internal Use `client.duplex.converse()`. */
    constructor(params: {
        connect: () => Promise<{ url: string; headers: Record<string, string> }>;
        request: DuplexRequest;
        audio: Iterable<ArrayBufferView | ArrayBuffer> | AsyncIterable<ArrayBufferView | ArrayBuffer>;
        abortSignal?: AbortSignal | undefined;
        connectTimeoutMs?: number | undefined;
        silenceFill?: boolean | undefined;
    }) {
        this.#session = new DuplexSession(params);
    }

    /**
     * The server's response to the WebSocket handshake, for example
     * `rawResponse.headers.get("x-fish-trace-id")`. `undefined` until the server
     * has answered with an upgrade, and when it refused the handshake.
     */
    public get rawResponse(): RawResponse | undefined {
        return this.#session.rawResponse;
    }

    public next(): Promise<IteratorResult<DuplexEvent>> {
        return this.#session.next();
    }

    /** Called when a `for await` loop is left early. Closes the connection. */
    public async return(): Promise<IteratorResult<DuplexEvent>> {
        await this.close();
        return { done: true, value: undefined };
    }

    public [Symbol.asyncIterator](): this {
        return this;
    }

    /**
     * Sends text for the agent to speak (`reply.text`). Stream your LLM's output
     * on one `replyId` (1 to 64 characters), and end it with `last: true` (an empty
     * text is fine). A new `replyId` replaces the reply that is speaking.
     *
     * @throws {DuplexError} When the session is not open, `text` is longer than
     * `session.started.limits.max_text_bytes` in UTF-8, or `options.for` differs from
     * the first frame's (nothing is sent; the session goes on).
     */
    public replyText(replyId: string, text: string, options: DuplexReplyTextOptions = {}): Promise<void> {
        return this.#session.replyText(replyId, text, options);
    }

    /** Cancels a reply that is speaking or held (`reply.cancel`). */
    public cancelReply(replyId: string): Promise<void> {
        return this.#session.sendMessage({ type: "reply.cancel", reply_id: replyId });
    }

    /**
     * Sends a new list of the caller's transcription hints (`session.keyterms`), which replaces the whole list.
     * Pass `[]` to clear them. The promise resolves when the frame is written, and rejects with `DuplexError`
     * before the session has started or after it ended. The server sends no acknowledgement: an update it refuses
     * (invalid or too frequent) comes back later among the events, as a recoverable `error` event with the code
     * `invalid_message`, not as a rejection of this promise, and the previous list stays. With
     * `turns.transcription` off the server ignores the terms.
     */
    public setKeyterms(keyterms: string[]): Promise<void> {
        return this.#session.sendMessage({ type: "session.keyterms", keyterms });
    }

    /**
     * Stops listening to the caller (`listen.pause`), for example during a hold or
     * transfer. Silence fill stops; your source's audio is still sent, so stop or gate
     * it yourself if it must not transmit. While paused the server's idle limit is 300 s.
     */
    public pauseListening(): Promise<void> {
        return this.#session.pauseListening();
    }

    /** Listens to the caller again (`listen.resume`). Silence fill counts from here, so a pause is never filled. */
    public resumeListening(): Promise<void> {
        return this.#session.resumeListening();
    }

    /**
     * Ends the session now and closes the connection. Events not read yet are
     * dropped, and a pending read ends without an error. Safe to call more than once.
     */
    public close(): Promise<void> {
        return this.#session.close();
    }
}

/** What a Duplex session sends, and how it reads the server. */
class DuplexSession extends RealtimeSession<DuplexEvent> {
    readonly #requestedEncoding: unknown;
    readonly #requestedRate: unknown;
    readonly #silenceFill: boolean;

    #started = false;
    #sessionId: string | undefined;
    #maxTextBytes = DEFAULT_MAX_TEXT_BYTES;
    #maxMessageBytes = DEFAULT_MAX_MESSAGE_BYTES;
    /** The fatal `error` event, while the server's close is awaited. */
    #fatal: DuplexErrorEvent | undefined;
    /** The last server message, when it was an `error` event. */
    #startTimer: ReturnType<typeof setTimeout> | undefined;
    /** Each reply_id whose first frame was handed over, with the `for` that frame carried. */
    readonly #replies = new Map<string, string | undefined>();

    #sourceEnded = false;
    #listenPaused = false;
    #fillTimer: ReturnType<typeof setInterval> | undefined;
    /** Audio bytes per millisecond and the silence byte, of the session's input format. */
    #bytesPerMs = 0;
    #silenceByte = 0;
    /** When the fill's count began (`performance.now()`), and the audio sent since, in ms. */
    #baseline = 0;
    #sentMs = 0;

    constructor(params: ConstructorParameters<typeof DuplexStream>[0]) {
        super(params);
        this.#requestedEncoding = params.request?.audio?.encoding;
        this.#requestedRate = params.request?.audio?.sample_rate;
        this.#silenceFill = params.silenceFill ?? true;
        this.begin(params.connect, () => sessionStartFrame(params.request), params.audio);
    }

    // ----- senders ---------------------------------------------------------

    replyText(replyId: string, text: string, options: DuplexReplyTextOptions): Promise<void> {
        if (!this.#canSend()) {
            return Promise.reject(this.#notOpen());
        }
        let frame: Uint8Array;
        try {
            const bytes = Buffer.byteLength(text, "utf8");
            if (bytes > this.#maxTextBytes) {
                return Promise.reject(
                    this.#error(
                        `The reply text is ${bytes} bytes in UTF-8; the session takes at most ${this.#maxTextBytes}. ` +
                            "Nothing was sent; send it in smaller parts on the same reply_id.",
                    ),
                );
            }
            const first = !this.#replies.has(replyId);
            if (!first && options.for !== undefined && options.for !== this.#replies.get(replyId)) {
                const had = this.#replies.get(replyId);
                return Promise.reject(
                    this.#error(
                        `reply_id ${JSON.stringify(replyId)} started ${had === undefined ? "without for" : `for ${JSON.stringify(had)}`}; ` +
                            `a later frame cannot change it to ${JSON.stringify(options.for)}. Nothing was sent.`,
                    ),
                );
            }
            frame = encode(
                {
                    type: "reply.text",
                    reply_id: replyId,
                    text,
                    ...(first && options.for !== undefined ? { for: options.for } : {}),
                    ...(options.flush === true ? { flush: true } : {}),
                    ...(options.last === true ? { last: true } : {}),
                },
                { ignoreUndefined: true },
            );
        } catch (error) {
            return Promise.reject(this.#encodingError(error));
        }
        const sent = this.#send(frame);
        if (!this.#replies.has(replyId)) {
            this.#replies.set(replyId, options.for);
        }
        return sent;
    }

    sendMessage(message: Record<string, unknown>): Promise<void> {
        if (!this.#canSend()) {
            return Promise.reject(this.#notOpen());
        }
        let frame: Uint8Array;
        try {
            frame = encode(message, { ignoreUndefined: true });
        } catch (error) {
            return Promise.reject(this.#encodingError(error));
        }
        return this.#send(frame);
    }

    pauseListening(): Promise<void> {
        const sent = this.sendMessage({ type: "listen.pause" });
        if (this.#canSend()) {
            this.#listenPaused = true;
        }
        return sent;
    }

    resumeListening(): Promise<void> {
        const sent = this.sendMessage({ type: "listen.resume" });
        if (this.#canSend() && this.#listenPaused) {
            // A new baseline only when listening was paused: a pause is never filled afterwards.
            this.#listenPaused = false;
            this.#resetFillCount();
        }
        return sent;
    }

    #canSend(): boolean {
        return this.#started && this.#fatal === undefined && this.isOpen;
    }

    #send(frame: Uint8Array): Promise<void> {
        return this.sendFrame(frame).catch(() => {
            throw this.#notOpen();
        });
    }

    #notOpen(): DuplexError {
        return this.#error("The duplex session is not open.");
    }

    #encodingError(cause: unknown): DuplexError {
        return this.#error(`Could not encode the message as MessagePack: ${toError(cause).message}`, cause);
    }

    #error(message: string, cause?: unknown, closeCode?: number): DuplexError {
        return new DuplexError({
            message,
            closeCode,
            sessionId: this.#sessionId,
            rawResponse: this.rawResponse,
            cause,
        });
    }

    // ----- the session -----------------------------------------------------

    protected failure({ message, cause, lost, timedOut }: RealtimeFailure): Error {
        const reason = cause ?? (timedOut ? new DOMException(message, "TimeoutError") : undefined);
        return this.#error(message, reason, lost ? 1006 : undefined);
    }

    /** What lies behind a connection lost without a close frame. */
    #lostCause(code: number | undefined): Error | undefined {
        if (code !== 1006) {
            return undefined;
        }
        return this.transportError ?? new Error("The connection closed without a close frame.");
    }

    protected firstFrameSent(): void {
        this.#startTimer = setTimeout(() => {
            this.end(this.#error(`session.started did not arrive within ${SESSION_STARTED_TIMEOUT_MS / 1000} s of session.start.`));
        }, SESSION_STARTED_TIMEOUT_MS);
    }

    protected decode(frame: Uint8Array): DuplexEvent | undefined {
        let message: unknown;
        try {
            message = decode(frame);
        } catch {
            return undefined;
        }
        if (message === null || typeof message !== "object" || Array.isArray(message) || ArrayBuffer.isView(message)) {
            return undefined;
        }
        const type = (message as { type?: unknown }).type;
        if (typeof type !== "string") {
            return undefined;
        }
        if (!SERVER_EVENT_TYPES.has(type)) {
            const raw = message as Record<string, unknown>;
            return { type: "unknown", wire_type: type, raw, seq: raw.seq as number };
        }
        return message as DuplexEvent;
    }

    protected receive(event: DuplexEvent): void {
        switch (event.type) {
            case "session.started":
                if (!this.#started) {
                    this.#start(event);
                }
                this.push(event);
                this.markStarted();
                return;
            case "error":
                if (event.recoverable === true) {
                    this.push(event);
                } else {
                    // The server closes next, and its close code completes the
                    // error: stop sending and wait for it.
                    this.#fatal = event;
                    // The fatal error decides now; the wait for session.started is over.
                    clearTimeout(this.#startTimer);
                    this.#stopFill();
                    this.stopSending();
                    this.waitForServerClose(SERVER_CLOSE_TIMEOUT_MS);
                }
                return;
            default:
                this.push(event);
        }
    }

    #start(event: DuplexSessionStartedEvent): void {
        this.#started = true;
        clearTimeout(this.#startTimer);
        // Read defensively: field types are not checked at runtime.
        const started = event as Partial<Record<keyof DuplexSessionStartedEvent, unknown>>;
        if (typeof started.session_id === "string") {
            this.#sessionId = started.session_id;
        }
        const limits = isRecord(started.limits) ? started.limits : {};
        this.#maxTextBytes = positive(limits.max_text_bytes) ?? DEFAULT_MAX_TEXT_BYTES;
        this.#maxMessageBytes = positive(limits.max_message_bytes) ?? DEFAULT_MAX_MESSAGE_BYTES;

        const audio = isRecord(started.audio) ? started.audio : {};
        const encoding = isEncoding(audio.encoding) ? audio.encoding : this.#requestedEncoding;
        const rate = positive(audio.sample_rate) ?? positive(this.#requestedRate) ?? 0;
        this.#bytesPerMs = ((encoding === "mulaw" ? 1 : 2) * rate) / 1000;
        this.#silenceByte = encoding === "mulaw" ? 0xff : 0;

        if (this.#silenceFill && this.#bytesPerMs > 0) {
            this.#resetFillCount();
            this.#fillTimer = setInterval(() => this.#fill(), FILL_TICK_MS);
        }
    }

    protected serverClosed(code: number, reason: string, droppedByClient: boolean): void {
        const closeCode = droppedByClient ? undefined : code;
        const fatal = this.#fatal;
        if (fatal !== undefined) {
            this.end(
                new DuplexError({
                    message: fatal.message,
                    code: fatal.code,
                    recoverable: fatal.recoverable,
                    closeCode,
                    sessionId: this.#sessionId,
                    rawResponse: this.rawResponse,
                    cause: this.#lostCause(closeCode),
                }),
            );
            return;
        }
        if (droppedByClient || (code === 1000 && this.#started)) {
            // A close the server ended with 1000, or a close of ours the server did not answer in time.
            this.end();
            return;
        }
        // Any other code, or any close before session.started (1000 included).
        // Only a fatal error event, handled above, gives code and recoverable.
        this.end(
            new DuplexError({
                message: reason || `The connection closed unexpectedly (code ${code}).`,
                closeCode: code,
                sessionId: this.#sessionId,
                rawResponse: this.rawResponse,
                cause: this.#lostCause(code),
            }),
        );
    }

    protected ended(): void {
        clearTimeout(this.#startTimer);
        this.#stopFill();
    }

    // ----- audio -----------------------------------------------------------

    protected audioFrame(item: unknown): Uint8Array | undefined {
        if (!isBytes(item)) {
            throw this.#error("An item of the audio source is not bytes (a typed array, Buffer or ArrayBuffer).");
        }
        const data = toUint8Array(item);
        if (data.byteLength === 0) {
            return undefined;
        }
        const frame = encode({ type: "audio", data });
        if (frame.byteLength > this.#maxMessageBytes) {
            throw this.#error(
                `An audio chunk of ${data.byteLength} bytes makes a frame of ${frame.byteLength} bytes; ` +
                    `the session takes at most ${this.#maxMessageBytes}. Send chunks of 20 to 100 ms.`,
            );
        }
        if (this.#bytesPerMs > 0) {
            this.#sentMs += data.byteLength / this.#bytesPerMs;
        }
        return frame;
    }

    protected audioDone(): void {
        // The end of the call: close, and read what the server sends until it closes.
        this.#sourceEnded = true;
        this.#stopFill();
        this.closeConnection(SERVER_CLOSE_TIMEOUT_MS);
    }

    protected serverFailurePending(): boolean {
        return this.#fatal !== undefined;
    }

    // ----- silence fill ----------------------------------------------------

    #resetFillCount(): void {
        this.#baseline = performance.now();
        this.#sentMs = 0;
    }

    #fill(): void {
        if (this.#listenPaused || this.#sourceEnded || this.#fatal !== undefined || !this.isOpen) {
            return;
        }
        const lag = performance.now() - this.#baseline - this.#sentMs;
        if (lag <= FILL_MAX_LAG_MS) {
            return;
        }
        const ms = Math.min(100, Math.max(20, 20 * Math.floor((lag - FILL_MAX_LAG_MS) / 20)));
        const data = new Uint8Array(Math.round(ms * this.#bytesPerMs)).fill(this.#silenceByte);
        this.#sentMs += ms;
        this.sendFrame(encode({ type: "audio", data })).catch(() => {
            // The connection is going away; its close ends the session.
        });
    }

    #stopFill(): void {
        clearInterval(this.#fillTimer);
        this.#fillTimer = undefined;
    }
}

/** `session.start`, built field by field from the documented fields; a field left out is not sent. */
function sessionStartFrame(request: DuplexRequest): Uint8Array {
    const audio = request?.audio;
    if (audio?.encoding == null || audio?.sample_rate == null) {
        throw new DuplexError({
            message: "The request needs audio.encoding and audio.sample_rate; nothing was sent.",
        });
    }
    const message = dropUndefined({
        type: "session.start",
        audio: dropUndefined({
            encoding: audio.encoding,
            sample_rate: audio.sample_rate,
            output_sample_rate: audio.output_sample_rate,
            noise_cancellation: audio.noise_cancellation,
        }),
        voice: nonEmpty({ reference_id: request.voice?.reference_id }),
        language: request.language,
        keyterms: request.keyterms?.length ? request.keyterms : undefined,
        turns: nonEmpty({
            eager: request.turns?.eager,
            backchannel: request.turns?.backchannel,
            interim: request.turns?.interim,
            speech_started: request.turns?.speech_started,
            transcription: request.turns?.transcription,
            eagerness: request.turns?.eagerness,
        }),
        own_speech: request.own_speech,
        backchannel: nonEmpty({ strength: request.backchannel?.strength }),
        playback: nonEmpty({ delay_ms: request.playback?.delay_ms }),
        session_ending: request.session_ending,
    });
    try {
        return encode(message, { ignoreUndefined: true });
    } catch (error) {
        throw new DuplexError({
            message: `Could not encode session.start as MessagePack: ${toError(error).message}`,
            cause: error,
        });
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object";
}

function isEncoding(value: unknown): value is "pcm_s16le" | "mulaw" {
    return value === "pcm_s16le" || value === "mulaw";
}

function positive(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function nonEmpty(value: Record<string, unknown>): Record<string, unknown> | undefined {
    const cleaned = dropUndefined(value);
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function dropUndefined(value: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}

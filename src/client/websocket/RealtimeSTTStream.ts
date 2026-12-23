import { encode, decode } from "@msgpack/msgpack";
import type { RawResponse } from "../../core/fetcher/RawResponse.js";
import { RealtimeSTTError } from "../../errors/RealtimeSTTError.js";
import { RealtimeSession, isBytes, toError, toUint8Array, type RealtimeFailure } from "./realtimeSession.js";
import type {
    RealtimeSTTAudioInput,
    RealtimeSTTConfigureRequest,
    RealtimeSTTContextItem,
    RealtimeSTTControlMessage,
    RealtimeSTTErrorEvent,
    RealtimeSTTEvent,
    RealtimeSTTModel,
    RealtimeSTTRequest,
    RealtimeSTTResults,
    RealtimeSTTSessionDoneEvent,
    RealtimeSTTSessionStartedEvent,
    RealtimeSTTTurnDetection,
} from "./realtimeSTTTypes.js";

/** The model of a session whose request names none. */
export const DEFAULT_REALTIME_STT_MODEL: RealtimeSTTModel = "transcribe-stream-2";

/** An earlier name of transcribe-stream-1 that the API still takes. */
const STREAM_1_LEGACY_NAME = "transcribe-1-pro-realtime";

/** The asked/serving model pairs already announced by #warnIfOtherModel. */
const warnedOtherModel = new Set<string>();
/** When this many pairs are remembered they are forgotten, and a pair can be announced again. */
const MAX_WARNED_PAIRS = 100;

const SERVER_EVENT_TYPES: ReadonlySet<string> = new Set<RealtimeSTTEvent["type"]>([
    "session_started",
    "speech_start",
    "user_turn_taken",
    "draft",
    "eager_end_of_turn",
    "turn_resumed",
    "user_backchannel",
    "committed",
    "vad",
    "eot_prob",
    "configured",
    "progress",
    "error",
    "session_done",
]);

/** @internal */
export interface RealtimeSTTConnectParams {
    url: string;
    headers: Record<string, string>;
}

/** @internal The first message of a session, built from a {@link RealtimeSTTRequest}. */
export function buildConfigMessage(request: RealtimeSTTRequest): Record<string, unknown> {
    const turnDetection: RealtimeSTTTurnDetection =
        typeof request.turn_detection === "string"
            ? { mode: request.turn_detection }
            : { ...request.turn_detection };
    if (request.eager !== undefined) {
        turnDetection.eager = request.eager;
    }

    const results: RealtimeSTTResults = { ...request.results };
    if (request.drafts !== undefined) {
        results.drafts = request.drafts;
    }
    if (request.diarize !== undefined) {
        results.diarize = request.diarize;
    }
    if (request.text_format !== undefined) {
        results.text_format = request.text_format;
    }
    if (request.primary_speaker !== undefined) {
        results.primary_speaker = request.primary_speaker;
    }
    if (request.verbatim !== undefined) {
        results.verbatim = request.verbatim;
    }
    if (request.diarization_mode !== undefined) {
        results.diarization_mode = request.diarization_mode;
    }

    const context = { ...request.context };
    if (request.terms !== undefined) {
        context.terms = request.terms;
    }

    return dropUndefined({
        type: "config",
        audio: { format: "pcm_s16le", sample_rate: request.sample_rate ?? 16000, channels: 1 },
        turn_detection: nonEmpty(turnDetection),
        results: nonEmpty(results),
        context: nonEmpty(context),
        language_hints: request.language_hints,
        client_reference_id: request.client_reference_id,
    });
}

/** @internal Encodes one client message as a MessagePack map. Audio bytes become MessagePack `bin`. */
export function encodeClientMessage(message: Record<string, unknown> | RealtimeSTTControlMessage): Uint8Array {
    return encode(message, { ignoreUndefined: true });
}

/**
 * @internal Decodes one server frame. Returns `undefined` for anything that is
 * not a message type this SDK knows, so new server messages are skipped.
 */
export function decodeServerEvent(frame: Uint8Array): RealtimeSTTEvent | undefined {
    let message: unknown;
    try {
        message = decode(frame);
    } catch {
        return undefined;
    }
    if (message == null || typeof message !== "object") {
        return undefined;
    }
    const type = (message as { type?: unknown }).type;
    if (typeof type !== "string" || !SERVER_EVENT_TYPES.has(type)) {
        return undefined;
    }
    const event = message as RealtimeSTTEvent;
    if (event.type === "committed" && event.user_turn == null) {
        event.user_turn = true;
    }
    return event;
}

/**
 * A realtime speech-to-text session.
 *
 * Iterate it to read the server's events; it ends after `session_done`. Call
 * its methods to send control messages while the session runs. Leaving a
 * `for await` loop early closes the connection.
 *
 * It throws {@link RealtimeSTTError} when the session fails, an API error such
 * as `UnauthorizedError` when the connection is refused, and the audio
 * source's own error when the audio source fails.
 *
 * @remarks
 * **Node.js only**: uses the `ws` package, like the realtime text-to-speech client.
 *
 * **Stopping the audio source**: whenever the session ends (`close()`, leaving
 * the loop, an error, an abort, `session_done`), the stream calls `return()` on
 * the audio source's iterator once, and does not wait for it. An iterator whose
 * `return()` releases a pending read stops at once. An async generator cannot:
 * its `return()` only runs after the `await` it is suspended on settles, so a
 * generator blocked on a read that never completes stays blocked, and its
 * `finally` block does not run. To stop such a source, end what it is waiting
 * for yourself (stop the recorder, destroy the stream it reads, or abort a
 * signal the generator races its read against) when you close the session.
 *
 * @example
 * ```typescript
 * const stream = client.speechToText.convertRealtime(
 *     { model: "transcribe-stream-2", drafts: true, diarize: false },
 *     microphone(),
 * );
 * for await (const event of stream) {
 *     if (event.type === "committed") console.log(event.text);
 * }
 * ```
 */
export class RealtimeSTTStream implements AsyncIterableIterator<RealtimeSTTEvent> {
    readonly #session: STTSession;

    /** @internal Use `client.speechToText.convertRealtime()`. */
    constructor(params: {
        connect: () => Promise<RealtimeSTTConnectParams>;
        request: RealtimeSTTRequest;
        /** The model the handshake asks for. Default: the request's, else the default model. */
        model?: RealtimeSTTModel | undefined;
        audio: Iterable<RealtimeSTTAudioInput> | AsyncIterable<RealtimeSTTAudioInput>;
        abortSignal?: AbortSignal | undefined;
        connectTimeoutMs?: number | undefined;
    }) {
        this.#session = new STTSession(params);
    }

    /**
     * The server's response to the WebSocket handshake: its status and headers,
     * for example `rawResponse.headers.get("x-fish-trace-id")`. Include that ID
     * when you contact support about a session.
     *
     * `undefined` until the server answers the handshake with an upgrade
     * response, which is before the first event is yielded, and it stays
     * `undefined` when the server refuses the handshake with an HTTP error. It
     * stays set after the session has ended or failed. It is the response as
     * received, so it does not by itself mean that the session opened.
     */
    public get rawResponse(): RawResponse | undefined {
        return this.#session.rawResponse;
    }

    // ----- reading ---------------------------------------------------------

    public next(): Promise<IteratorResult<RealtimeSTTEvent>> {
        return this.#session.next();
    }

    /** Called when a `for await` loop is left early. Closes the connection. */
    public async return(): Promise<IteratorResult<RealtimeSTTEvent>> {
        await this.close();
        return { done: true, value: undefined };
    }

    public [Symbol.asyncIterator](): this {
        return this;
    }

    // ----- control messages ------------------------------------------------

    /** Commits the open turn now (`reason: "finalize"`). Use it for push-to-talk in manual mode. */
    public finalize(): Promise<void> {
        return this.send({ type: "finalize" });
    }

    /**
     * Tells the server whether your voice agent is speaking. While it is, a short
     * acknowledgement from the user gives `user_backchannel` instead of
     * `user_turn_taken`. Send it only when the value changes.
     */
    public agentSpeaking(speaking: boolean): Promise<void> {
        return this.send({ type: "agent_speaking", speaking });
    }

    /**
     * Adds conversation context, oldest first: typically each line your agent
     * speaks, as an `assistant` item. Committed user turns are added by the server.
     */
    public addContext(items: RealtimeSTTContextItem[], options: { resetHistory?: boolean | undefined } = {}): Promise<void> {
        return this.send({
            type: "context_add",
            items,
            ...(options.resetHistory !== undefined ? { reset_history: options.resetHistory } : {}),
        });
    }

    /**
     * Changes settings during the session. The server answers with a `configured` event.
     * `results.verbatim` is set when the session starts: changing it here has no effect on
     * the output and may be rejected.
     */
    public configure(update: RealtimeSTTConfigureRequest): Promise<void> {
        // `type` last: a stray `type` on the update must not change the message.
        return this.send({ ...update, type: "configure" });
    }

    /** Keeps an idle session open. A session closes after 30 seconds without any client message. */
    public keepalive(): Promise<void> {
        return this.send({ type: "keepalive" });
    }

    /**
     * Sends a control message. Resolves once it is handed to the connection.
     *
     * @throws {RealtimeSTTError} If the session has ended, or the message
     * cannot be encoded as MessagePack (the session then goes on).
     */
    public async send(message: RealtimeSTTControlMessage): Promise<void> {
        let frame: Uint8Array;
        try {
            frame = encodeClientMessage(message);
        } catch (error) {
            throw encodingError("the message", error);
        }
        await this.#session.sendControl(frame);
    }

    /**
     * Ends the session and closes the connection. Events not read yet are
     * dropped, and a pending or later read reports the end of the stream.
     * Safe to call more than once.
     *
     * The audio source is told to stop through its iterator's `return()`, which
     * is not awaited: `close()` resolves when the connection is closed, whatever
     * the source does. See the class remarks for sources that `return()` cannot stop.
     */
    public close(): Promise<void> {
        return this.#session.close();
    }
}

/** What a realtime speech-to-text session sends, and how it reads the server. */
class STTSession extends RealtimeSession<RealtimeSTTEvent> {
    #sessionDone: RealtimeSTTSessionDoneEvent | undefined;
    #fatalError: RealtimeSTTErrorEvent | undefined;
    /** `server_restarting`, when it is the last message before the server closes. */
    #restarting: RealtimeSTTErrorEvent | undefined;
    /** The model the handshake asks for. */
    readonly #model: RealtimeSTTModel;

    constructor(params: {
        connect: () => Promise<RealtimeSTTConnectParams>;
        request: RealtimeSTTRequest;
        model?: RealtimeSTTModel | undefined;
        audio: Iterable<RealtimeSTTAudioInput> | AsyncIterable<RealtimeSTTAudioInput>;
        abortSignal?: AbortSignal | undefined;
        connectTimeoutMs?: number | undefined;
    }) {
        super(params);
        // As the server reads the header: without the spaces and tabs around it.
        this.#model = (params.model ?? params.request.model ?? DEFAULT_REALTIME_STT_MODEL).replace(
            /^[\t ]+|[\t ]+$/g,
            "",
        );
        this.begin(
            params.connect,
            () => {
                try {
                    return encodeClientMessage(buildConfigMessage(params.request));
                } catch (error) {
                    throw encodingError("the session config", error);
                }
            },
            params.audio,
        );
    }

    /** Sends a control message once the config has been sent. */
    async sendControl(frame: Uint8Array): Promise<void> {
        try {
            await this.firstFrameHandedOver;
            await this.sendFrame(frame);
        } catch {
            throw new RealtimeSTTError({ message: "The realtime session is closed." });
        }
    }

    protected failure({ message, cause }: RealtimeFailure): Error {
        return new RealtimeSTTError({ message, ...(cause !== undefined ? { cause } : {}) });
    }

    protected decode(frame: Uint8Array): RealtimeSTTEvent | undefined {
        return decodeServerEvent(frame);
    }

    protected audioFrame(item: unknown): Uint8Array {
        try {
            return encodeClientMessage(
                isBytes(item)
                    ? { type: "audio", data: toUint8Array(item) }
                    : (item as RealtimeSTTControlMessage),
            );
        } catch (error) {
            // Handled like a failing source, so that it does not replace a
            // server error that is waiting for the close.
            throw encodingError("an item of the audio stream", error);
        }
    }

    protected audioDone(): Promise<void> {
        return this.sendFrame(AUDIO_DONE);
    }

    protected serverFailurePending(): boolean {
        return this.#fatalError !== undefined;
    }

    /**
     * The API does not refuse a model name it does not know: it serves the
     * session with transcribe-stream-1 and bills it as such, so a misspelled
     * name would otherwise go unnoticed. The legacy name of
     * transcribe-stream-1 is served by it on purpose. Each pair of asked and serving model
     * is announced once per loaded copy of the SDK.
     */
    #warnIfOtherModel(event: RealtimeSTTSessionStartedEvent): void {
        const served = event.config?.model;
        if (typeof served !== "string" || served === this.#model) {
            return;
        }
        if (this.#model === STREAM_1_LEGACY_NAME && served === "transcribe-stream-1") {
            return;
        }
        const pair = `${this.#model}\n${served}`;
        if (warnedOtherModel.has(pair)) {
            return;
        }
        if (warnedOtherModel.size >= MAX_WARNED_PAIRS) {
            // A service that passes on model names from its own callers: do not grow without limit.
            warnedOtherModel.clear();
        }
        warnedOtherModel.add(pair);
        // The notice must never fail the session where the runtime has no process.emitWarning.
        if (typeof process === "undefined" || typeof process.emitWarning !== "function") {
            return;
        }
        process.emitWarning(
            `The realtime speech-to-text session was asked for model '${this.#model}' and is served by ` +
                `'${served}': the API serves a model name it does not know with 'transcribe-stream-1'. ` +
                `Check the spelling of the model option.`,
            { code: "FISH_AUDIO_OTHER_MODEL_SERVED" },
        );
    }

    protected receive(event: RealtimeSTTEvent): void {
        this.#restarting = undefined;
        switch (event.type) {
            case "session_started":
                this.#warnIfOtherModel(event);
                this.push(event);
                this.markStarted();
                return;
            case "session_done":
                // Held until the connection is closed, so the consumer never
                // sees the end of the session with the socket still open.
                this.#sessionDone = event;
                this.closeConnection();
                return;
            case "error":
                if (event.recoverable) {
                    // The one recoverable error that the server follows with a
                    // close (1012): it then explains the close. Any other
                    // recoverable error says nothing about a later close.
                    if (event.error_type === "server_restarting") {
                        this.#restarting = event;
                    }
                    this.push(event);
                } else {
                    // The server closes next, and its close code completes the
                    // error, so wait for it instead of closing from this side.
                    this.#fatalError = event;
                    this.waitForServerClose();
                }
                return;
            default:
                this.push(event);
        }
    }

    protected serverClosed(code: number, reason: string, droppedByClient: boolean): void {
        if (this.#sessionDone !== undefined) {
            this.push(this.#sessionDone);
            this.end();
            return;
        }
        const closeCode = droppedByClient ? undefined : code;
        const error = this.#fatalError ?? (code === 1000 ? undefined : this.#restarting);
        if (error !== undefined) {
            this.end(
                new RealtimeSTTError({
                    message: `${error.error_type}: ${error.message}`,
                    statusCode: error.code,
                    errorType: error.error_type,
                    requestId: error.request_id,
                    recoverable: error.recoverable,
                    closeCode,
                }),
            );
        } else if (code === 1000) {
            // The session's normal end is session_done (handled above), not the
            // close code: without it the transcript may be incomplete.
            this.end(
                new RealtimeSTTError({
                    message: `The realtime connection closed before session_done (code 1000${reason ? `: ${reason}` : ""}): the transcript may be incomplete.`,
                    closeCode,
                }),
            );
        } else {
            this.end(
                new RealtimeSTTError({
                    message: `The realtime connection closed unexpectedly (code ${code}${reason ? `: ${reason}` : ""}).`,
                    closeCode,
                }),
            );
        }
    }
}

const AUDIO_DONE = encodeClientMessage({ type: "audio_done" });

function encodingError(what: string, cause: unknown): RealtimeSTTError {
    return new RealtimeSTTError({
        message: `Could not encode ${what} as MessagePack: ${toError(cause).message}`,
        cause,
    });
}

function nonEmpty<T extends object>(value: T): T | undefined {
    const cleaned = dropUndefined(value as Record<string, unknown>);
    return Object.keys(cleaned).length > 0 ? (cleaned as T) : undefined;
}

function dropUndefined(value: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}

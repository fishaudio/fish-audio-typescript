import { INSPECT, unlisted } from "../../http/credentials.js";
import { getKeyAdvice } from "../../http/keyAdvice.js";
import { onAbort } from "./abortListener.js";
import WebSocket from "ws";
import type { ClientRequest, IncomingMessage } from "node:http";
import { encode, decode } from "@msgpack/msgpack";
import { Emitter } from "./emitter.js";
import { isError } from "../../core/node.js";
import type { TTSRequest } from "../../api/resources/textToSpeech/requests/TTSRequest.js";
import { TTS_ENCODE_OPTIONS } from "../../api/resources/textToSpeech/serialize.js";
import { notifyStreamEnd } from "./streamEnd.js";
import { startConnectTimer } from "./connectTimer.js";
import { handshakeError, readRefusalBody, upgradeResponse } from "./handshakeResponse.js";
import type { RawResponse } from "../../core/fetcher/RawResponse.js";
import { RealtimeTTSError } from "../../errors/RealtimeTTSError.js";

/** How long `close()` waits for the server's close frame before dropping the connection. */
const CLOSE_TIMEOUT_MS = 1000;

export class StartEvent {
    readonly event = "start";
    readonly request: TTSRequest;

    constructor(request: TTSRequest) {
        this.request = request;
    }

    toJSON() {
        return {
            event: this.event,
            request: this.request,
        };
    }
}

export class TextEvent {
    readonly event = "text";
    readonly text: string;

    constructor(text: string) {
        this.text = text;
    }

    toJSON() {
        return {
            event: this.event,
            text: this.text,
        };
    }
}

export class FlushEvent {
    readonly event = "flush";

    toJSON() {
        return {
            event: this.event,
        };
    }
}

export class CloseEvent {
    readonly event = "stop";

    toJSON() {
        return { event: this.event };
    }
}

type WebSocketMessage = StartEvent | TextEvent | FlushEvent | CloseEvent;

/**
 * Events emitted by the RealtimeConnection.
 */
export enum RealtimeEvents {
    /** Emitted when audio chunk is received */
    AUDIO_CHUNK = "audio_chunk",
    /** Emitted when an error occurs */
    ERROR = "error",
    /** Emitted when the WebSocket connection is opened */
    OPEN = "open",
    /**
     * Emitted once when a stream is over: the server finished it, the server
     * failed it, the text source threw, or the connection closed. A failure
     * comes first as ERROR; a stream the caller closed ends with CLOSE alone.
     * Nothing of that stream follows it. Only after a stream the server
     * finished does the connection stay open for another `StartEvent`; after a
     * failure the SDK closes it, because the protocol has no stream id that
     * would tell a late message of the failed stream from one of the next.
     */
    CLOSE = "close",
}

/**
 * Manages a real-time Text-to-Speech WebSocket connection.
 *
 * @remarks
 * **Node.js only**: This class uses Node.js-specific WebSocket implementation.
 *
 * @example
 * ```typescript
 * const connection = await client.textToSpeech.convertRealtime(
 *     { text: "", reference_id: "your_model_id" },
 *     ["Hello, ", "world!"],
 *     "s3-pro",
 * );
 *
 * connection.on(RealtimeEvents.OPEN, () => {
 *     console.log("WebSocket opened");
 * });
 *
 * connection.on(RealtimeEvents.AUDIO_CHUNK, (data) => {
 *     console.log("Audio chunk received");
 * });
 *
 * connection.on(RealtimeEvents.ERROR, (error) => {
 *     console.error("Error:", error);
 * });
 *
 * connection.on(RealtimeEvents.CLOSE, () => {
 *     console.log("WebSocket closed");
 * });
 * ```
 */
export class RealtimeConnection {
    private websocket: WebSocket | null = null;
    private closeTimerArmed = false;
    private eventEmitter = new Emitter();
    /** A stream has been started and CLOSE has not been emitted for it yet. */
    private streaming = true;
    private closedByCaller = false;
    private socketFailed = false;
    /** The response to the WebSocket handshake, once it arrived. */
    private rawResponse: RawResponse | undefined;
    /** A refusal of the handshake whose body is still being read. */
    private refusal: IncomingMessage | undefined;

    constructor() {
        // The socket holds its handshake request, with the Authorization header, and so does a
        // refusal: not listed, so loggers skip them.
        unlisted(this, "websocket", "refusal");
    }

    static {
        // Printed without the socket, whose handshake request holds the Authorization header.
        // Set on the prototype, not declared, so the class's type does not change.
        Object.defineProperty(RealtimeConnection.prototype, INSPECT, {
            value(this: RealtimeConnection): string {
                return `RealtimeConnection { streaming: ${this.streaming} }`;
            },
            configurable: true,
            writable: true,
        });
    }

    /**
     * @internal
     * Used internally by TextToSpeechWebSocket to attach the WebSocket after connection is created.
     *
     * @param url - The address the WebSocket connects to, for the handshake response on errors.
     * @param connectTimeoutMs - How long the connection may take to open. Default: 30 s.
     * @param startedAt - When the opening started (`performance.now()`); the limit counts from then.
     * @param abortSignal - Ends the connection when aborted, from now until the socket closes.
     */
    public setWebSocket(
        websocket: WebSocket,
        url: string = "",
        connectTimeoutMs?: number,
        startedAt?: number,
        abortSignal?: AbortSignal,
    ): void {
        this.websocket = websocket;
        let connectTimer: ReturnType<typeof setTimeout> | undefined;

        this.websocket.on("upgrade", (response: IncomingMessage) => {
            this.rawResponse = upgradeResponse(url, response);
        });

        // A handshake answered with an HTTP response instead of an upgrade is
        // reported as realtime speech to text reports it: the class for its
        // status (UnauthorizedError for 401), with the API's reason, the body
        // and the response headers. Without this listener, `ws` would emit a
        // plain "Unexpected server response: 401".
        //
        // Two rules while its body is being read (at most one second):
        // - After the caller's close(), nothing but CLOSE: the refusal is dropped.
        // - Otherwise the refusal is the stream's one ERROR, then CLOSE: a socket
        //   error or close meanwhile ends the body read, and the refusal is
        //   reported with what was read.
        // The events are emitted outside the promise chain, so a missing or
        // throwing ERROR listener throws an uncaught exception, as the `ws`
        // error did, not an unhandled rejection.
        this.websocket.on("unexpected-response", (request: ClientRequest, response: IncomingMessage) => {
            // The server has answered: the refusal is the stream's error, not the limit.
            clearTimeout(connectTimer);
            this.refusal = response;
            void readRefusalBody(response).then(({ body, complete }) => {
                request.destroy();
                process.nextTick(() => this.endRefused(url, body, complete));
            });
        });

        // If WebSocket is already open, emit OPEN event immediately
        if (this.websocket.readyState === WebSocket.OPEN) {
            this.eventEmitter.emit(RealtimeEvents.OPEN);
        } else {
            // Otherwise, wait for the open event
            connectTimer = startConnectTimer(
                connectTimeoutMs,
                (message) => {
                    if (!this.streaming || this.closedByCaller) return;
                    this.endStream(this.streamError(message));
                },
                startedAt,
            );
            const emitOpen = () => {
                clearTimeout(connectTimer);
                this.eventEmitter.emit(RealtimeEvents.OPEN);
            };
            this.websocket.once("open", emitOpen);
            this.websocket.once("close", () => {
                clearTimeout(connectTimer);
                this.websocket?.off("open", emitOpen);
            });
        }

        this.websocket.on("message", (data: WebSocket.RawData, isBinary: boolean) => {
            // A message counts only while its stream is live: not after the
            // stream ended, and not after the caller called close().
            if (!isBinary || !this.streaming || this.closedByCaller) return;

            let message: { event?: unknown; audio?: unknown };
            try {
                const bytes: Uint8Array | Buffer = Array.isArray(data)
                    ? Buffer.concat(data)
                    : Buffer.isBuffer(data)
                        ? data
                        : new Uint8Array(data as ArrayBuffer);
                const decoded: unknown = decode(bytes);
                if (!decoded || typeof decoded !== "object") return;
                message = decoded;
            } catch (err) {
                // The decoder's own error, as it is.
                this.endStream(toError(err));
                return;
            }

            // Listeners run outside the try block: an exception thrown by a
            // listener is the listener's own, not a message that failed to decode.
            if (message.event === "audio") {
                if (message.audio instanceof Uint8Array) {
                    this.eventEmitter.emit(RealtimeEvents.AUDIO_CHUNK, message.audio);
                }
            } else if (message.event === "finish" || message.event === "error") {
                this.endStream(this.failureOf(message));
            }
        });

        this.websocket.on("error", (error: Error) => {
            // Here too: an ERROR listener that throws keeps "close" from coming.
            clearTimeout(connectTimer);
            // Nothing after a stream's CLOSE, and nothing the caller's own
            // close() caused, such as a close during the handshake.
            if (!this.streaming || this.closedByCaller) return;
            // A refusal is being read: it is the stream's error, not this one.
            if (this.refusal) return;
            this.socketFailed = true;
            // Its close event can come much later: the text source is stopped now.
            notifyStreamEnd(this);
            // The socket's own error, as it is (a system error such as
            // ECONNREFUSED, an AggregateError, a TLS error).
            this.eventEmitter.emit(RealtimeEvents.ERROR, error);
        });

        this.websocket.on("close", (code: number) => {
            if (!this.streaming) return;
            // Closed while a refusal's body was being read: unless the caller
            // closed, the end of that read reports the refusal.
            if (this.refusal && !this.closedByCaller) return;
            this.refusal = undefined;
            // A stream cut short by the connection is a failure, unless the
            // caller closed it or the socket's own error was already emitted.
            const cutShort = !this.closedByCaller && !this.socketFailed;
            this.endStream(
                cutShort
                    ? this.streamError(`WebSocket closed before the stream finished (code ${code})`, { closeCode: code })
                    : undefined,
            );
        });

        // Last, so that the socket's own listeners are in place when an abort terminates it.
        if (abortSignal) {
            const abort = () => this.abort(abortSignal.reason);
            const stopListening = onAbort(abortSignal, abort);
            websocket.once("close", stopListening);
            // Aborted since the caller's check: the listener above missed it.
            if (abortSignal.aborted) abort();
        }
    }

    /** The failure a `finish` or `error` message reports, if any. */
    private failureOf(message: { event?: unknown; reason?: unknown; message?: unknown; error?: unknown }): Error | undefined {
        if (message.event === "finish" && message.reason !== "error") return undefined;
        const text = message.event === "error" ? message.error : message.message;
        return this.streamError(typeof text === "string" ? text : "WebSocket error");
    }

    /** A failure of the stream after the connection was made, with the handshake response. */
    private streamError(message: string, details: { closeCode?: number } = {}): RealtimeTTSError {
        return new RealtimeTTSError({ message, ...details, rawResponse: this.rawResponse });
    }

    /**
     * Ends the stream with the refusal of its handshake, once. After the
     * caller's close() the refusal is dropped; the socket's close event then
     * ends the stream with CLOSE alone.
     */
    private endRefused(url: string, body: unknown, complete: boolean): void {
        const response = this.refusal;
        if (!response || !this.streaming || this.closedByCaller) return;
        this.refusal = undefined;
        this.endStream(handshakeError(url, response, body, complete, getKeyAdvice(this.websocket)));
    }

    /**
     * @internal
     * Ends the current stream because its start or its text could not be
     * sent, or its text source threw: ERROR with that error, then CLOSE.
     */
    public failStream(error: unknown): void {
        if (!this.streaming) return;
        this.endStream(toError(error));
    }

    /**
     * The caller's abort signal fired: the connection is dropped at once and
     * nothing more of the stream is emitted. A stream that is running ends
     * with ERROR (the signal's reason, as realtime speech to text throws it;
     * a reason that is not an Error is wrapped, with the reason as `cause`),
     * then CLOSE. A connection with no stream running closes without events.
     *
     * The two events are emitted on a later turn of the event loop
     * (`setImmediate`), so that an abort while `convertRealtime()` is
     * handing over the connection, or from inside a listener, reaches
     * listeners attached right after it, and after every listener of the
     * event being emitted.
     */
    private abort(reason: unknown): void {
        // Not after the caller's close(), and not after the socket's own error,
        // which was the stream's ERROR; its close event still brings CLOSE.
        const running = this.streaming && !this.closedByCaller && !this.socketFailed;
        // As after close(): the socket's own error and close are not reported,
        // and a refusal whose body is still arriving is dropped.
        this.closedByCaller = true;
        this.refusal = undefined;
        this.websocket?.terminate();
        if (!running) return;
        this.streaming = false;
        notifyStreamEnd(this);
        setImmediate(() => {
            try {
                this.eventEmitter.emit(RealtimeEvents.ERROR, abortError(reason));
            } finally {
                this.eventEmitter.emit(RealtimeEvents.CLOSE);
            }
        });
    }

    /**
     * Ends the current stream: ERROR if it failed, then CLOSE.
     *
     * After a stream the server finished, the socket stays open, because the
     * API accepts another `start` on it, but it no longer keeps the Node.js
     * process alive. After a failure the socket is dropped: the protocol has
     * no stream id, so a late message of the failed stream could not be told
     * from a message of the next one, and after a text source failure the
     * server would wait for the rest of the text. `terminate()`, not
     * `close()`: the stream is abandoned, and `close()` would keep the process
     * alive while it waits up to 30 s for the server's close frame.
     */
    private endStream(failure: Error | undefined): void {
        this.streaming = false;
        if (failure) {
            this.websocket?.terminate();
        } else {
            this.socket()?.unref();
        }
        notifyStreamEnd(this);
        try {
            if (failure) {
                this.eventEmitter.emit(RealtimeEvents.ERROR, failure);
            }
        } finally {
            this.eventEmitter.emit(RealtimeEvents.CLOSE);
        }
    }

    /** The TCP socket under the WebSocket. `ws` has no public accessor for it. */
    private socket(): { ref(): void; unref(): void } | undefined {
        return (this.websocket as unknown as { _socket?: { ref(): void; unref(): void } | null } | null)?._socket ?? undefined;
    }

    /**
     * Attaches an event listener for the specified event.
     *
     * @param event - The event to listen for (use RealtimeEvents enum)
     * @param listener - The callback function to execute when the event fires
     *
     * @example
     * ```typescript
     * connection.on(RealtimeEvents.OPEN, () => {
     *     console.log("WebSocket opened");
     * });
     *
     * connection.on(RealtimeEvents.AUDIO_CHUNK, (data) => {
     *     console.log("Audio chunk received");
     * });
     *
     * connection.on(RealtimeEvents.ERROR, (error) => {
     *     console.error("Error:", error);
     * });
     *
     * connection.on(RealtimeEvents.CLOSE, () => {
     *     console.log("WebSocket closed");
     * });
     * ```
     */
    public on(event: RealtimeEvents.AUDIO_CHUNK, listener: (chunk: Uint8Array) => void): void;
    public on(event: RealtimeEvents.ERROR, listener: (error: Error) => void): void;
    public on(event: RealtimeEvents.OPEN | RealtimeEvents.CLOSE, listener: () => void): void;
    public on(event: RealtimeEvents, listener: (...args: unknown[]) => void): void;
    public on(event: RealtimeEvents, listener: (...args: any[]) => void): void {
        this.eventEmitter.on(event, listener);
    }

    /**
     * Removes an event listener for the specified event.
     *
     * @param event - The event to stop listening for
     * @param listener - The callback function to remove
     *
     * @example
     * ```typescript
     * const handler = (data) => console.log(data);
     * connection.on(RealtimeEvents.AUDIO_CHUNK, handler);
     *
     * // Later, remove the listener
     * connection.off(RealtimeEvents.AUDIO_CHUNK, handler);
     * ```
     */
    public off(event: RealtimeEvents.AUDIO_CHUNK, listener: (chunk: Uint8Array) => void): void;
    public off(event: RealtimeEvents.ERROR, listener: (error: Error) => void): void;
    public off(event: RealtimeEvents.OPEN | RealtimeEvents.CLOSE, listener: () => void): void;
    public off(event: RealtimeEvents, listener: (...args: unknown[]) => void): void;
    public off(event: RealtimeEvents, listener: (...args: any[]) => void): void {
        this.eventEmitter.off(event, listener);
    }

    /**
     * Sends a realtime message to the service.
     *
     * @throws {Error} If the WebSocket connection is not open
     */
    public send(message: WebSocketMessage): void {
        if (!this.websocket || this.websocket.readyState !== WebSocket.OPEN) {
            throw new Error("WebSocket is not connected");
        }

        const payload = encode(message.toJSON(), TTS_ENCODE_OPTIONS);
        this.websocket.send(payload);
        if (message.event === "start") {
            this.streaming = true;
            this.socket()?.ref();
        }
    }

    /**
     * Closes the WebSocket connection and cleans up resources.
     * This will terminate any ongoing text-to-speech conversion.
     *
     * @remarks
     * After calling close(), this connection cannot be reused.
     * Create a new connection if you need to start converting again.
     *
     */
    public close(): void {
        this.closedByCaller = true;
        const websocket = this.websocket;
        if (!websocket) return;
        websocket.close();
        // The text source is stopped now, not when the server has answered the close.
        notifyStreamEnd(this);
        if (websocket.readyState !== WebSocket.CLOSING || this.closeTimerArmed) return;
        // The closing handshake waits for the server's close frame, and the
        // ws library gives it 30 s. A server that has stopped reading never
        // gets ours, so the socket (and the process) would stay up that long.
        this.closeTimerArmed = true;
        const timer = setTimeout(() => websocket.terminate(), CLOSE_TIMEOUT_MS);
        // First, so that a CLOSE listener that throws cannot leave it running.
        websocket.prependOnceListener("close", () => clearTimeout(timer));
    }
}


/** The signal's reason as the ERROR value: an Error as it is, anything else wrapped. */
function abortError(reason: unknown): Error {
    try {
        if (isError(reason)) return reason;
    } catch {
        // A revoked Proxy throws on `instanceof`.
    }
    return new Error("The operation was aborted", { cause: reason });
}

/**
 * The error a failure is reported with. An Error, also one from another realm
 * (`node:vm`), is passed on as it is; any other thrown value is wrapped, with
 * the value as `cause`. The message is fixed: converting an unknown value to
 * text can itself throw. So can inspecting it (a revoked Proxy throws on
 * `instanceof`): then the value is left out, so that this never throws.
 */
function toError(error: unknown): Error {
    const message = "The text source threw a value that is not an Error";
    try {
        if (isError(error)) return error;
    } catch {
        return new Error(message);
    }
    return new Error(message, { cause: error });
}

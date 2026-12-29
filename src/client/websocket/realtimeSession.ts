import WebSocket from "ws";
import type { ClientRequest, IncomingMessage } from "node:http";
import type { RawResponse } from "../../core/fetcher/RawResponse.js";
import { onAbort } from "./abortListener.js";
import { FishAudioError } from "../../errors/FishAudioError.js";
import { getKeyAdvice } from "../../http/keyAdvice.js";
import { checkedHandshakeHeaders } from "./handshakeGuard.js";
import { openWebSocket } from "./openWebSocket.js";
import { startConnectTimer } from "./connectTimer.js";
import { handshakeError, readRefusalBody, upgradeResponse, type RefusalBody } from "./handshakeResponse.js";

// The machinery of a realtime session over one WebSocket whose frames are
// MessagePack maps, shared by realtime speech to text and Duplex: opening
// (with the connection deadline and handshake refusals), the first frame,
// reading events with backpressure, the audio source, and every way the
// session ends. What a session sends and how it reads the server's messages
// and close is the subclass's.

/**
 * Events held for a consumer that reads slowly. At this many, the session stops
 * reading from the socket, so the server sees backpressure instead of the SDK
 * buffering without limit. Messages already read from the socket are still
 * delivered, so the buffer can briefly hold a little more.
 */
const EVENT_BUFFER_SIZE = 256;

/** How long a closing connection may take before it is dropped. */
const CLOSE_TIMEOUT_MS = 1000;

/** Where a session connects, and the handshake headers it sends. */
export interface RealtimeConnect {
    url: string;
    headers: Record<string, string>;
}

/** A failure of the session's own, before the subclass gives it its error class. */
export interface RealtimeFailure {
    message: string;
    cause?: unknown;
    /** The connection had opened and was then lost. */
    lost?: boolean;
    /** The connection was not open within the connect timeout. */
    timedOut?: boolean;
}

/** An audio item: bytes in any typed array or `ArrayBuffer`, or a message the subclass knows. */
export type AudioSource = Iterable<unknown> | AsyncIterable<unknown>;

export abstract class RealtimeSession<E> {
    readonly #events: E[] = [];
    readonly #waiters: Array<{
        resolve: (result: IteratorResult<E>) => void;
        reject: (error: unknown) => void;
    }> = [];
    /** No more events will be added. */
    #ended = false;
    #error: unknown;
    #hasError = false;

    #websocket: WebSocket | undefined;
    #rawResponse: RawResponse | undefined;
    #paused = false;
    #closeTimer: ReturnType<typeof setTimeout> | undefined;
    #closeDeadline: number | undefined;
    #openTimer: ReturnType<typeof setTimeout> | undefined;
    #droppedByClient = false;
    #sendingStopped = false;
    /** The connection is being closed: reading must go on until the server's close frame. */
    #closing = false;
    /** The error of the connection's socket, which the WebSocket library does not pass on. */
    #transportError: Error | undefined;
    #removeAbortListener: (() => void) | undefined;

    readonly #firstFrameSent = deferred();
    readonly #started = deferred();
    /** The audio source's iterator while it may still need to be stopped. */
    #audioIterator: Iterator<unknown> | AsyncIterator<unknown> | undefined;

    readonly #connectTimeoutMs: number | undefined;
    readonly #abortSignal: AbortSignal | undefined;
    readonly #onAbort = (): void => {
        // The signal's own reason, whatever it is, as fetch() does.
        this.end(this.#abortSignal?.reason);
    };

    constructor(params: { abortSignal?: AbortSignal | undefined; connectTimeoutMs?: number | undefined }) {
        this.#abortSignal = params.abortSignal;
        this.#connectTimeoutMs = params.connectTimeoutMs;
    }

    // ----- what a session decides ------------------------------------------

    /** The error for a failure of the session's own: a timeout, a lost connection, an exception. */
    protected abstract failure(failure: RealtimeFailure): Error;

    /** One binary server frame as an event, or `undefined` to skip it. */
    protected abstract decode(frame: Uint8Array): E | undefined;

    /** A decoded event: push it, or act on it. */
    protected abstract receive(event: E): void;

    /**
     * The connection closed while the session was running. `droppedByClient`:
     * the SDK dropped it because the server did not finish the closing handshake in time.
     */
    protected abstract serverClosed(code: number, reason: string, droppedByClient: boolean): void;

    /** The frame for an item of the audio source, or `undefined` to skip it. A throw ends the session with it. */
    protected abstract audioFrame(item: unknown): Uint8Array | undefined;

    /** The audio source finished by itself. */
    protected abstract audioDone(): void | Promise<void>;

    /** The server has already failed the session and its close will report it: a failing source must not replace it. */
    protected abstract serverFailurePending(): boolean;

    /** The first frame was handed to the connection. */
    protected firstFrameSent(): void {}

    /** The session has ended; the subclass stops what it runs. Must not throw. */
    protected ended(): void {}

    // ----- starting --------------------------------------------------------

    /**
     * Opens the session: checks the abort signal, builds the first frame
     * (a throw fails the session before anything is opened), then connects,
     * and reads the audio source once {@link markStarted} is called. Call once,
     * after the subclass is constructed.
     */
    protected begin(connect: () => Promise<RealtimeConnect>, firstFrame: () => Uint8Array, audio: AudioSource): void {
        if (this.#abortSignal?.aborted) {
            this.end(this.#abortSignal.reason);
            return;
        }
        let frame: Uint8Array;
        try {
            // Before anything is opened, so a first message that cannot be built
            // fails the session instead of throwing inside a socket callback.
            frame = firstFrame();
        } catch (error) {
            this.end(error);
            return;
        }
        // Also when an earlier listener of the signal stops its propagation.
        if (this.#abortSignal !== undefined) {
            this.#removeAbortListener = onAbort(this.#abortSignal, this.#onAbort);
        }
        void this.#open(connect, frame);
        void this.#sendAudio(audio);
    }

    /**
     * The server's response to the WebSocket handshake, once it has answered
     * with an upgrade; it stays set after the session has ended.
     */
    public get rawResponse(): RawResponse | undefined {
        return this.#rawResponse;
    }

    // ----- reading ---------------------------------------------------------

    public next(): Promise<IteratorResult<E>> {
        const event = this.#events.shift();
        if (event !== undefined) {
            if (this.#paused && this.#events.length < EVENT_BUFFER_SIZE / 2) {
                this.#paused = false;
                this.#websocket?.resume();
            }
            return Promise.resolve({ done: false, value: event });
        }
        if (this.#ended) {
            if (this.#hasError) {
                const error = this.#error;
                this.#hasError = false;
                this.#error = undefined;
                return Promise.reject(error);
            }
            return Promise.resolve({ done: true, value: undefined });
        }
        return new Promise((resolve, reject) => {
            this.#waiters.push({ resolve, reject });
        });
    }

    /**
     * Ends the session and closes the connection. Events not read yet are
     * dropped, and a pending or later read reports the end of the stream.
     * Safe to call more than once. Resolves when the connection is closed.
     */
    public async close(): Promise<void> {
        this.#events.length = 0;
        this.#hasError = false;
        this.#error = undefined;
        this.end();
        const websocket = this.#websocket;
        if (websocket === undefined || websocket.readyState === WebSocket.CLOSED) {
            return;
        }
        await new Promise<void>((resolve) => {
            websocket.once("close", () => resolve());
        });
    }

    // ----- for the subclass ------------------------------------------------

    /** The socket error behind a connection that closed without a close frame, when there was one. */
    protected get transportError(): Error | undefined {
        return this.#transportError;
    }

    /** Whether the session has ended. */
    protected get isEnded(): boolean {
        return this.#ended;
    }

    /** Whether a frame handed over now would be sent: the session runs and the connection is open. */
    protected get isOpen(): boolean {
        return !this.#ended && this.#websocket?.readyState === WebSocket.OPEN;
    }

    /** Settles once the first frame was handed over; rejects if the session ends before. */
    protected get firstFrameHandedOver(): Promise<void> {
        return this.#firstFrameSent.promise;
    }

    /** The server accepted the session: the audio source is read from now on. */
    protected markStarted(): void {
        this.#started.resolve();
    }

    /** No more audio from the source; it is told to stop. The session goes on. */
    protected stopSending(): void {
        this.#sendingStopped = true;
        this.#stopAudio();
    }

    /** Adds an event for the consumer. */
    protected push(event: E): void {
        if (this.#ended) {
            return;
        }
        const waiter = this.#waiters.shift();
        if (waiter !== undefined) {
            waiter.resolve({ done: false, value: event });
            return;
        }
        this.#events.push(event);
        if (!this.#paused && !this.#closing && this.#events.length >= EVENT_BUFFER_SIZE) {
            this.#paused = true;
            this.#websocket?.pause();
        }
    }

    /**
     * The server will close next and its close code completes what it reported:
     * keep reading until it does, for at most `timeoutMs`.
     */
    protected waitForServerClose(timeoutMs = CLOSE_TIMEOUT_MS): void {
        if (this.#ended) {
            // Already closing on the end's own bound.
            return;
        }
        this.#closing = true;
        this.#resumeReading();
        this.#dropAfterTimeout(timeoutMs);
    }

    /**
     * Ends the session: nothing more is read or sent, the connection is closed,
     * and everyone waiting on the stream is woken. Events already buffered are
     * still delivered, then `error` (if one is given) is thrown once.
     */
    protected end(...args: [] | [error: unknown]): void {
        if (this.#ended) {
            return;
        }
        this.#ended = true;
        if (args.length > 0) {
            this.#error = args[0];
            this.#hasError = true;
        }
        this.#removeAbortListener?.();
        clearTimeout(this.#openTimer);
        this.#firstFrameSent.reject();
        this.#started.reject();
        try {
            this.closeConnection();
        } catch {
            // The connection is being discarded anyway; readers must still be woken.
        }
        this.#stopAudio();
        this.ended();

        for (const waiter of this.#waiters.splice(0)) {
            if (this.#hasError) {
                const error = this.#error;
                this.#hasError = false;
                this.#error = undefined;
                waiter.reject(error);
            } else {
                waiter.resolve({ done: true, value: undefined });
            }
        }
    }

    /**
     * Closes the connection with 1000, and drops it if the server does not
     * finish the closing handshake in time. Events keep arriving until it is
     * closed, unless the session has ended.
     */
    protected closeConnection(timeoutMs = CLOSE_TIMEOUT_MS): void {
        const websocket = this.#websocket;
        if (websocket === undefined) {
            return;
        }
        this.#closing = true;
        this.#resumeReading();
        if (websocket.readyState === WebSocket.CONNECTING) {
            websocket.terminate();
        } else if (websocket.readyState === WebSocket.OPEN) {
            websocket.close(1000);
            this.#dropAfterTimeout(timeoutMs);
        } else if (websocket.readyState === WebSocket.CLOSING) {
            // A close already under way (the server's, or ours with a longer bound) gets this bound too.
            this.#dropAfterTimeout(timeoutMs);
        }
    }

    /** Hands a frame to the connection; resolves once it is written. Rejects with {@link SendFailed}. */
    protected sendFrame(frame: Uint8Array): Promise<void> {
        return new Promise((resolve, reject) => {
            const websocket = this.#websocket;
            if (this.#ended || websocket === undefined || websocket.readyState !== WebSocket.OPEN) {
                reject(new SendFailed());
                return;
            }
            websocket.send(frame, (error) => {
                if (error) {
                    reject(new SendFailed());
                } else {
                    resolve();
                }
            });
        });
    }

    // ----- connection ------------------------------------------------------

    async #open(connect: () => Promise<RealtimeConnect>, firstFrame: Uint8Array): Promise<void> {
        // One deadline for the whole opening: resolving the connection
        // parameters (a supplier may never resolve), connecting, and the
        // WebSocket handshake.
        this.#openTimer = startConnectTimer(this.#connectTimeoutMs, (message) => {
            this.end(this.failure({ message, timedOut: true }));
        });

        let params: RealtimeConnect;
        try {
            params = await connect();
        } catch (error) {
            this.end(error);
            return;
        }
        if (this.#ended) {
            return;
        }

        let websocket: WebSocket;
        try {
            // Checked before `new WebSocket`: Node's error for a bad header
            // quotes its name, which may hold a misplaced API key.
            const headers = checkedHandshakeHeaders(params.headers);
            // Throws at once for a malformed URL.
            websocket = openWebSocket(params.url, headers);
        } catch (error) {
            const cause = toError(error);
            if (error instanceof FishAudioError) {
                // No cause: the message is all there is, and it quotes no header.
                this.end(this.failure({ message: `Could not open the realtime connection: ${error.message}` }));
            } else {
                this.end(this.failure({ message: `Could not open the realtime connection: ${cause.message}`, cause }));
            }
            return;
        }
        this.#websocket = websocket;
        let opened = false;

        // A handler that throws would throw out of the socket's event emitter,
        // past the stream and into the process, so each one is guarded.
        websocket.on(
            "open",
            this.#guarded(() => {
                opened = true;
                clearTimeout(this.#openTimer);
                websocket.send(
                    firstFrame,
                    this.#guarded((error?: Error | null) => {
                        if (error) {
                            this.end(
                                this.failure({
                                    message: `Could not start the realtime session: ${error.message}`,
                                    cause: error,
                                    lost: true,
                                }),
                            );
                        } else if (!this.#ended) {
                            this.#firstFrameSent.resolve();
                            this.firstFrameSent();
                        }
                    }),
                );
            }),
        );
        websocket.on(
            "message",
            this.#guarded((data: WebSocket.RawData, isBinary: boolean) => {
                if (this.#ended || !isBinary) {
                    return;
                }
                const event = this.decode(toBytes(data));
                if (event !== undefined) {
                    this.receive(event);
                }
            }),
        );
        websocket.on(
            "upgrade",
            this.#guarded((response: IncomingMessage) => {
                this.#rawResponse = upgradeResponse(params.url, response);
                response.socket.once("error", (error) => {
                    this.#transportError ??= error;
                });
            }),
        );
        websocket.on(
            "unexpected-response",
            this.#guarded((request: ClientRequest, response: IncomingMessage) => {
                // The server has answered: the refusal is the error, not the limit.
                clearTimeout(this.#openTimer);
                void readRefusalBody(response).then(
                    this.#guarded(({ body, complete }: RefusalBody) => {
                        request.destroy();
                        this.end(handshakeError(params.url, response, body, complete, getKeyAdvice(params)));
                    }),
                );
            }),
        );
        websocket.on(
            "error",
            this.#guarded((error: Error) => {
                this.end(
                    this.failure({
                        message: `The realtime connection failed: ${error.message}`,
                        cause: error,
                        lost: opened,
                    }),
                );
            }),
        );
        websocket.on(
            "close",
            this.#guarded((code: number, reason: Buffer) => {
                clearTimeout(this.#closeTimer);
                if (this.#ended) {
                    return;
                }
                // Dropped by the SDK only when no close frame came: then the WebSocket library
                // reports 1006. A close frame that arrived before the drop keeps its code.
                this.serverClosed(code, reason.toString(), this.#droppedByClient && code === 1006);
            }),
        );
    }

    /**
     * Wraps a callback that runs outside the stream's own promises (socket
     * events, send callbacks): if it throws, the session ends with that error
     * instead of the exception escaping to the process.
     */
    #guarded<Args extends unknown[]>(callback: (...args: Args) => void): (...args: Args) => void {
        return (...args) => {
            try {
                callback(...args);
            } catch (error) {
                this.end(
                    this.failure({
                        message: `The realtime session failed unexpectedly: ${toError(error).message}`,
                        cause: error,
                    }),
                );
            }
        };
    }

    /** A paused socket would never read the server's close frame. */
    #resumeReading(): void {
        if (this.#paused) {
            this.#paused = false;
            this.#websocket?.resume();
        }
    }

    /** Drops the connection after `timeoutMs`, unless an earlier drop is already set: a bound only ever shortens. */
    #dropAfterTimeout(timeoutMs: number): void {
        const deadline = performance.now() + timeoutMs;
        if (this.#closeDeadline !== undefined && this.#closeDeadline <= deadline) {
            return;
        }
        clearTimeout(this.#closeTimer);
        this.#closeDeadline = deadline;
        this.#closeTimer = setTimeout(() => {
            this.#droppedByClient = true;
            this.#websocket?.terminate();
        }, timeoutMs);
    }

    // ----- the audio source ------------------------------------------------

    async #sendAudio(audio: AudioSource): Promise<void> {
        try {
            await this.#started.promise;
        } catch {
            return;
        }
        if (this.#ended || this.#sendingStopped) {
            // Closed in the same turn as the start: do not start the audio source.
            return;
        }
        try {
            // Iterated by hand, not with `for await`: the session must be able
            // to call return() while a read is pending (see #stopAudio).
            // The async method when there is one, else the sync one, as `for await` chooses.
            const asyncMethod = (audio as Partial<AsyncIterable<unknown>>)[Symbol.asyncIterator];
            const iterator: Iterator<unknown> | AsyncIterator<unknown> =
                asyncMethod != null ? asyncMethod.call(audio) : (audio as Iterable<unknown>)[Symbol.iterator]();
            this.#audioIterator = iterator;
            if (this.#ended || this.#sendingStopped) {
                // Creating the iterator ended the session: do not read from it.
                return;
            }
            // Checked before each read too: a source told to stop is not read again.
            while (!this.#ended && !this.#sendingStopped) {
                const result = await iterator.next();
                if (result.done) {
                    // The source finished by itself: nothing left to stop.
                    this.#audioIterator = undefined;
                    break;
                }
                if (this.#ended || this.#sendingStopped) {
                    return;
                }
                const item: unknown = await result.value;
                const frame = this.audioFrame(item);
                if (frame !== undefined) {
                    await this.sendFrame(frame);
                } else {
                    // A skipped item writes nothing, so nothing else would let timers
                    // and socket events run between the reads of a synchronous source.
                    await new Promise<void>((resolve) => setImmediate(resolve));
                }
            }
            if (!this.#ended && !this.#sendingStopped) {
                await this.audioDone();
            }
        } catch (error) {
            if (error instanceof SendFailed) {
                // The connection went away; its close or error event ends the session.
                return;
            }
            if (this.serverFailurePending()) {
                // The server already ended the session with an error; that one
                // is reported, once the close (or its timeout) completes it.
                return;
            }
            // The audio source failed, or gave an item that cannot be sent: the
            // session ends with that error, and the source is stopped below.
            this.end(error);
        } finally {
            // However the sender stopped, the source is not left running.
            this.#stopAudio();
        }
    }

    /** Tells the audio source to stop, once. */
    #stopAudio(): void {
        const iterator = this.#audioIterator;
        this.#audioIterator = undefined;
        if (iterator !== undefined) {
            stopSource(iterator);
        }
    }
}

/**
 * Tells a caller's source to stop by calling its iterator's `return()`. Not
 * awaited: a source whose `return()` never settles (or an async generator
 * suspended on a read that never completes) must not hold up the end of the
 * session. A failing `return()` is ignored.
 */
export function stopSource(iterator: Iterator<unknown> | AsyncIterator<unknown>): void {
    try {
        // Inside the try from the lookup on: a getter may throw too.
        const stop: unknown = iterator.return;
        if (typeof stop === "function") {
            void Promise.resolve((stop as () => unknown).call(iterator)).catch(() => {});
        }
    } catch {
        // Cleanup of the caller's source must not fail the session.
    }
}

/** A frame could not be handed to the connection: it is closing or gone. */
export class SendFailed extends Error {}

function deferred(): { promise: Promise<void>; resolve: () => void; reject: () => void } {
    let resolve!: () => void;
    let reject!: () => void;
    const promise = new Promise<void>((res, rej) => {
        resolve = res;
        reject = () => rej(new SendFailed());
    });
    // Nobody may be waiting when the session ends.
    promise.catch(() => {});
    return { promise, resolve, reject };
}

export function toError(value: unknown): Error {
    if (value instanceof Error) {
        return value;
    }
    try {
        return new Error(String(value));
    } catch {
        // For example an object without a prototype, which has no toString().
        return new Error("a value that cannot be shown was thrown");
    }
}

function toBytes(data: WebSocket.RawData): Uint8Array {
    if (Array.isArray(data)) {
        return Buffer.concat(data);
    }
    return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}

// These checks hold for values from another realm (a `node:vm` context, a
// worker), where `instanceof` does not.
export function isBytes(item: unknown): item is ArrayBufferView | ArrayBuffer {
    return ArrayBuffer.isView(item) || isAnyArrayBuffer(item);
}

const byteLengthGetters = [ArrayBuffer, globalThis.SharedArrayBuffer]
    .filter((type) => typeof type === "function")
    .map((type) => Object.getOwnPropertyDescriptor(type.prototype, "byteLength")?.get)
    .filter((get) => get !== undefined);

/**
 * Whether `value` is an `ArrayBuffer` or `SharedArrayBuffer`, as Node's
 * `util.types.isAnyArrayBuffer`: their `byteLength` getters accept only a
 * real one, from any realm.
 */
function isAnyArrayBuffer(value: unknown): value is ArrayBuffer {
    return byteLengthGetters.some((get) => {
        try {
            get.call(value);
            return true;
        } catch {
            return false;
        }
    });
}

export function toUint8Array(bytes: ArrayBufferView | ArrayBuffer): Uint8Array {
    return ArrayBuffer.isView(bytes)
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : new Uint8Array(bytes);
}

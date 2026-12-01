import WebSocket from "ws";
import { encode, decode } from "@msgpack/msgpack";
import { EventEmitter } from "node:events";
import type { TTSRequest } from "../../api/resources/textToSpeech/requests/TTSRequest.js";
import { TTS_ENCODE_OPTIONS } from "../../api/resources/textToSpeech/serialize.js";
import { notifyStreamEnd } from "./streamEnd.js";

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
     * Emitted once when a stream is over: the server finished it or failed it
     * (ERROR comes first), or the connection closed.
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
 *     "s2.1-pro",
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
    private eventEmitter: EventEmitter = new EventEmitter();
    /** A stream has been started and CLOSE has not been emitted for it yet. */
    private streaming = true;
    private closedByCaller = false;
    private socketFailed = false;

    /**
     * @internal
     * Used internally by TextToSpeechWebSocket to attach the WebSocket after connection is created.
     */
    public setWebSocket(websocket: WebSocket): void {
        this.websocket = websocket;

        // If WebSocket is already open, emit OPEN event immediately
        if (this.websocket.readyState === WebSocket.OPEN) {
            this.eventEmitter.emit(RealtimeEvents.OPEN);
        } else {
            // Otherwise, wait for the open event
            this.websocket.on("open", () => {
                this.eventEmitter.emit(RealtimeEvents.OPEN);
            });
        }

        this.websocket.on("message", (data: WebSocket.RawData, isBinary: boolean) => {
            // The message that ends the stream is handled after the try block:
            // an exception thrown by an ERROR or CLOSE listener is the
            // listener's own, not a message that failed to decode.
            let ended: { event: unknown } | undefined;
            try {
                if (!isBinary) return;

                const bytes: Uint8Array | Buffer = Array.isArray(data)
                    ? Buffer.concat(data)
                    : Buffer.isBuffer(data)
                        ? data
                        : new Uint8Array(data as ArrayBuffer);

                const decoded: unknown = decode(bytes);

                if (!decoded || typeof decoded !== "object" || !("event" in decoded)) return;
                const eventType = (decoded as { event?: unknown }).event;

                if (eventType === "audio") {
                    const audio = (decoded as { audio?: unknown }).audio;
                    if (audio instanceof Uint8Array || Buffer.isBuffer(audio)) {
                        this.eventEmitter.emit(RealtimeEvents.AUDIO_CHUNK, audio);
                    }
                    return;
                }

                if ((eventType === "finish" || eventType === "error") && this.streaming) {
                    ended = decoded as { event: unknown };
                }
            } catch (err) {
                this.eventEmitter.emit(RealtimeEvents.ERROR, err);
                return;
            }
            if (ended) {
                this.endStream(this.failureOf(ended));
            }
        });

        this.websocket.on("error", (error: Error) => {
            this.socketFailed = true;
            this.eventEmitter.emit(RealtimeEvents.ERROR, error);
        });

        this.websocket.on("close", (code: number) => {
            if (!this.streaming) return;
            // A stream cut short by the connection is a failure, unless the
            // caller closed it or the socket's own error was already emitted.
            const cutShort = !this.closedByCaller && !this.socketFailed;
            this.endStream(cutShort ? new Error(`WebSocket closed before the stream finished (code ${code})`) : undefined);
        });
    }

    /** The failure a `finish` or `error` message reports, if any. */
    private failureOf(message: { event: unknown; reason?: unknown; message?: unknown; error?: unknown }): Error | undefined {
        if (message.event === "finish" && message.reason !== "error") return undefined;
        const text = message.event === "error" ? message.error : message.message;
        return new Error(typeof text === "string" ? text : "WebSocket error");
    }

    /**
     * Ends the current stream: ERROR if it failed, then CLOSE. The socket stays
     * open, because the API accepts another `start` on it, but it no longer
     * keeps the Node.js process alive.
     */
    private endStream(failure: Error | undefined): void {
        this.streaming = false;
        this.socket()?.unref();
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
    public on(event: RealtimeEvents, listener: (...args: unknown[]) => void): void {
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
    public off(event: RealtimeEvents, listener: (...args: unknown[]) => void): void {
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
        if (this.websocket) {
            this.websocket.close();
        }
    }
}


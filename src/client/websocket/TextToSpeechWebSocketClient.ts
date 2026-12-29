import { TextToSpeech } from "../../api/resources/textToSpeech/Client.js";
import WebSocket from "ws";
import { RealtimeConnection, StartEvent, TextEvent, FlushEvent, CloseEvent } from "./connection.js";
import { onStreamEnd } from "./streamEnd.js";
import { stopSource } from "./realtimeSession.js";
import * as core from "../../core/index.js";
import * as environments from "../../environments.js";
import { withUserAgent } from "../../core/userAgent.js";
import { keyAdvice, noKey, setKeyAdvice } from "../../http/keyAdvice.js";
import { TTSRequest } from "../../api/resources/textToSpeech/requests/TTSRequest.js";
import { Backends } from "../../api/resources/textToSpeech/Client.js";
import { handshakeHeaders } from "./handshakeHeaders.js";
import { handleRejectionsLater } from "../../core/headers.js";
import { realtimeUrl } from "./realtimeUrl.js";
import { warnIfDeprecatedModel } from "../../api/resources/deprecatedModels.js";
import { connectExpired, startConnectTimer } from "./connectTimer.js";
import { onAbort } from "./abortListener.js";
import { checkedHandshakeHeaders } from "./handshakeGuard.js";
import { openWebSocket } from "./openWebSocket.js";
import { RealtimeTTSError } from "../../errors/RealtimeTTSError.js";

/** Whether `autoFlush` is on when the caller does not say. */
const AUTO_FLUSH_DEFAULT = true;
/** How long the text source may pause after the end of a sentence before the SDK flushes. */
const AUTO_FLUSH_DELAY_MS = 300;
/** How much of the text since the last flush is kept to recognise the end of a sentence. */
const TAIL_LENGTH = 32;
/**
 * The end of a sentence: `! ? … 。 ！ ？`, or `.` or `．` not directly after a
 * digit (so "3." is not one), optionally followed by closing quotes or brackets.
 */
const SENTENCE_END = /(?:[!?…。！？]|(?<!\p{Nd})[.．])["'”’)\]}」』》]*$/u;

function isSpace(code: number): boolean {
    return code === 0x20 || code === 0x09 || code === 0x0d || code === 0x0a;
}

/**
 * The tail after `text` is sent: the last characters before any trailing spaces and
 * line breaks, which the sentence check leaves out ("3.   " still ends in "3."), plus
 * one space when there were some, so that text arriving later sees the same separator
 * however the source split it.
 */
function nextTail(tail: string, text: string): { tail: string; ended: boolean } {
    const all = tail + text;
    let end = all.length;
    while (end > 0 && isSpace(all.charCodeAt(end - 1))) {
        end--;
    }
    const kept = all.slice(Math.max(0, end - TAIL_LENGTH), end);
    return { tail: end < all.length ? kept + " " : kept, ended: SENTENCE_END.test(kept) };
}

/**
 * Text-to-Speech WebSocket client.
 * @remarks
 * **Node.js only**: This class uses Node.js-specific APIs (WebSocket from 'ws').
 * It will not work in browsers, Deno, or Cloudflare Workers without modifications.
 */
export class TextToSpeechWebSocket extends TextToSpeech {
    constructor(options: TextToSpeech.Options = {}) {
        super(options);
    }

    private async getWebSocketUri(): Promise<string> {
        // Get base URL from options, preferring baseUrl, then environment, then default Production
        const baseUrl =
            (await core.Supplier.get(this._options.baseUrl)) ??
            (await core.Supplier.get(this._options.environment)) ??
            environments.FishAudioEnvironment.Production;

        return realtimeUrl(baseUrl, "v1/tts/live");
    }

    /**
     * Establishes a WebSocket connection for real-time text-to-speech.
     *
     * @param request - The text-to-speech request sent when the connection opens
     * @param textStream - The text to synthesize, in chunks. A `FlushEvent` among them
     * asks the server to speak the text it holds, at that place in the order.
     * @param backend - The model
     * @param requestOptions - `headers`: additional headers to include in the handshake.
     * An `Authorization` here replaces the SDK's, as on HTTP requests; `model` is always `backend`.
     * `autoFlush` (default `true`): when the text source pauses for 300 ms after text that
     * ends a sentence, send one `FlushEvent`, so the server speaks that sentence now
     * instead of waiting for more text.
     * `timeoutInSeconds` (default 30): the maximum time for the connection to open, counted
     * from this call, including the wait for the API key and header suppliers. If those have
     * not answered by then, the returned promise rejects with a `RealtimeTTSError`; after that,
     * the stream ends with one.
     * `abortSignal`: ends the connection when aborted, as on `speechToText.convertRealtime()`. Before
     * the connection is returned (an already aborted signal, or while the API key and header suppliers
     * are awaited), the returned promise rejects with the signal's reason and nothing is sent. After
     * that, the connection is dropped and no further audio is emitted; a stream that is running ends
     * with `ERROR` (the signal's reason; one that is not an `Error` is wrapped, as `cause`), then
     * `CLOSE`, on the next turn of the event loop. A connection waiting between streams is closed
     * without events.
     * @returns A promise that resolves to a RealtimeConnection instance. It rejects
     * when a header supplier of the client or of this call throws, or does not answer in time,
     * or with the signal's reason when `abortSignal` aborts first.
     *
     * @remarks
     * **Node.js only**: This method uses Node.js-specific APIs.
     *
     * @example
     * ```typescript
     * const connection = await client.textToSpeech.convertRealtime(
     *     { text: "", reference_id: "your_model_id" },
     *     ["Hello, ", "world!"],
     *     "s3-pro",
     * );
     * ```
     */
    public async convertRealtime(
        request: TTSRequest,
        textStream: Iterable<string | FlushEvent> | AsyncIterable<string | FlushEvent>,
        backend: Backends = "s3-pro",
        requestOptions: Pick<TextToSpeech.RequestOptions, "headers" | "timeoutInSeconds" | "abortSignal"> & {
            autoFlush?: boolean | undefined;
        } = {},
    ): Promise<RealtimeConnection> {
        handleRejectionsLater(requestOptions.headers);
        const signal = requestOptions.abortSignal;
        signal?.throwIfAborted();
        // One limit for the whole opening, as in realtime speech to text: the
        // key, base URL and header suppliers (any of which may never answer),
        // then connecting and the WebSocket handshake.
        const startedAt = performance.now();
        const connectTimeoutMs =
            requestOptions.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : undefined;
        const handshake = async () => {
            const apiKey = await core.Supplier.get(this._options.apiKey);
            if (!apiKey) {
                throw new Error(noKey(this._options));
            }
            const uri = await this.getWebSocketUri();
            // The client's and the call's headers go along; a User-Agent among
            // them is appended to the SDK's own.
            const headers = checkedHandshakeHeaders(
                withUserAgent(
                    await handshakeHeaders(this._options.headers, requestOptions.headers, {
                        Authorization: `Bearer ${apiKey}`,
                        model: backend,
                    }),
                ),
            );
            return { uri, headers };
        };
        // Already aborted, also while the options were read: no supplier is called and nothing is sent.
        signal?.throwIfAborted();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let stopListening: (() => void) | undefined;
        const limit = new Promise<never>((_, reject) => {
            timer = startConnectTimer(connectTimeoutMs, (message) => reject(new RealtimeTTSError({ message })), startedAt);
            // An abort while the suppliers are awaited rejects with the signal's reason.
            if (signal) stopListening = onAbort(signal, () => reject(signal.reason));
        });
        let uri: string;
        let headers: Record<string, string>;
        try {
            // A supplier that settles after the limit or the abort is ignored; the
            // race has handled its rejection, so it is not reported as unhandled.
            ({ uri, headers } = await Promise.race([handshake(), limit]));
        } finally {
            clearTimeout(timer);
            stopListening?.();
        }
        signal?.throwIfAborted();
        // A busy event loop can run the last supplier before the timer that
        // is already due: the limit has passed all the same, so nothing is sent.
        const expired = connectExpired(connectTimeoutMs, startedAt);
        if (expired !== undefined) {
            throw new RealtimeTTSError({ message: expired });
        }

        const connection = new RealtimeConnection();

        // The handshake always sends `backend` as the model.
        warnIfDeprecatedModel("tts", backend);
        const autoFlush = requestOptions.autoFlush ?? AUTO_FLUSH_DEFAULT;
        return new Promise((resolve) => {
            const websocket = openWebSocket(uri, headers);
            setKeyAdvice(websocket, keyAdvice(this._options));

            // Attach websocket to connection immediately so error handlers are registered
            // This ensures errors during handshake (like 403) are properly emitted via event emitter
            // From here on an abort ends the connection: during the handshake,
            // during a stream, or while it waits for the next one.
            connection.setWebSocket(websocket, uri, connectTimeoutMs, startedAt, signal);

            // Resolve immediately with connection so users can attach listeners
            resolve(connection);

            const sendStart = () => {
                // A caller's OPEN listener may already have closed the connection.
                if (websocket.readyState !== WebSocket.OPEN) return;
                // The text belongs to this stream only. Once the stream is over,
                // nothing more of it is sent: the caller may have started
                // another stream on the connection.
                let over = false;
                // The text sent since the last flush, its last characters only,
                // and the automatic flush waiting for the source's next item.
                let tail = "";
                let flushTimer: ReturnType<typeof setTimeout> | undefined;
                const cancelFlush = () => {
                    clearTimeout(flushTimer);
                    flushTimer = undefined;
                };
                const autoFlushNow = () => {
                    flushTimer = undefined;
                    tail = "";
                    if (over || websocket.readyState !== WebSocket.OPEN) return;
                    try {
                        connection.send(new FlushEvent());
                    } catch {
                        // The socket closed meanwhile; its close event ends the stream.
                    }
                };
                // An async text source's iterator, until it has ended or was told to stop.
                let source: AsyncIterator<string | FlushEvent> | undefined;
                const stopText = () => {
                    const iterator = source;
                    source = undefined;
                    if (iterator !== undefined) stopSource(iterator);
                };
                // `for await` alone calls return() only when the pending read has settled.
                // A sync source has no pending read, so it is iterated as it is.
                const stoppable = (text: typeof textStream): typeof textStream => {
                    const open = (text as Partial<AsyncIterable<string | FlushEvent>>)?.[Symbol.asyncIterator];
                    if (typeof open !== "function") return text;
                    return {
                        [Symbol.asyncIterator]() {
                            const iterator = open.call(text as AsyncIterable<string | FlushEvent>);
                            source = iterator;
                            const { next } = iterator; // read once, as `for await` does
                            // The source's own promise: errors and items arrive when they did without this.
                            const stop = (): Promise<IteratorResult<string | FlushEvent>> => {
                                stopText();
                                return Promise.resolve({ done: true, value: undefined });
                            };
                            return { next: () => (over ? stop() : next.call(iterator)), return: stop };
                        },
                    };
                };
                onStreamEnd(connection, () => {
                    over = true;
                    cancelFlush();
                    stopText();
                });

                // The request is read and encoded here, when the socket opens,
                // as before; a failure to encode or send it fails this stream
                // instead of escaping as an uncaught exception.
                try {
                    connection.send(new StartEvent(request));
                } catch (error) {
                    connection.failStream(error);
                    return;
                }
                (async () => {
                    try {
                        textStream = stoppable(textStream);
                        for await (const item of textStream) {
                            cancelFlush();
                            if (over) return;
                            // Checked by its event, not instanceof: the CommonJS and
                            // ESM builds each have their own FlushEvent class.
                            if (typeof item !== "string" && item?.event === "flush") {
                                connection.send(new FlushEvent());
                                tail = "";
                                continue;
                            }
                            connection.send(new TextEvent(item as string));
                            if (autoFlush && typeof item === "string") {
                                const next = nextTail(tail, item);
                                tail = next.tail;
                                if (next.ended) {
                                    flushTimer = setTimeout(autoFlushNow, AUTO_FLUSH_DELAY_MS);
                                }
                            }
                        }
                        source = undefined; // it finished: nothing left to stop
                    } catch (error) {
                        source = undefined; // it threw, or `for await` has stopped it
                        // The text source threw, or a chunk could not be sent.
                        // A socket that is no longer open ends the stream
                        // itself, through its close event; anything else is
                        // this stream's failure.
                        if (!over && websocket.readyState === WebSocket.OPEN) {
                            connection.failStream(error);
                        }
                        return;
                    } finally {
                        // The source ended: the `stop` that follows makes the
                        // server speak the rest.
                        cancelFlush();
                    }
                    if (!over) {
                        try {
                            connection.send(new CloseEvent());
                        } catch {
                            // The socket closed meanwhile; its close event ends the stream.
                        }
                    }
                })();
            };
            websocket.once("open", sendStart);
        });
    }
}

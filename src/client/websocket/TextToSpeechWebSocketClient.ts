import { TextToSpeech } from "../../api/resources/textToSpeech/Client.js";
import WebSocket from "ws";
import { RealtimeConnection, StartEvent, TextEvent, FlushEvent, CloseEvent } from "./connection.js";
import { onStreamEnd } from "./streamEnd.js";
import * as core from "../../core/index.js";
import * as environments from "../../environments.js";
import { withUserAgent } from "../../core/userAgent.js";
import { TTSRequest } from "../../api/resources/textToSpeech/requests/TTSRequest.js";
import { Backends } from "../../api/resources/textToSpeech/Client.js";
import { handshakeHeaders } from "./handshakeHeaders.js";
import { realtimeUrl } from "./realtimeUrl.js";
import { warnIfDeprecatedModel } from "../../api/resources/deprecatedModels.js";

/** Whether `autoFlush` is on when the caller does not say. */
const AUTO_FLUSH_DEFAULT = true;
/** How long the text source may pause after the end of a sentence before the SDK flushes. */
const AUTO_FLUSH_DELAY_MS = 300;
/** How much of the text since the last flush is kept to recognise the end of a sentence. */
const TAIL_LENGTH = 32;
/**
 * The end of a sentence: `! ? … 。 ！ ？ ．`, or `.` not directly after a digit
 * (so "3." is not one), optionally followed by closing quotes or brackets.
 * Trailing spaces and line breaks are removed from the tail first.
 */
const SENTENCE_END = /(?:[!?…。！？．]|(?<!\p{Nd})\.)["'”’)\]}」』》]*$/u;

/** Whether the text sent since the last flush ends a sentence. */
function endsSentence(tail: string): boolean {
    return SENTENCE_END.test(tail);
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
     * @returns A promise that resolves to a RealtimeConnection instance. It rejects
     * when a header supplier of the client or of this call throws.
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
        requestOptions: Pick<TextToSpeech.RequestOptions, "headers"> & { autoFlush?: boolean } = {},
    ): Promise<RealtimeConnection> {
        const apiKey = await core.Supplier.get(this._options.apiKey);
        if (!apiKey) {
            throw new Error("API key is required");
        }

        const connection = new RealtimeConnection();

        const uri = await this.getWebSocketUri();
        // The client's and the call's headers go along; a User-Agent among
        // them is appended to the SDK's own.
        const headers = withUserAgent(
            await handshakeHeaders(this._options.headers, requestOptions.headers, {
                Authorization: `Bearer ${apiKey}`,
                model: backend,
            }),
        );

        // The handshake always sends `backend` as the model.
        warnIfDeprecatedModel("tts", backend);
        const autoFlush = requestOptions.autoFlush ?? AUTO_FLUSH_DEFAULT;
        return new Promise((resolve) => {
            const websocket = new WebSocket(uri, { headers });

            // Attach websocket to connection immediately so error handlers are registered
            // This ensures errors during handshake (like 403) are properly emitted via event emitter
            connection.setWebSocket(websocket, uri);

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
                onStreamEnd(connection, () => {
                    over = true;
                    cancelFlush();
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
                                // Trailing spaces and line breaks are not kept: "3.   " still ends in "3."
                                tail = (tail + item).replace(/[ \t\r\n]+$/, "").slice(-TAIL_LENGTH);
                                if (endsSentence(tail)) {
                                    flushTimer = setTimeout(autoFlushNow, AUTO_FLUSH_DELAY_MS);
                                }
                            }
                        }
                    } catch (error) {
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

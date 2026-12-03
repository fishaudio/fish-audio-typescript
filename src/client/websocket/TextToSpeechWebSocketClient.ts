import { TextToSpeech } from "../../api/resources/textToSpeech/Client.js";
import WebSocket from "ws";
import { RealtimeConnection, StartEvent, TextEvent, CloseEvent } from "./connection.js";
import { onStreamEnd } from "./streamEnd.js";
import * as core from "../../core/index.js";
import * as environments from "../../environments.js";
import { withUserAgent } from "../../core/userAgent.js";
import { TTSRequest } from "../../api/resources/textToSpeech/requests/TTSRequest.js";
import { Backends } from "../../api/resources/textToSpeech/Client.js";
import { handshakeHeaders } from "./handshakeHeaders.js";
import { warnIfDeprecatedModel } from "../../api/resources/deprecatedModels.js";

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

        // HTTP(S) becomes WS(S). Joined as HTTP requests are, so a trailing slash
        // or a path or query on baseUrl is kept, as for realtime transcription.
        return core.url.join(baseUrl.replace(/^http/i, "ws"), "v1/tts/live");
    }

    /**
     * Establishes a WebSocket connection for real-time text-to-speech.
     *
     * @param request - The text-to-speech request sent when the connection opens
     * @param textStream - The text to synthesize, in chunks
     * @param backend - The model
     * @param requestOptions - `headers`: additional headers to include in the handshake.
     * An `Authorization` here replaces the SDK's, as on HTTP requests; `model` is always `backend`.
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
        textStream: Iterable<string> | AsyncIterable<string>,
        backend: Backends = "s3-pro",
        requestOptions: Pick<TextToSpeech.RequestOptions, "headers"> = {},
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
        return new Promise((resolve) => {
            const websocket = new WebSocket(uri, { headers });

            // Attach websocket to connection immediately so error handlers are registered
            // This ensures errors during handshake (like 403) are properly emitted via event emitter
            connection.setWebSocket(websocket);

            // Resolve immediately with connection so users can attach listeners
            resolve(connection);

            const sendStart = () => {
                // A caller's OPEN listener may already have closed the connection.
                if (websocket.readyState !== WebSocket.OPEN) return;
                // The text belongs to this stream only. Once the stream is over,
                // nothing more of it is sent: the caller may have started
                // another stream on the connection.
                let over = false;
                onStreamEnd(connection, () => {
                    over = true;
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
                        for await (const chunk of textStream) {
                            if (over) return;
                            connection.send(new TextEvent(chunk));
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

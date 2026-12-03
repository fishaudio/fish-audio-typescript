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

        // Convert HTTP(S) to WS(S)
        const wsUrl = baseUrl.replace(/^https?:\/\//i, (match) =>
            match.toLowerCase() === "https://" ? "wss://" : "ws://"
        );

        return `${wsUrl}/v1/tts/live`;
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
        let apiKey = this._options.apiKey;
        if (!apiKey) {
            throw new Error("API key is required");
        }

        // Resolve API key if it's a function or promise
        if (typeof apiKey === "function") {
            apiKey = apiKey();
        }
        if (apiKey instanceof Promise) {
            apiKey = await apiKey;
        }

        if (!apiKey) {
            throw new Error("API key is required");
        }

        const connection = new RealtimeConnection();

        const uri = await this.getWebSocketUri();
        // The client's and the call's headers go along; a User-Agent among
        // them is appended to the SDK's own.
        const headers = withUserAgent(
            await handshakeHeaders(this._options.headers, requestOptions.headers, {
                Authorization: `Bearer ${apiKey as string}`,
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

            websocket.on("open", () => {
                // The text belongs to this stream only. Once the stream is over,
                // nothing more of it is sent: the caller may have started
                // another stream on the connection.
                let over = false;
                onStreamEnd(connection, () => {
                    over = true;
                });

                connection.send(new StartEvent(request));
                (async () => {
                    try {
                        for await (const chunk of textStream) {
                            if (over) break;
                            connection.send(new TextEvent(chunk));
                        }
                    } catch {
                        // swallow sender errors; receiver side will emit ERROR on finish=error
                    } finally {
                        if (!over) {
                            try {
                                connection.send(new CloseEvent());
                            } catch {}
                        }
                    }
                })();
            });
        });
    }
}

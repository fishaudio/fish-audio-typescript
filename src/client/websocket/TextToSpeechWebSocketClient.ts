import { TextToSpeech } from "../../api/resources/textToSpeech/Client.js";
import WebSocket from "ws";
import { RealtimeConnection, StartEvent, TextEvent, CloseEvent } from "./connection.js";
import { onStreamEnd } from "./streamEnd.js";
import * as core from "../../core/index.js";
import * as environments from "../../environments.js";
import { withUserAgent } from "../../core/userAgent.js";
import { TTSRequest } from "../../api/resources/textToSpeech/requests/TTSRequest.js";
import { Backends } from "../../api/resources/textToSpeech/Client.js";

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
     * @param options - Configuration options for the connection
     * @returns A promise that resolves to a RealtimeConnection instance
     *
     * @remarks
     * **Node.js only**: This method uses Node.js-specific APIs.
     *
     * @example
     * ```typescript
     * const connection = await client.textToSpeech.convertRealtime(
     *     { text: "", reference_id: "your_model_id" },
     *     ["Hello, ", "world!"],
     *     "s2.1-pro",
     * );
     * ```
     */
    public async convertRealtime(
        request: TTSRequest,
        textStream: Iterable<string> | AsyncIterable<string>,
        backend: Backends = "s2.1-pro",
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

        // Only the client's User-Agent goes along: it is appended to the SDK's own.
        const userAgents: Record<string, string> = {};
        for (const [name, supplier] of Object.entries(this._options.headers ?? {})) {
            if (name.toLowerCase() !== "user-agent") {
                continue;
            }
            const value = await core.Supplier.get(supplier);
            if (value != null) {
                userAgents[name] = value;
            }
        }
        const headers = withUserAgent({
            ...userAgents,
            Authorization: `Bearer ${apiKey as string}`,
            model: backend,
        });

        return new Promise((resolve) => {
            const websocket = new WebSocket(uri, { headers });

            // Attach websocket to connection immediately so error handlers are registered
            // This ensures errors during handshake (like 403) are properly emitted via event emitter
            connection.setWebSocket(websocket);

            // Resolve immediately with connection so users can attach listeners
            resolve(connection);

            websocket.on("open", () => {
                // Iterated by hand, not with `for await`, so that the source can
                // be told to stop while a read is pending. The async method when
                // there is one, else the sync one, as `for await` chooses.
                const asyncMethod = (textStream as Partial<AsyncIterable<string>>)[Symbol.asyncIterator];
                const iterator: Iterator<string> | AsyncIterator<string> =
                    asyncMethod != null
                        ? asyncMethod.call(textStream)
                        : (textStream as Iterable<string>)[Symbol.iterator]();
                let stopped = false;
                const stopSource = () => {
                    if (stopped) return;
                    stopped = true;
                    // Not awaited: a source that is suspended on a read answers
                    // only after that read settles.
                    void (async () => iterator.return?.())().catch(() => {});
                };

                // The text belongs to this stream only. Once the stream is over,
                // nothing more of it is sent: the caller may have started
                // another stream on the connection.
                let over = false;
                onStreamEnd(connection, () => {
                    over = true;
                    stopSource();
                });

                connection.send(new StartEvent(request));
                (async () => {
                    try {
                        for (;;) {
                            const result = await iterator.next();
                            if (result.done) {
                                stopped = true;
                                break;
                            }
                            if (over) break;
                            connection.send(new TextEvent(await result.value));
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

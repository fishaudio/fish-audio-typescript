import * as core from "../../core/index.js";
import * as environments from "../../environments.js";
import { withUserAgent } from "../../core/userAgent.js";
import { handleRejectionsLater } from "../../core/headers.js";
import { FishAudioError } from "../../errors/FishAudioError.js";
import type { FishAudioClient } from "../FishAudioClient.js";
import { DuplexStream } from "./DuplexStream.js";
import type { DuplexRequest, DuplexRequestOptions } from "./duplexTypes.js";
import { handshakeHeaders } from "./handshakeHeaders.js";
import { realtimeUrl } from "./realtimeUrl.js";
import { INSPECT, inspected, unlisted } from "../../http/credentials.js";
import { getKeyAdvice, keyAdvice, NO_KEY_IN_OPTION, setKeyAdvice } from "../../http/keyAdvice.js";

/**
 * The Duplex API: the voice layer of a voice agent whose LLM and tools you run.
 * @remarks
 * **Node.js only**: it authenticates with a request header, which browsers
 * cannot set on a WebSocket. Keep your API key on your backend.
 */
export class DuplexClient {
    private readonly _options: FishAudioClient.Options;

    constructor(options: FishAudioClient.Options = {}) {
        this._options = options;
        // Not listed, so loggers skip it; an ordinary field, so a Proxy around this works.
        unlisted(this, "_options");
    }

    static {
        // Printed without the API key or headers: the class and where it sends. Set on the
        // prototype, not declared, so the class's type does not change.
        Object.defineProperty(DuplexClient.prototype, INSPECT, {
            value(this: DuplexClient, _depth: number, _options: unknown, inspect: (value: unknown) => string): string {
                return inspected(this, this._options, inspect);
            },
            configurable: true,
            writable: true,
        });
    }

    /**
     * Opens one call (`wss://api.fish.audio/v1/duplex/converse`): the caller's
     * audio goes in, turn events and the agent's speech come out, and you send
     * your LLM's reply text on the same session.
     *
     * The SDK sends `session.start` first, reads the audio source only after
     * `session.started`, sends each chunk the source yields as one `audio` frame,
     * and by default fills gaps in your audio with silence (`silenceFill`). When
     * the source ends, the session closes normally (the SDK waits up to 5 s for
     * the server's close).
     *
     * @param request - The `session.start` settings; `audio.encoding` and `audio.sample_rate` are required.
     * @param audioStream - The caller's audio in the format of `request.audio`: `Buffer`, a typed array or `ArrayBuffer`
     * chunks of 20–100 ms, in real time.
     * @param requestOptions - `abortSignal`, `timeoutInSeconds` (for connecting, default 30), `headers`, `silenceFill`.
     * @returns The session, at once: iterate it for events; connection errors arrive through iteration.
     *
     * @example
     * ```typescript
     * const call = client.duplex.converse({ audio: { encoding: "mulaw", sample_rate: 8000 }, turns: { eager: true } }, callerAudio);
     * for await (const event of call) {
     *     if (event.type === "turn.committed" && event.kind === "turn") {
     *         // Not awaited: the loop keeps reading the agent's audio. Never await slow work (an LLM call) here.
     *         call.replyText(`r${event.seq}`, "Hello!", { last: true }).catch(console.error);
     *     }
     * }
     * ```
     */
    public converse(
        request: DuplexRequest,
        audioStream: Iterable<ArrayBufferView | ArrayBuffer> | AsyncIterable<ArrayBufferView | ArrayBuffer>,
        requestOptions: DuplexRequestOptions = {},
    ): DuplexStream {
        handleRejectionsLater(requestOptions.headers);
        return new DuplexStream({
            request,
            audio: audioStream,
            abortSignal: requestOptions.abortSignal,
            connectTimeoutMs:
                requestOptions.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : undefined,
            silenceFill: requestOptions.silenceFill,
            connect: async () => {
                const apiKey = await core.Supplier.get(this._options.apiKey);
                if (!apiKey) {
                    throw new FishAudioError({ message: NO_KEY_IN_OPTION });
                }
                const baseUrl =
                    (await core.Supplier.get(this._options.baseUrl)) ??
                    (await core.Supplier.get(this._options.environment)) ??
                    environments.FishAudioEnvironment.Production;
                const headers = await handshakeHeaders(this._options.headers, requestOptions.headers, {
                    Authorization: `Bearer ${apiKey}`,
                    keyAdvice: keyAdvice(this._options),
                });
                const params = {
                    url: realtimeUrl(baseUrl, "v1/duplex/converse"),
                    headers: withUserAgent(headers),
                };
                setKeyAdvice(params, getKeyAdvice(headers));
                return params;
            },
        });
    }
}

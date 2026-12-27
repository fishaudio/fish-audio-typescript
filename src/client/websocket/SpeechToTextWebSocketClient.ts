import { SpeechToText } from "../../api/resources/speechToText/Client.js";
import * as core from "../../core/index.js";
import * as environments from "../../environments.js";
import { withUserAgent } from "../../core/userAgent.js";
import { getKeyAdvice, keyAdvice, NO_KEY_IN_OPTION, setKeyAdvice } from "../../http/keyAdvice.js";
import { FishAudioError } from "../../errors/FishAudioError.js";
import { DEFAULT_REALTIME_STT_MODEL, RealtimeSTTStream } from "./RealtimeSTTStream.js";
import { handshakeHeaders } from "./handshakeHeaders.js";
import { handleRejectionsLater } from "../../core/headers.js";
import type { RealtimeSTTAudioInput, RealtimeSTTRequest, RealtimeSTTRequestOptions } from "./realtimeSTTTypes.js";
import { realtimeUrl } from "./realtimeUrl.js";

/**
 * Speech-to-text client with realtime transcription over WebSocket.
 * @remarks
 * **Node.js only**: `convertRealtime` uses the `ws` package and authenticates
 * with a request header, which browsers cannot set on a WebSocket.
 */
export class SpeechToTextWebSocket extends SpeechToText {
    constructor(options: SpeechToText.Options = {}) {
        super(options);
    }

    /**
     * Transcribes live audio in realtime.
     *
     * Send 16-bit little-endian mono PCM in chunks of 20–40 ms as you capture
     * it. The SDK opens the session, sends each chunk as the audio source
     * yields it, and ends the session when the source is exhausted.
     *
     * @param request - Session settings. `{}` is valid: 16 kHz audio, automatic turn detection.
     * @param audioStream - Chunks of PCM audio (`Buffer`, a typed array or `ArrayBuffer`). A control message such as
     * `{ type: "agent_speaking", speaking: true }` in the stream is sent at that position.
     * @param requestOptions - Request-specific configuration.
     * When the session ends, the stream calls `return()` on this source's iterator without
     * waiting for it. An async generator suspended on a read is not interrupted by that; see
     * {@link RealtimeSTTStream} for how to stop such a source.
     * @returns The session: iterate it for events, call its methods to send control messages.
     *
     * @remarks
     * **Node.js only**: This method uses Node.js-specific APIs.
     *
     * @example
     * ```typescript
     * const stream = client.speechToText.convertRealtime(
     *     { model: "transcribe-stream-2", drafts: true, diarize: false },
     *     microphone(),
     * );
     * for await (const event of stream) {
     *     if (event.type === "draft") console.log("...", event.text);
     *     if (event.type === "committed") console.log(event.text);
     * }
     * ```
     */
    public convertRealtime(
        request: RealtimeSTTRequest,
        audioStream: Iterable<RealtimeSTTAudioInput> | AsyncIterable<RealtimeSTTAudioInput>,
        requestOptions: RealtimeSTTRequestOptions = {},
    ): RealtimeSTTStream {
        handleRejectionsLater(requestOptions.headers);
        // Read once: the handshake and the check of the serving model must agree,
        // also when the caller changes the request object afterwards.
        const model = request.model ?? DEFAULT_REALTIME_STT_MODEL;
        return new RealtimeSTTStream({
            request,
            model,
            audio: audioStream,
            abortSignal: requestOptions.abortSignal,
            connectTimeoutMs:
                requestOptions.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : undefined,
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
                    model,
                });
                const params = {
                    url: realtimeUrl(baseUrl, "v1/asr/realtime"),
                    headers: withUserAgent(headers),
                };
                setKeyAdvice(params, getKeyAdvice(headers));
                return params;
            },
        });
    }
}

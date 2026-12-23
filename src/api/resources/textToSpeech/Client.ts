import { INSPECT, inspected, printable, unlisted } from "../../../http/credentials.js";
import * as environments from "../../../environments.js";
import * as core from "../../../core/index.js";
import { handleRejectionsLater, mergeHeaders, mergeOnlyDefinedHeaders } from "../../../core/headers.js";
import { EndpointSupplier } from "../../../core/fetcher/EndpointSupplier.js";
import * as errors from "../../../errors/index.js";
import * as apiErrors from "../../../api/errors/index.js";
import { TTSRequest } from "./requests/TTSRequest.js";
import { serializeTtsRequest } from "./serialize.js";
import { checkingModel } from "../deprecatedModels.js";
import { HttpClient } from "../../../http/HttpClient.js";
import type { HttpClientOptions } from "../../../http/types.js";
import { writeOptions } from "../sendWrite.js";
import { TIMESTAMP_PATH, TTSTimestampStream, checkEventStream, type TTSTimestampEvent, type TTSTimestampResult } from "./timestamps.js";

/**
 * TTS model, sent as the `model` request header.
 *
 * - `s3-pro`: S3 Pro, the SDK default.
 * - `s2.1-pro`: S2.1 Pro, the SDK default before `s3-pro`.
 * - `s3-pro-free`: free tier of `s3-pro`, the same model at $0 under fair-use limits.
 * - `s2.1-pro-free`: replaced by `s3-pro-free`; send `s3-pro-free` instead.
 * - `drama-3`: expressive model directed in plain language.
 * - `s2-pro`: previous generation.
 * - `s1`: deprecated, retires on 2026-12-31; requests that specify it are then
 *   served by `s3-pro`. Use `s3-pro` instead. Sending it emits a Node.js
 *   `DeprecationWarning`, once.
 *
 * Any other string is accepted so newly released models work without an SDK update.
 */
export type Backends =
    | 's1'
    | 's2-pro'
    | 's2.1-pro'
    | 's2.1-pro-free'
    | 'drama-3'
    | 's3-pro'
    | 's3-pro-free'
    | (string & {});

export declare namespace TextToSpeech {
    export interface Options {
        environment?: core.Supplier<environments.FishAudioEnvironment | string> | undefined;
        /** Specify a custom URL to connect the client to. */
        baseUrl?: core.Supplier<string> | undefined;
        /** Override the Authorization header */
        apiKey?: core.Supplier<string | undefined>;
        /** Additional headers to include in requests. */
        headers?: Record<string, string | core.Supplier<string | null | undefined> | null | undefined> | undefined;
    }

    export interface RequestOptions {
        /** The maximum time to wait for the response headers in seconds. Defaults to the client's, else 240. */
        timeoutInSeconds?: number | undefined;
        /** The number of times to retry the request. Defaults to the client's, else 2. */
        maxRetries?: number | undefined;
        /** A hook to abort the request. */
        abortSignal?: AbortSignal | undefined;
        /** Override the Authorization header */
        apiKey?: string | undefined;
        /** Additional query string parameters to include in the request. */
        queryParams?: Record<string, unknown> | undefined;
        /** Additional headers to include in the request. */
        headers?: Record<string, string | core.Supplier<string | null | undefined> | null | undefined> | undefined;
        /**
         * Top-level fields to add to the request body, such as one this version of the SDK does not have yet,
         * each replacing a field of its name. Named as in the ElevenLabs SDK; this call takes no `bodyParams`.
         */
        additionalBodyParameters?: Record<string, unknown> | undefined;
    }
}

export class TextToSpeech {
    protected readonly _options: TextToSpeech.Options;
    private readonly _http: HttpClient;

    constructor(_options: TextToSpeech.Options = {}) {
        this._options = _options;
        handleRejectionsLater(_options.headers, _options.apiKey);
        // The client passes all its options, so its timeoutInSeconds and maxRetries apply here.
        this._http = new HttpClient(_options as HttpClientOptions);
        unlisted(this, "_options");
    }

    /** Printed without the API key or headers: the class and where it sends. */
    [INSPECT](_depth: number, _options: unknown, inspect: (value: unknown) => string): string {
        return inspected(this, this._options, inspect);
    }

    /** What `JSON.stringify` gives: where it sends, without the API key or headers. */
    toJSON(): Record<string, string> {
        return printable(this._options);
    }

    /**
     * Converts text into speech using a voice of your choice and returns audio, as a stream that starts when
     * the response headers arrive. The timeout ends then; after it, `abortSignal` stops the stream.
     * Sent again after 408, 429 or 5xx, but not after a lost connection or a timeout before a status arrives.
     * @throws {@link errors.FishAudioError} or a subclass: an {@link errors.APIError} per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioConnectionError} when the connection fails, {@link errors.FishAudioTimeoutError} on a timeout.
     * The stream is the response body itself: reading it throws the runtime's own error, such as `TypeError`
     * "terminated" when the connection breaks off, or a `DOMException` named `AbortError` when `abortSignal` aborts.
     * Use `.withRawResponse()` to have the response headers, such as `x-fish-trace-id`, as soon as the call resolves.
     */
    public convert(
        request: TTSRequest,
        backend: Backends = "s3-pro",
        requestOptions?: TextToSpeech.RequestOptions,
    ): core.HttpResponsePromise<ReadableStream<Uint8Array>> {
        return core.HttpResponsePromise.fromPromise(this.__convert("/v1/tts", backend, request, requestOptions));
    }

    /**
     * Converts text into speech and streams the audio together with word timings
     * (`POST /v1/tts/stream/with-timestamp`). Resolves when the response headers arrive, with a
     * {@link TTSTimestampStream}: iterate it with `for await` for {@link TTSTimestampEvent}s, read the
     * timings so far from `stream.segments`, or call `stream.collect()` for the whole result.
     * Takes the same request, model and options as {@link TextToSpeech.convert}.
     *
     * Sent again, as `convert()` is, after 408, 429 or 5xx (up to `maxRetries`, 2 by default), but not
     * after a lost connection or a timeout before a status arrives. The API does not recognise a
     * repeat: a gateway error after the synthesis was done can mean a second synthesis, billed again.
     * Pass `maxRetries: 0`, on the call or on `new FishAudioClient()`, to send it once. Redirects are not
     * followed, so they never resend it.
     *
     * The timeout ends with the response headers; after them, `abortSignal` stops the stream, and so
     * does leaving the loop or `stream.close()`, which frees the connection. The SDK hears an abort through the
     * signal's `abort` event: a listener of yours that stops it (`stopImmediatePropagation()`) keeps a waiting
     * read from ending until more data arrives.
     * @throws {@link errors.FishAudioError} or a subclass, from this call: an {@link errors.APIError} per HTTP status (such as
     * {@link apiErrors.BadRequestError} for an unknown `reference_id`), {@link errors.FishAudioConnectionError}
     * when the connection fails, {@link errors.FishAudioTimeoutError} on a timeout, and an `APIError`
     * with `statusCode` and `traceId` when a success answer is not an event stream (its body unread). While iterating: see {@link TTSTimestampStream}.
     * @example
     * import { FishAudioClient } from "fish-audio";
     *
     * const client = new FishAudioClient();
     * const stream = await client.textToSpeech.streamWithTimestamps({ text: "Hello, world!", format: "opus" });
     * const audio: Uint8Array[] = [];
     * for await (const event of stream) {
     *     audio.push(event.audio); // play or save it here
     *     console.log(stream.segments.map((s) => s.text).join(" ")); // the words timed so far
     * }
     */
    public streamWithTimestamps(
        request: TTSRequest,
        backend: Backends = "s3-pro",
        requestOptions?: TextToSpeech.RequestOptions,
    ): core.HttpResponsePromise<TTSTimestampStream> {
        return core.HttpResponsePromise.fromPromise(this.__streamWithTimestamps(request, backend, requestOptions));
    }

    /**
     * Converts text into speech and returns the complete audio with the time each word is spoken,
     * in seconds from the start of the audio, also for long text that is generated in several chunks.
     * It reads the whole stream of {@link TextToSpeech.streamWithTimestamps}, and throws what that call
     * and its stream throw. It is sent again on the same rule: after 408, 429 or 5xx, which can bill a
     * second synthesis; pass `maxRetries: 0` to send it once. When the API cannot time the text (only
     * punctuation, or a sound tag such as `[sigh]`), the audio is complete but `segments` is empty and
     * `duration` is `null`.
     * @example
     * import { FishAudioClient } from "fish-audio";
     *
     * const client = new FishAudioClient();
     * const { audio, segments } = await client.textToSpeech.convertWithTimestamps({ text: "Hello, world!" });
     * for (const s of segments) console.log(`${s.start.toFixed(2)}-${s.end.toFixed(2)} ${s.text}`);
     */
    public convertWithTimestamps(
        request: TTSRequest,
        backend: Backends = "s3-pro",
        requestOptions?: TextToSpeech.RequestOptions,
    ): core.HttpResponsePromise<TTSTimestampResult> {
        return core.HttpResponsePromise.fromPromise(
            this.__streamWithTimestamps(request, backend, requestOptions).then(async ({ data, rawResponse }) => ({
                data: await data.collect(),
                rawResponse,
            })),
        );
    }

    private async __streamWithTimestamps(
        request: TTSRequest,
        backend: Backends,
        requestOptions?: TextToSpeech.RequestOptions,
    ): Promise<core.WithRawResponse<TTSTimestampStream>> {
        // Each option is read once, here, so the stream listens to the very signal the request uses.
        const options = writeOptions(requestOptions, false);
        const { data, rawResponse } = await this.__convert(TIMESTAMP_PATH, backend, request, options as TextToSpeech.RequestOptions);
        checkEventStream(data, rawResponse);
        return { data: new TTSTimestampStream(data, rawResponse, options.abortSignal), rawResponse };
    }

    private async __convert(
        path: "/v1/tts" | typeof TIMESTAMP_PATH,
        backend: Backends,
        request: TTSRequest,
        requestOptions?: TextToSpeech.RequestOptions,
    ): Promise<core.WithRawResponse<ReadableStream<Uint8Array>>> {
        const { additionalBodyParameters, ...options } = writeOptions(requestOptions, false);
        // Read now, once, as before: what the caller changes after the call, while
        // the body is encoded, is not sent, and a header getter is read once.
        if (options.headers !== undefined) {
            options.headers = { ...options.headers };
        }
        if (options.queryParams !== undefined) {
            options.queryParams = { ...options.queryParams };
        }
        const model = this.modelHeader(backend, options.headers);
        // The extra fields go into the MessagePack body before it is packed; the core sends its bytes as they are.
        const data = await serializeTtsRequest(request, additionalBodyParameters);
        // Sent again on 408, 429 and 5xx, as it always was (decision D1), waiting as the response headers say,
        // but not after a lost connection or a timeout before a status arrives.
        return this._http
            .stream(
                {
                    method: "POST",
                    path,
                    raw: { contentType: "application/msgpack", data },
                    // Last, so that it replaces a model header of the call in any spelling.
                    headers: path === TIMESTAMP_PATH ? { accept: "text/event-stream", model } : { model },
                    retry: "status",
                    lost: { kind: "billed", what: "audio" },
                    // It took a relative base URL, such as "/api/fish", in 0.12.0 and 0.13.1.
                    relativeBaseUrl: true,
                },
                options,
            )
            .withRawResponse();
    }

    /**
     * The `model` header, as before: `backend`, unless the call's headers set one
     * (`null` sends none), read when the request is sent. A deprecated model gets
     * its notice then.
     */
    private modelHeader(
        backend: Backends,
        callHeaders: TextToSpeech.RequestOptions["headers"],
    ): () => Promise<string | null | undefined> {
        const headers: core.Fetcher.Args["headers"] = mergeHeaders(
            this._options.headers,
            mergeOnlyDefinedHeaders({ model: backend }),
            callHeaders,
        );
        const checked = checkingModel("tts", headers).model;
        return async () => (await EndpointSupplier.get(checked, { endpointMetadata: {} })) as string | null | undefined;
    }

    // /**
    //  * Generate speech from text with precise character-level timing information for audio-text synchronization.
    //  *
    //  * @param {string} voiceId - Voice ID to be used, you can use https://api.elevenlabs.io/v1/voices to list all the available voices.
    //  * @param {ElevenLabs.BodyTextToSpeechFullWithTimestamps} request
    //  * @param {TextToSpeech.RequestOptions} requestOptions - Request-specific configuration.
    //  *
    //  * @throws {@link ElevenLabs.UnprocessableEntityError}
    //  *
    //  * @example
    //  *     await client.textToSpeech.convertWithTimestamps("21m00Tcm4TlvDq8ikWAM", {
    //  *         enableLogging: true,
    //  *         optimizeStreamingLatency: 1,
    //  *         outputFormat: "mp3_22050_32",
    //  *         text: "This is a test for the API of ElevenLabs."
    //  *     })
    //  */
    // public convertWithTimestamps(
    //     voiceId: string,
    //     request: ElevenLabs.BodyTextToSpeechFullWithTimestamps,
    //     requestOptions?: TextToSpeech.RequestOptions,
    // ): core.HttpResponsePromise<ElevenLabs.AudioWithTimestampsResponse> {
    //     return core.HttpResponsePromise.fromPromise(this.__convertWithTimestamps(voiceId, request, requestOptions));
    // }

    // private async __convertWithTimestamps(
    //     voiceId: string,
    //     request: ElevenLabs.BodyTextToSpeechFullWithTimestamps,
    //     requestOptions?: TextToSpeech.RequestOptions,
    // ): Promise<core.WithRawResponse<ElevenLabs.AudioWithTimestampsResponse>> {
    //     const { enableLogging, optimizeStreamingLatency, outputFormat, ..._body } = request;
    //     const _queryParams: Record<string, string | string[] | object | object[] | null> = {};
    //     if (enableLogging != null) {
    //         _queryParams["enable_logging"] = enableLogging.toString();
    //     }

    //     if (optimizeStreamingLatency != null) {
    //         _queryParams["optimize_streaming_latency"] = optimizeStreamingLatency.toString();
    //     }

    //     if (outputFormat != null) {
    //         _queryParams["output_format"] =
    //             serializers.TextToSpeechConvertWithTimestampsRequestOutputFormat.jsonOrThrow(outputFormat, {
    //                 unrecognizedObjectKeys: "strip",
    //             });
    //     }

    //     let _headers: core.Fetcher.Args["headers"] = mergeHeaders(
    //         this._options?.headers,
    //         mergeOnlyDefinedHeaders({ "xi-api-key": requestOptions?.apiKey ?? this._options?.apiKey }),
    //         requestOptions?.headers,
    //     );
    //     const _response = await core.fetcher({
    //         url: core.url.join(
    //             (await core.Supplier.get(this._options.baseUrl)) ??
    //                 (await core.Supplier.get(this._options.environment)) ??
    //                 environments.ElevenLabsEnvironment.Production,
    //             `v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`,
    //         ),
    //         method: "POST",
    //         headers: _headers,
    //         contentType: "application/json",
    //         queryParameters: { ..._queryParams, ...requestOptions?.queryParams },
    //         requestType: "json",
    //         body: serializers.BodyTextToSpeechFullWithTimestamps.jsonOrThrow(_body, {
    //             unrecognizedObjectKeys: "strip",
    //         }),
    //         timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
    //         maxRetries: requestOptions?.maxRetries,
    //         abortSignal: requestOptions?.abortSignal,
    //     });
    //     if (_response.ok) {
    //         return {
    //             data: serializers.AudioWithTimestampsResponse.parseOrThrow(_response.body, {
    //                 unrecognizedObjectKeys: "passthrough",
    //                 allowUnrecognizedUnionMembers: true,
    //                 allowUnrecognizedEnumValues: true,
    //                 breadcrumbsPrefix: ["response"],
    //             }),
    //             rawResponse: _response.rawResponse,
    //         };
    //     }

    //     if (_response.error.reason === "status-code") {
    //         switch (_response.error.statusCode) {
    //             case 422:
    //                 throw new ElevenLabs.UnprocessableEntityError(
    //                     serializers.HttpValidationError.parseOrThrow(_response.error.body, {
    //                         unrecognizedObjectKeys: "passthrough",
    //                         allowUnrecognizedUnionMembers: true,
    //                         allowUnrecognizedEnumValues: true,
    //                         breadcrumbsPrefix: ["response"],
    //                     }),
    //                     _response.rawResponse,
    //                 );
    //             default:
    //                 throw new errors.ElevenLabsError({
    //                     statusCode: _response.error.statusCode,
    //                     body: _response.error.body,
    //                     rawResponse: _response.rawResponse,
    //                 });
    //         }
    //     }

    //     switch (_response.error.reason) {
    //         case "non-json":
    //             throw new errors.ElevenLabsError({
    //                 statusCode: _response.error.statusCode,
    //                 body: _response.error.rawBody,
    //                 rawResponse: _response.rawResponse,
    //             });
    //         case "timeout":
    //             throw new errors.ElevenLabsTimeoutError(
    //                 "Timeout exceeded when calling POST /v1/text-to-speech/{voice_id}/with-timestamps.",
    //             );
    //         case "unknown":
    //             throw new errors.ElevenLabsError({
    //                 message: _response.error.errorMessage,
    //                 rawResponse: _response.rawResponse,
    //             });
    //     }
    // }

    // /**
    //  * Converts text into speech using a voice of your choice and returns audio as an audio stream.
    //  * @throws {@link ElevenLabs.UnprocessableEntityError}
    //  */
    // public stream(
    //     voiceId: string,
    //     request: ElevenLabs.StreamTextToSpeechRequest,
    //     requestOptions?: TextToSpeech.RequestOptions,
    // ): core.HttpResponsePromise<ReadableStream<Uint8Array>> {
    //     return core.HttpResponsePromise.fromPromise(this.__stream(voiceId, request, requestOptions));
    // }

    // private async __stream(
    //     voiceId: string,
    //     request: ElevenLabs.StreamTextToSpeechRequest,
    //     requestOptions?: TextToSpeech.RequestOptions,
    // ): Promise<core.WithRawResponse<ReadableStream<Uint8Array>>> {
    //     const { enableLogging, optimizeStreamingLatency, outputFormat, ..._body } = request;
    //     const _queryParams: Record<string, string | string[] | object | object[] | null> = {};
    //     if (enableLogging != null) {
    //         _queryParams["enable_logging"] = enableLogging.toString();
    //     }

    //     if (optimizeStreamingLatency != null) {
    //         _queryParams["optimize_streaming_latency"] = optimizeStreamingLatency.toString();
    //     }

    //     if (outputFormat != null) {
    //         _queryParams["output_format"] = serializers.TextToSpeechStreamRequestOutputFormat.jsonOrThrow(
    //             outputFormat,
    //             { unrecognizedObjectKeys: "strip" },
    //         );
    //     }

    //     let _headers: core.Fetcher.Args["headers"] = mergeHeaders(
    //         this._options?.headers,
    //         mergeOnlyDefinedHeaders({ "xi-api-key": requestOptions?.apiKey ?? this._options?.apiKey }),
    //         requestOptions?.headers,
    //     );
    //     const _response = await core.fetcher<ReadableStream<Uint8Array>>({
    //         url: core.url.join(
    //             (await core.Supplier.get(this._options.baseUrl)) ??
    //                 (await core.Supplier.get(this._options.environment)) ??
    //                 environments.ElevenLabsEnvironment.Production,
    //             `v1/text-to-speech/${encodeURIComponent(voiceId)}/stream`,
    //         ),
    //         method: "POST",
    //         headers: _headers,
    //         contentType: "application/json",
    //         queryParameters: { ..._queryParams, ...requestOptions?.queryParams },
    //         requestType: "json",
    //         body: serializers.StreamTextToSpeechRequest.jsonOrThrow(_body, { unrecognizedObjectKeys: "strip" }),
    //         responseType: "streaming",
    //         timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
    //         maxRetries: requestOptions?.maxRetries,
    //         abortSignal: requestOptions?.abortSignal,
    //     });
    //     if (_response.ok) {
    //         return { data: _response.body, rawResponse: _response.rawResponse };
    //     }

    //     if (_response.error.reason === "status-code") {
    //         switch (_response.error.statusCode) {
    //             case 422:
    //                 throw new ElevenLabs.UnprocessableEntityError(
    //                     serializers.HttpValidationError.parseOrThrow(_response.error.body, {
    //                         unrecognizedObjectKeys: "passthrough",
    //                         allowUnrecognizedUnionMembers: true,
    //                         allowUnrecognizedEnumValues: true,
    //                         breadcrumbsPrefix: ["response"],
    //                     }),
    //                     _response.rawResponse,
    //                 );
    //             default:
    //                 throw new errors.ElevenLabsError({
    //                     statusCode: _response.error.statusCode,
    //                     body: _response.error.body,
    //                     rawResponse: _response.rawResponse,
    //                 });
    //         }
    //     }

    //     switch (_response.error.reason) {
    //         case "non-json":
    //             throw new errors.ElevenLabsError({
    //                 statusCode: _response.error.statusCode,
    //                 body: _response.error.rawBody,
    //                 rawResponse: _response.rawResponse,
    //             });
    //         case "timeout":
    //             throw new errors.ElevenLabsTimeoutError(
    //                 "Timeout exceeded when calling POST /v1/text-to-speech/{voice_id}/stream.",
    //             );
    //         case "unknown":
    //             throw new errors.ElevenLabsError({
    //                 message: _response.error.errorMessage,
    //                 rawResponse: _response.rawResponse,
    //             });
    //     }
    // }

    // /**
    //  * Converts text into speech using a voice of your choice and returns a stream of JSONs containing audio as a base64 encoded string together with information on when which character was spoken.
    //  */
    // public streamWithTimestamps(
    //     voiceId: string,
    //     request: ElevenLabs.StreamTextToSpeechWithTimestampsRequest,
    //     requestOptions?: TextToSpeech.RequestOptions,
    // ): core.HttpResponsePromise<core.Stream<ElevenLabs.StreamingAudioChunkWithTimestampsResponse>> {
    //     return core.HttpResponsePromise.fromPromise(this.__streamWithTimestamps(voiceId, request, requestOptions));
    // }

    // private async __streamWithTimestamps(
    //     voiceId: string,
    //     request: ElevenLabs.StreamTextToSpeechWithTimestampsRequest,
    //     requestOptions?: TextToSpeech.RequestOptions,
    // ): Promise<core.WithRawResponse<core.Stream<ElevenLabs.StreamingAudioChunkWithTimestampsResponse>>> {
    //     const { enableLogging, optimizeStreamingLatency, outputFormat, ..._body } = request;
    //     const _queryParams: Record<string, string | string[] | object | object[] | null> = {};
    //     if (enableLogging != null) {
    //         _queryParams["enable_logging"] = enableLogging.toString();
    //     }

    //     if (optimizeStreamingLatency != null) {
    //         _queryParams["optimize_streaming_latency"] = optimizeStreamingLatency.toString();
    //     }

    //     if (outputFormat != null) {
    //         _queryParams["output_format"] = serializers.TextToSpeechStreamWithTimestampsRequestOutputFormat.jsonOrThrow(
    //             outputFormat,
    //             { unrecognizedObjectKeys: "strip" },
    //         );
    //     }

    //     let _headers: core.Fetcher.Args["headers"] = mergeHeaders(
    //         this._options?.headers,
    //         mergeOnlyDefinedHeaders({ "xi-api-key": requestOptions?.apiKey ?? this._options?.apiKey }),
    //         requestOptions?.headers,
    //     );
    //     const _response = await core.fetcher<ReadableStream>({
    //         url: core.url.join(
    //             (await core.Supplier.get(this._options.baseUrl)) ??
    //                 (await core.Supplier.get(this._options.environment)) ??
    //                 environments.ElevenLabsEnvironment.Production,
    //             `v1/text-to-speech/${encodeURIComponent(voiceId)}/stream/with-timestamps`,
    //         ),
    //         method: "POST",
    //         headers: _headers,
    //         contentType: "application/json",
    //         queryParameters: { ..._queryParams, ...requestOptions?.queryParams },
    //         requestType: "json",
    //         body: serializers.StreamTextToSpeechWithTimestampsRequest.jsonOrThrow(_body, {
    //             unrecognizedObjectKeys: "strip",
    //         }),
    //         responseType: "sse",
    //         timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
    //         maxRetries: requestOptions?.maxRetries,
    //         abortSignal: requestOptions?.abortSignal,
    //     });
    //     if (_response.ok) {
    //         return {
    //             data: new core.Stream({
    //                 stream: _response.body,
    //                 parse: async (data) => {
    //                     return serializers.StreamingAudioChunkWithTimestampsResponse.parseOrThrow(data, {
    //                         unrecognizedObjectKeys: "passthrough",
    //                         allowUnrecognizedUnionMembers: true,
    //                         allowUnrecognizedEnumValues: true,
    //                         breadcrumbsPrefix: ["response"],
    //                     });
    //                 },
    //                 signal: requestOptions?.abortSignal,
    //                 eventShape: {
    //                     type: "json",
    //                     messageTerminator: "\n",
    //                 },
    //             }),
    //             rawResponse: _response.rawResponse,
    //         };
    //     }

    //     if (_response.error.reason === "status-code") {
    //         switch (_response.error.statusCode) {
    //             case 422:
    //                 throw new ElevenLabs.UnprocessableEntityError(
    //                     serializers.HttpValidationError.parseOrThrow(_response.error.body, {
    //                         unrecognizedObjectKeys: "passthrough",
    //                         allowUnrecognizedUnionMembers: true,
    //                         allowUnrecognizedEnumValues: true,
    //                         breadcrumbsPrefix: ["response"],
    //                     }),
    //                     _response.rawResponse,
    //                 );
    //             default:
    //                 throw new errors.ElevenLabsError({
    //                     statusCode: _response.error.statusCode,
    //                     body: _response.error.body,
    //                     rawResponse: _response.rawResponse,
    //                 });
    //         }
    //     }

    //     switch (_response.error.reason) {
    //         case "non-json":
    //             throw new errors.ElevenLabsError({
    //                 statusCode: _response.error.statusCode,
    //                 body: _response.error.rawBody,
    //                 rawResponse: _response.rawResponse,
    //             });
    //         case "timeout":
    //             throw new errors.ElevenLabsTimeoutError(
    //                 "Timeout exceeded when calling POST /v1/text-to-speech/{voice_id}/stream/with-timestamps.",
    //             );
    //         case "unknown":
    //             throw new errors.ElevenLabsError({
    //                 message: _response.error.errorMessage,
    //                 rawResponse: _response.rawResponse,
    //             });
    //     }
    // }
}

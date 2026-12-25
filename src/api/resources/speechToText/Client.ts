import { INSPECT, inspected, printable, unlisted } from "../../../http/credentials.js";
import * as environments from "../../../environments.js";
import * as core from "../../../core/index.js";
import { handleRejectionsLater, mergeHeaders } from "../../../core/headers.js";
import { EndpointSupplier } from "../../../core/fetcher/EndpointSupplier.js";
import * as errors from "../../../errors/index.js";
import * as apiErrors from "../../../api/errors/index.js";
import { STTRequest } from "./requests/STTRequest.js";
import { checkingModel } from "../deprecatedModels.js";
import { STTResponse } from "./types/STTResponse.js";
import { HttpClient } from "../../../http/HttpClient.js";
import type { HttpClientOptions, UploadPart } from "../../../http/types.js";
import { sendWrite } from "../sendWrite.js";

export declare namespace SpeechToText {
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
        /** The maximum time to wait for a response in seconds. */
        timeoutInSeconds?: number | undefined;
        /** The number of times to retry the request. Defaults to 2. */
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
         * Top-level fields to add to the upload, such as one this version of the SDK does not have yet,
         * each replacing a field of its name: a `File` or `Blob` as a file, a string, number or boolean as text.
         * Any other object throws a `TypeError`. Named as in the ElevenLabs SDK; this call takes no `bodyParams`.
         */
        additionalBodyParameters?: Record<string, unknown> | undefined;
    }
}

export class SpeechToText {
    protected readonly _options: SpeechToText.Options;
    private readonly _http: HttpClient;

    constructor(_options: SpeechToText.Options = {}) {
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
     * Transcribe an audio or video file. Sent again after 408, 429 or 5xx, but not after a lost connection or a
     * timeout before a status arrives. Audio given as a stream is read whole before the request is sent:
     * `timeoutInSeconds` starts, and `abortSignal` is checked, once it has been read.
     *
     * @param {STTRequest} request
     * @param {SpeechToText.RequestOptions} requestOptions - Request-specific configuration.
     *
     * @throws {@link errors.FishAudioError} or a subclass: an {@link errors.APIError} per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioConnectionError} when the connection fails, {@link errors.FishAudioTimeoutError} on a timeout.
     *
     * @example
     *     import { createReadStream } from "fs";
     *     await client.speechToText.convert({
     *         audio: new File([], "audio.mp3"),
     *         model: "transcribe-2-pro",
     *     })
     *
     * @example
     *     // A plain transcript on transcribe-2-pro: no speaker markers, no event cues.
     *     const { text } = await client.speechToText.convert({
     *         audio: new File([], "audio.mp3"),
     *         model: "transcribe-2-pro",
     *         diarize: false,
     *         tag_audio_events: false,
     *     })
     */
    public convert(
        request: STTRequest,
        requestOptions?: SpeechToText.RequestOptions,
    ): core.HttpResponsePromise<STTResponse> {
        return core.HttpResponsePromise.fromPromise(
            sendWrite<STTResponse>(this._http, requestOptions, true, () => {
                const upload: UploadPart[] = [{ name: "audio", file: request.audio }];
                if (request.language != null) {
                    upload.push({ name: "language", text: request.language });
                }

                // The API's own default is true, which returns no segments.
                upload.push({ name: "ignore_timestamps", text: String(request.ignore_timestamps ?? false) });

                for (const field of [
                    "tag_audio_events",
                    "diarize",
                    "num_speakers",
                    "min_speakers",
                    "max_speakers",
                    "text_format",
                    "verbatim",
                ] as const) {
                    const value = request[field];
                    if (value != null) {
                        upload.push({ name: field, text: String(value) });
                    }
                }

                // One form field per term: the API reads a comma-joined string as a
                // single term and refuses it. A string from untyped code would be
                // iterated character by character, so it is refused here.
                if (request.keyterms != null && !Array.isArray(request.keyterms)) {
                    throw new TypeError("keyterms must be an array of strings, such as [\"Acme\"].");
                }
                for (const term of request.keyterms ?? []) {
                    // A form has no null: an item that is null or undefined is not sent.
                    if (term != null) {
                        upload.push({ name: "keyterms", text: term });
                    }
                }

                return {
                    method: "POST",
                    path: "/v1/asr",
                    upload,
                    // Last, so that it replaces a model header of the call in any spelling.
                    headers: { model: this.modelHeader(request.model, requestOptions?.headers) },
                    lost: { kind: "billed", what: "transcript" },
                };
            }),
        );
    }

    /**
     * The `model` header: the request's model, else one set in the call's or the
     * client's headers, read when the request is sent. A deprecated model, or none,
     * gets its notice then, as before.
     */
    private modelHeader(
        model: string | undefined,
        callHeaders: SpeechToText.RequestOptions["headers"],
    ): () => Promise<string | null | undefined> {
        let headers: core.Fetcher.Args["headers"] = mergeHeaders(this._options.headers, callHeaders);
        if (model != null) {
            headers = withModelHeader(headers, model);
        }
        const checked = checkingModel("asr", headers).model;
        return async () => (await EndpointSupplier.get(checked, { endpointMetadata: {} })) as string | null | undefined;
    }
}

/**
 * Sets the `model` header, dropping any header that differs from it only in
 * case (`Model`, `MODEL`), so the request never carries two of them.
 */
export function withModelHeader<THeaderValue>(
    headers: Record<string, THeaderValue>,
    model: string,
): Record<string, THeaderValue | string> {
    const result: Record<string, THeaderValue | string> = {};
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() !== "model") {
            result[key] = value;
        }
    }
    result.model = model;
    return result;
}

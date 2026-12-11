import * as environments from "../../../environments.js";
import * as core from "../../../core/index.js";
import { authorizationHeader, handleRejectionsLater, mergeHeaders, mergeOnlyDefinedHeaders } from "../../../core/headers.js";
import * as errors from "../../../errors/index.js";
import * as apiErrors from "../../../api/errors/index.js";
import { STTRequest } from "./requests/STTRequest.js";
import { checkingModel } from "../deprecatedModels.js";
import { STTResponse } from "./types/STTResponse.js";
import { jsonObject, toFishAudioError } from "../../errors/toFishAudioError.js";
import { checkBodyFieldOptions } from "../../../http/extraFields.js";

export declare namespace SpeechToText {
    export interface Options {
        environment?: core.Supplier<environments.FishAudioEnvironment | string>;
        /** Specify a custom URL to connect the client to. */
        baseUrl?: core.Supplier<string>;
        /** Override the Authorization header */
        apiKey?: core.Supplier<string | undefined>;
        /** Additional headers to include in requests. */
        headers?: Record<string, string | core.Supplier<string | null | undefined> | null | undefined>;
    }

    export interface RequestOptions {
        /** The maximum time to wait for a response in seconds. */
        timeoutInSeconds?: number;
        /** The number of times to retry the request. Defaults to 2. */
        maxRetries?: number;
        /** A hook to abort the request. */
        abortSignal?: AbortSignal;
        /** Override the Authorization header */
        apiKey?: string | undefined;
        /** Additional query string parameters to include in the request. */
        queryParams?: Record<string, unknown>;
        /** Additional headers to include in the request. */
        headers?: Record<string, string | core.Supplier<string | null | undefined> | null | undefined>;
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

    constructor(_options: SpeechToText.Options = {}) {
        this._options = _options;
        handleRejectionsLater(_options.headers, _options.apiKey);
    }

    /**
     * Transcribe an audio or video file.
     *
     * @param {STTRequest} request
     * @param {SpeechToText.RequestOptions} requestOptions - Request-specific configuration.
     *
     * @throws {@link errors.FishAudioError} or a subclass: one per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioTimeoutError} on a timeout.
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
        return core.HttpResponsePromise.fromPromise(this.__convert(request, requestOptions));
    }

    private async __convert(
        request: STTRequest,
        requestOptions?: SpeechToText.RequestOptions,
    ): Promise<core.WithRawResponse<STTResponse>> {
        handleRejectionsLater(requestOptions?.headers);
        checkBodyFieldOptions(requestOptions, true);
        const _request = await core.newFormData();
        await _request.appendFile("audio", request.audio);

        if (request.language != null) {
            _request.append("language", request.language);
        }

        // The API's own default is true, which returns no segments.
        _request.append("ignore_timestamps", String(request.ignore_timestamps ?? false));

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
                _request.append(field, String(value));
            }
        }

        // One form field per term: the API reads a comma-joined string as a
        // single term and refuses it. A string from untyped code would be
        // iterated character by character, so it is refused here.
        if (request.keyterms != null && !Array.isArray(request.keyterms)) {
            throw new TypeError("keyterms must be an array of strings, such as [\"Acme\"].");
        }
        for (const term of request.keyterms ?? []) {
            _request.append("keyterms", term);
        }

        if (requestOptions?.additionalBodyParameters != null) {
            _request.setFields(requestOptions.additionalBodyParameters);
        }
        const _maybeEncodedRequest = await _request.getRequest();
        const _authHeader = authorizationHeader(requestOptions?.apiKey, this._options?.apiKey);

        let _headers: core.Fetcher.Args["headers"] = mergeHeaders(
            this._options?.headers,
            mergeOnlyDefinedHeaders({
                Authorization: _authHeader,
            }),
            requestOptions?.headers,
        );
        if (request.model != null) {
            _headers = withModelHeader(_headers, request.model);
        }
        _headers = checkingModel("asr", _headers);
        const _response = await core.fetcher({
            url: core.url.join(
                (await core.Supplier.get(this._options.baseUrl)) ??
                    (await core.Supplier.get(this._options.environment)) ??
                    environments.FishAudioEnvironment.Production,
                "v1/asr",
            ),
            method: "POST",
            headers: _headers,
            queryParameters: { ...requestOptions?.queryParams },
            requestType: "file",
            duplex: _maybeEncodedRequest.duplex ?? "half",
            body: _maybeEncodedRequest.body,
            timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
            ...(requestOptions?.maxRetries != null ? { maxRetries: requestOptions.maxRetries } : {}),
            ...(requestOptions?.abortSignal != null ? { abortSignal: requestOptions.abortSignal } : {}),
        });
        if (_response.ok) {
            return { data: jsonObject<STTResponse>(_response.body, _response.rawResponse, "POST /v1/asr"), rawResponse: _response.rawResponse };
        }

        throw toFishAudioError(_response.error, _response.rawResponse, "POST /v1/asr");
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

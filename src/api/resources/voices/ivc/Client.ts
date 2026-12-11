import * as environments from "../../../../environments.js";
import * as core from "../../../../core/index.js";
import { authorizationHeader, handleRejectionsLater, mergeHeaders, mergeOnlyDefinedHeaders } from "../../../../core/headers.js";
import * as errors from "../../../../errors/index.js";
import * as apiErrors from "../../../../api/errors/index.js";
import { ModelEntity } from "../types/ModelEntity.js";
import { ModelCreateRequest } from "./requests/ModelCreateRequest.js";
import { appendList } from "../appendList.js";
import { jsonObject, toFishAudioError } from "../../../errors/toFishAudioError.js";
import { checkBodyFieldOptions } from "../../../../http/extraFields.js";

export declare namespace Ivc {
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
        /** Override the xi-api-key header */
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

export class Ivc {
    protected readonly _options: Ivc.Options;

    constructor(_options: Ivc.Options = {}) {
        this._options = _options;
        handleRejectionsLater(_options.headers, _options.apiKey);
    }

    /**
     * Create a voice clone and add it to your Voices
     *
     * @param {ModelCreateRequest} request
     * @param {Ivc.RequestOptions} requestOptions - Request-specific configuration.
     *
     * @throws {@link errors.FishAudioError} or a subclass: one per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioTimeoutError} on a timeout.
     *
     * @example
     *     import { createReadStream } from "fs";
     *     await client.voices.ivc.create({
     *         title: "title",
     *         voices: [fs.createReadStream("/path/to/your/file")],
     *     })
     */
    public create(
        request: ModelCreateRequest,
        requestOptions?: Ivc.RequestOptions,
    ): core.HttpResponsePromise<ModelEntity> {
        return core.HttpResponsePromise.fromPromise(this.__create(request, requestOptions));
    }

    private async __create(
        request: ModelCreateRequest,
        requestOptions?: Ivc.RequestOptions,
    ): Promise<core.WithRawResponse<ModelEntity>> {
        handleRejectionsLater(requestOptions?.headers);
        checkBodyFieldOptions(requestOptions, true);
        const _request = await core.newFormData();
        _request.append("type", request.type ?? "tts");
        _request.append("title", request.title);
        _request.append("train_mode", request.train_mode ?? "fast");
        for (const _file of request.voices) {
            await _request.appendFile("voices", _file);
        }

        if (request.visibility != null) {
            _request.append("visibility", request.visibility);
        }

        if (request.description != null) {
            _request.append("description", request.description);
        }

        if (request.cover_image != null) {
            await _request.appendFile("cover_image", request.cover_image);
        }

        if (request.texts != null) {
            appendList(_request, "texts", request.texts);
        }

        if (request.tags != null) {
            appendList(_request, "tags", request.tags);
        }

        if (request.enhance_audio_quality != null) {
            _request.append("enhance_audio_quality", request.enhance_audio_quality.toString());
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

        const _response = await core.fetcher({
            url: core.url.join(
                (await core.Supplier.get(this._options.baseUrl)) ??
                    (await core.Supplier.get(this._options.environment)) ??
                    environments.FishAudioEnvironment.Production,
                "model",
            ),
            method: "POST",
            headers: _headers,
            queryParameters: requestOptions?.queryParams ?? {},
            requestType: "file",
            duplex: _maybeEncodedRequest.duplex ?? "half",
            body: _maybeEncodedRequest.body,
            timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
            ...(requestOptions?.maxRetries != null ? { maxRetries: requestOptions.maxRetries } : {}),
            ...(requestOptions?.abortSignal != null ? { abortSignal: requestOptions.abortSignal } : {}),
        });
        if (_response.ok) {
            return {
                data: jsonObject<ModelEntity>(_response.body, _response.rawResponse, "POST /model"),
                rawResponse: _response.rawResponse,
            };
        }

        throw toFishAudioError(_response.error, _response.rawResponse, "POST /model");
    }
}

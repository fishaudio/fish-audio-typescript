import { INSPECT, inspected, printable, unlisted } from "../../../../http/credentials.js";
import * as environments from "../../../../environments.js";
import * as core from "../../../../core/index.js";
import { handleRejectionsLater } from "../../../../core/headers.js";
import * as errors from "../../../../errors/index.js";
import * as apiErrors from "../../../../api/errors/index.js";
import { ModelEntity } from "../types/ModelEntity.js";
import { ModelCreateRequest } from "./requests/ModelCreateRequest.js";
import { listParts, pushParts } from "../listParts.js";
import { HttpClient } from "../../../../http/HttpClient.js";
import type { HttpClientOptions, UploadPart } from "../../../../http/types.js";
import { sendWrite } from "../../sendWrite.js";

export declare namespace Ivc {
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
        /** Override the xi-api-key header */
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

export class Ivc {
    protected readonly _options: Ivc.Options;
    private readonly _http: HttpClient;

    constructor(_options: Ivc.Options = {}) {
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
     * Create a voice clone and add it to your Voices. Sent again after 408, 429 or 5xx, but not after a lost
     * connection or a timeout before a status arrives. Files given as streams are read whole before the request is sent:
     * `timeoutInSeconds` starts, and `abortSignal` is checked, once they have been read.
     *
     * @param {ModelCreateRequest} request
     * @param {Ivc.RequestOptions} requestOptions - Request-specific configuration.
     *
     * @throws {@link errors.FishAudioError} or a subclass: an {@link errors.APIError} per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioConnectionError} when the connection fails, {@link errors.FishAudioTimeoutError} on a timeout.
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
        return core.HttpResponsePromise.fromPromise(
            sendWrite<ModelEntity>(this._http, requestOptions, true, () => {
                const upload: UploadPart[] = [
                    { name: "type", text: request.type ?? "tts" },
                    { name: "title", text: request.title },
                    { name: "train_mode", text: request.train_mode ?? "fast" },
                ];
                for (const file of request.voices) {
                    upload.push({ name: "voices", file });
                }
                if (request.visibility != null) {
                    upload.push({ name: "visibility", text: request.visibility });
                }
                if (request.description != null) {
                    upload.push({ name: "description", text: request.description });
                }
                if (request.cover_image != null) {
                    upload.push({ name: "cover_image", file: request.cover_image });
                }
                if (request.texts != null) {
                    pushParts(upload, listParts("texts", request.texts));
                }
                if (request.tags != null) {
                    pushParts(upload, listParts("tags", request.tags));
                }
                if (request.enhance_audio_quality != null) {
                    upload.push({ name: "enhance_audio_quality", text: request.enhance_audio_quality.toString() });
                }
                if (request.generate_sample != null) {
                    upload.push({ name: "generate_sample", text: request.generate_sample.toString() });
                }
                return { method: "POST", path: "/model", upload, lost: { kind: "create", noun: "voice", plural: "voices" } };
            }),
        );
    }
}

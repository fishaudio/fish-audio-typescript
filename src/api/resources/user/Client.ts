import { INSPECT, inspected, printable, unlisted } from "../../../http/credentials.js";
import * as environments from "../../../environments.js";
import * as core from "../../../core/index.js";
import { handleRejectionsLater } from "../../../core/headers.js";
import * as errors from "../../../errors/index.js";
import * as apiErrors from "../../../api/errors/index.js";
import { APICreditResponse } from "./types/APICreditResponse.js";
import { PackageResponse } from "./types/PackageResponse.js";
import type { BillingUsage } from "./types/BillingUsage.js";
import type { GetBillingUsageParams } from "./requests/GetBillingUsageParams.js";
import { HttpClient } from "../../../http/HttpClient.js";
import type { HttpClientOptions } from "../../../http/types.js";

export declare namespace User {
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
         * Ignored: these calls are GETs and send no body, as in the ElevenLabs SDK, so that code written for it
         * compiles. These calls take no `bodyParams`; passing both names throws a `TypeError`.
         */
        additionalBodyParameters?: Record<string, unknown> | undefined;
    }
}

export class User {
    protected readonly _options: User.Options;
    private readonly _http: HttpClient;

    constructor(_options: User.Options = {}) {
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
     * Gets the user's API credit. Sent again after a lost connection, 408, 429 or 5xx.
     *
     * @throws {@link errors.FishAudioError} or a subclass: an {@link errors.APIError} per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioConnectionError} when the connection fails, {@link errors.FishAudioTimeoutError} on a timeout.
     *
     * @example
     *     await client.user.get_api_credit()
     */
    public get_api_credit(requestOptions?: User.RequestOptions): core.HttpResponsePromise<APICreditResponse> {
        return core.HttpResponsePromise.fromPromise(
            this._http
                .request<APICreditResponse>({ method: "GET", path: "/wallet/self/api-credit", retry: "read", relativeBaseUrl: true }, requestOptions)
                .withRawResponse(),
        );
    }

    /**
     * Gets the user's package. Sent again after a lost connection, 408, 429 or 5xx.
     *
     * @throws {@link errors.FishAudioError} or a subclass: an {@link errors.APIError} per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioConnectionError} when the connection fails, {@link errors.FishAudioTimeoutError} on a timeout.
     *
     * @example
     *     await client.user.get_package()
     */
    public get_package(requestOptions?: User.RequestOptions): core.HttpResponsePromise<PackageResponse> {
        return core.HttpResponsePromise.fromPromise(
            this._http
                .request<PackageResponse>({ method: "GET", path: "/wallet/self/package", retry: "read", relativeBaseUrl: true }, requestOptions)
                .withRawResponse(),
        );
    }

    /**
     * Gets the daily billing usage and cost of the whole team, across all API keys. Needs a key with the
     * `billing:read` scope, or a Classic key of a team owner, admin or billing member. Days are UTC; amounts are
     * exact decimal strings in USD dollars. Past days can be restated: read the trailing 7 days again and compare
     * `last_changed_at`. Sent again after a lost connection, 408, 429 or 5xx.
     *
     * @param {GetBillingUsageParams} request
     * @param {User.RequestOptions} requestOptions - Request-specific configuration.
     *
     * @throws {@link errors.FishAudioError} or a subclass: an {@link errors.APIError} per HTTP status (such as {@link apiErrors.NotFoundError}),
     * {@link errors.FishAudioConnectionError} when the connection fails, {@link errors.FishAudioTimeoutError} on a timeout.
     *
     * @example
     *     await client.user.getBillingUsage({ group_by: "product" }) // 30 UTC days up to today
     */
    public getBillingUsage(
        request: GetBillingUsageParams = {},
        requestOptions?: User.RequestOptions,
    ): core.HttpResponsePromise<BillingUsage> {
        // Only the documented fields go into the URL; other query parameters go in `requestOptions.queryParams`.
        const { from, to, group_by, product, model, include_empty_days, team_id } = request;
        const query = { from, to, group_by, product, model, include_empty_days, team_id };
        return core.HttpResponsePromise.fromPromise(
            this._http
                .request<BillingUsage>({ method: "GET", path: "/v1/billing/usage", query, retry: "read", relativeBaseUrl: true }, requestOptions)
                .withRawResponse(),
        );
    }
}

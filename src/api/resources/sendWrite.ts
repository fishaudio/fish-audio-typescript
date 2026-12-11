import type * as core from "../../core/index.js";
import { handleRejectionsLater } from "../../core/headers.js";
import { checkBodyFieldOptions } from "../../http/extraFields.js";
import type { HttpClient } from "../../http/HttpClient.js";
import type { Operation, RetryableRequestOptions } from "../../http/types.js";

/**
 * Sends one of the older writes (voice create, update and delete, speech to
 * text) through the shared core and returns what they always returned.
 *
 * As before: both body option names in one call throw a `TypeError`, an upload's
 * `additionalBodyParameters` is checked before any file is read, and `bodyParams`,
 * and `idempotencyKey`, which these calls do not take, are ignored. The operation is built inside the
 * promise, so a bad argument rejects it instead of throwing.
 */
export async function sendWrite<T>(
    http: HttpClient,
    requestOptions: (RetryableRequestOptions & { bodyParams?: unknown }) | undefined,
    upload: boolean,
    operation: () => Omit<Operation, "retry"> & Required<Pick<Operation, "lost">>,
): Promise<core.WithRawResponse<T>> {
    const options = writeOptions(requestOptions, upload);
    // Sent again on 408, 429 and 5xx, as these calls always were (decision D1),
    // waiting as the response headers say, but not after a lost connection or a
    // timeout before a status arrives.
    // These writes took a relative base URL, such as "/api/fish", in 0.12.0 and 0.13.1.
    return http.request<T>({ ...operation(), retry: "status", relativeBaseUrl: true }, options).withRawResponse();
}

/**
 * The options an older write passes to the core, checked as they always were.
 * Each is read by name, once, as the older calls read them, so an options object
 * that has them through a getter or its prototype (a class instance,
 * `Object.create(defaults)`) works as before. They take neither `bodyParams` nor
 * `idempotencyKey`: both are ignored, as they always were. (An `idempotencyKey`
 * would make the core drop an `Idempotency-Key` header the caller set.) Throws,
 * so call it inside the call's promise.
 */
export function writeOptions(
    requestOptions: (RetryableRequestOptions & { bodyParams?: unknown }) | undefined,
    upload: boolean,
): RetryableRequestOptions {
    const headers = requestOptions?.headers;
    handleRejectionsLater(headers);
    const additionalBodyParameters = requestOptions?.additionalBodyParameters;
    checkBodyFieldOptions({ bodyParams: requestOptions?.bodyParams as Record<string, unknown> | undefined, additionalBodyParameters }, upload);
    return {
        timeoutInSeconds: requestOptions?.timeoutInSeconds,
        maxRetries: requestOptions?.maxRetries,
        abortSignal: requestOptions?.abortSignal,
        apiKey: requestOptions?.apiKey,
        queryParams: requestOptions?.queryParams,
        headers,
        additionalBodyParameters,
    };
}

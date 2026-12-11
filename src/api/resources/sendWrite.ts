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
 * which these calls do not take, is ignored. The operation is built inside the
 * promise, so a bad argument rejects it instead of throwing.
 */
export async function sendWrite<T>(
    http: HttpClient,
    requestOptions: (RetryableRequestOptions & { bodyParams?: unknown }) | undefined,
    upload: boolean,
    operation: () => Omit<Operation, "retry">,
): Promise<core.WithRawResponse<T>> {
    handleRejectionsLater(requestOptions?.headers);
    checkBodyFieldOptions(requestOptions as Parameters<typeof checkBodyFieldOptions>[0], upload);
    const { bodyParams: _ignored, ...options } = { ...requestOptions };
    // Sent again on 408, 429 and 5xx, as these calls always were (decision D1),
    // but not after a lost connection or a timeout.
    return http.request<T>({ ...operation(), retry: "status" }, options).withRawResponse();
}

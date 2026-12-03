import { toJson } from "../json.js";
import { withUserAgent } from "../userAgent.js";
import { APIResponse } from "./APIResponse.js";
import { createRequestUrl } from "./createRequestUrl.js";
import { EndpointMetadata } from "./EndpointMetadata.js";
import { EndpointSupplier } from "./EndpointSupplier.js";
import { getErrorResponseBody } from "./getErrorResponseBody.js";
import type { ErrorBodyRead } from "./readErrorBody.js";
import { getFetchFn } from "./getFetchFn.js";
import { getRequestBody } from "./getRequestBody.js";
import { getResponseBody } from "./getResponseBody.js";
import { makeRequest } from "./makeRequest.js";
import { abortRawResponse, toRawResponse, unknownRawResponse } from "./RawResponse.js";
import { requestWithRetries } from "./requestWithRetries.js";
import { RequestTimedOut } from "./signals.js";

export type FetchFunction = <R = unknown>(args: Fetcher.Args) => Promise<APIResponse<R, Fetcher.Error>>;

export declare namespace Fetcher {
    export interface Args {
        url: string;
        method: string;
        contentType?: string;
        headers?: Record<string, string | EndpointSupplier<string | null | undefined> | null | undefined>;
        queryParameters?: Record<string, unknown>;
        body?: unknown;
        timeoutMs?: number;
        maxRetries?: number;
        withCredentials?: boolean;
        abortSignal?: AbortSignal;
        requestType?: "json" | "file" | "bytes";
        responseType?: "json" | "blob" | "sse" | "streaming" | "text" | "arrayBuffer" | "binary-response";
        duplex?: "half";
        endpointMetadata?: EndpointMetadata;
    }

    export type Error = FailedStatusCodeError | NonJsonError | TimeoutError | UnknownError;

    export interface FailedStatusCodeError {
        reason: "status-code";
        statusCode: number;
        body: unknown;
        /** The facts of the body the error message is built from, when it was read. */
        read?: ErrorBodyRead;
        /** Why the body could not be read, when it could not; `body` is then `undefined`. */
        cause?: unknown;
    }

    export interface NonJsonError {
        reason: "non-json";
        statusCode: number;
        rawBody: string;
    }

    export interface TimeoutError {
        reason: "timeout";
    }

    export interface UnknownError {
        reason: "unknown";
        errorMessage: string;
    }
}

async function getHeaders(args: Fetcher.Args): Promise<Record<string, string>> {
    const newHeaders: Record<string, string> = {};
    const bodyContentType = args.body !== undefined ? args.contentType : undefined;
    if (bodyContentType != null) {
        newHeaders["Content-Type"] = bodyContentType;
    }

    if (args.headers == null) {
        return withUserAgent(newHeaders);
    }

    for (const [header, value] of Object.entries(args.headers)) {
        // When the SDK set Content-Type from the body, a caller's Content-Type in
        // another spelling replaces it, as one in the same spelling does.
        const key = bodyContentType != null && header.toLowerCase() === "content-type" ? "Content-Type" : header;
        const result = await EndpointSupplier.get(value, { endpointMetadata: args.endpointMetadata ?? {} });
        if (typeof result === "string") {
            newHeaders[key] = result;
            continue;
        }
        if (result == null) {
            continue;
        }
        newHeaders[key] = `${result}`;
    }
    // Every HTTP request goes through here, also from a resource client built without FishAudioClient.
    return withUserAgent(newHeaders);
}

export async function fetcherImpl<R = unknown>(args: Fetcher.Args): Promise<APIResponse<R, Fetcher.Error>> {
    const url = createRequestUrl(args.url, args.queryParameters);
    const requestBody: BodyInit | undefined = await getRequestBody({
        body: args.body,
        type: args.requestType === "json" ? "json" : "other",
    });
    const fetchFn = await getFetchFn();

    let response: Response;
    try {
        response = await requestWithRetries(
            async () =>
                makeRequest(
                    fetchFn,
                    url,
                    args.method,
                    await getHeaders(args),
                    requestBody,
                    args.timeoutMs,
                    args.abortSignal,
                    args.withCredentials,
                    args.duplex,
                ),
            args.maxRetries,
        );
    } catch (error) {
        if (args.abortSignal?.aborted) {
            return userAborted();
        }
        if (error instanceof RequestTimedOut) {
            return { ok: false, error: { reason: "timeout" }, rawResponse: abortRawResponse };
        }
        // Anything else before a response, such as a header function that threw.
        return unknownError(error);
    }

    // The response is kept from here on, so a body that cannot be read still
    // reports the status and headers.
    const rawResponse = toRawResponse(response);
    if (response.status >= 200 && response.status < 400) {
        try {
            return {
                ok: true,
                body: (await getResponseBody(response, args.responseType)) as R,
                headers: response.headers,
                rawResponse,
            };
        } catch (error) {
            if (args.abortSignal?.aborted) {
                return userAborted();
            }
            return unknownError(error);
        }
    }

    let errorBody: Awaited<ReturnType<typeof getErrorResponseBody>>;
    try {
        errorBody = await getErrorResponseBody(response);
    } catch (cause) {
        // The status is known, so it is reported, whatever stopped the read.
        return { ok: false, error: { reason: "status-code", statusCode: response.status, body: undefined, cause }, rawResponse };
    }
    return {
        ok: false,
        error: { reason: "status-code", statusCode: response.status, body: errorBody.body, read: errorBody.read },
        rawResponse,
    };
}

/** A caller's abort, reported as it always has been. */
function userAborted(): APIResponse<never, Fetcher.Error> {
    return {
        ok: false,
        error: { reason: "unknown", errorMessage: "The user aborted a request" },
        rawResponse: abortRawResponse,
    };
}

function unknownError(error: unknown): APIResponse<never, Fetcher.Error> {
    return {
        ok: false,
        error: {
            reason: "unknown",
            errorMessage: error instanceof Error ? error.message : toJson(error),
        },
        rawResponse: unknownRawResponse,
    };
}

export const fetcher: FetchFunction = fetcherImpl;

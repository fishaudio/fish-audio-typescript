import { checkedHeader } from "../../http/guards.js";
import { toJson } from "../json.js";
import { withUserAgent } from "../userAgent.js";
import { APIResponse } from "./APIResponse.js";
import { createRequestUrl } from "./createRequestUrl.js";
import { EndpointMetadata } from "./EndpointMetadata.js";
import { EndpointSupplier } from "./EndpointSupplier.js";
import { getErrorResponseBody } from "./getErrorResponseBody.js";
import { getFetchFn } from "./getFetchFn.js";
import { getRequestBody } from "./getRequestBody.js";
import { getResponseBody, NonJsonBody } from "./getResponseBody.js";
import { isResponseWithBody } from "./ResponseWithBody.js";
import { makeRequest, type RequestAttempt } from "./makeRequest.js";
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
    const headers = withUserAgent(newHeaders);
    for (const [name, value] of Object.entries(headers)) {
        checkedHeader(name, value);
    }
    return headers;
}

export async function fetcherImpl<R = unknown>(args: Fetcher.Args): Promise<APIResponse<R, Fetcher.Error>> {
    const url = createRequestUrl(args.url, args.queryParameters);
    const requestBody: BodyInit | undefined = await getRequestBody({
        body: args.body,
        type: args.requestType === "json" ? "json" : "other",
    });
    const fetchFn = await getFetchFn();

    let attempt: RequestAttempt;
    try {
        attempt = await requestWithRetries(
            async () =>
                makeRequest(
                    fetchFn,
                    url,
                    args.method,
                    () => getHeaders(args),
                    requestBody,
                    args.timeoutMs,
                    args.abortSignal,
                    args.withCredentials,
                    args.duplex,
                ),
            args.maxRetries,
            (retried) => {
                retried.timer?.stop();
                // Frees the connection; the body of a retried response is not read.
                const body: unknown = retried.response.body;
                if (typeof (body as ReadableStream | null)?.cancel === "function") {
                    (body as ReadableStream).cancel().catch(() => {});
                } else if (typeof (body as { destroy?: unknown } | null)?.destroy === "function") {
                    // A Node.js stream, as node-fetch returns.
                    (body as { destroy: () => void }).destroy();
                }
            },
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
    const { response, timer } = attempt;
    const rawResponse = toRawResponse(response);
    if (response.status >= 200 && response.status < 400) {
        if (args.responseType === "streaming" || args.responseType === "sse") {
            // A stream can be long, so the timeout ends with the headers, and
            // the body is handed over as it is: the runtime's own limit
            // between chunks applies (on Node.js, undici's 300 s `bodyTimeout`).
            timer?.stop();
            return {
                ok: true,
                body: (isResponseWithBody(response) ? response.body : undefined) as R,
                headers: response.headers,
                rawResponse,
            };
        }
        // A body that is read whole is read within the same timeout as the
        // request: the timer stops once it has arrived.
        try {
            return {
                ok: true,
                body: (await getResponseBody(response, args.responseType)) as R,
                headers: response.headers,
                rawResponse,
            };
        } catch (error) {
            if (error instanceof NonJsonBody) {
                const nonJson = { reason: "non-json", statusCode: response.status, rawBody: error.text } as const;
                // A 3xx is passed on as it always was, with this as its body.
                return response.status < 300
                    ? { ok: false, error: nonJson, rawResponse }
                    : { ok: true, body: { ok: false, error: nonJson } as R, headers: response.headers, rawResponse };
            }
            if (args.abortSignal?.aborted) {
                return userAborted();
            }
            if (timer?.fired) {
                return { ok: false, error: { reason: "timeout" }, rawResponse };
            }
            return unknownError(error);
        } finally {
            timer?.stop();
        }
    }

    let body: unknown;
    try {
        body = await getErrorResponseBody(response);
    } catch (error) {
        // The status is known, so it is reported, whatever stopped the read
        // (the timeout included, as `cause`, with the timer's own reason).
        const cause = timer?.fired ? timer.signal.reason : error;
        return { ok: false, error: { reason: "status-code", statusCode: response.status, body: undefined, cause }, rawResponse };
    } finally {
        timer?.stop();
    }
    return { ok: false, error: { reason: "status-code", statusCode: response.status, body }, rawResponse };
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

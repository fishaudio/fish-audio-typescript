import { toJson } from "../json.js";
import { withUserAgent } from "../userAgent.js";
import { APIResponse } from "./APIResponse.js";
import { createRequestUrl } from "./createRequestUrl.js";
import { EndpointMetadata } from "./EndpointMetadata.js";
import { EndpointSupplier } from "./EndpointSupplier.js";
import { getErrorResponseBody } from "./getErrorResponseBody.js";
import { getFetchFn } from "./getFetchFn.js";
import { getRequestBody } from "./getRequestBody.js";
import { getResponseBody } from "./getResponseBody.js";
import { makeRequest, type RequestAttempt } from "./makeRequest.js";
import { abortRawResponse, type RawResponse, toRawResponse, unknownRawResponse } from "./RawResponse.js";
import { requestWithRetries } from "./requestWithRetries.js";
import { RequestTimedOut, type RequestTimer } from "./signals.js";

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
        /**
         * The error a streamed body (`responseType` "streaming" or "sse") fails
         * with when no data arrives within `timeoutMs`. Defaults to a
         * `DOMException` named "TimeoutError".
         */
        streamTimeoutError?: (rawResponse: RawResponse) => unknown;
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
    return withUserAgent(newHeaders);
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
                retried.response.body?.cancel().catch(() => {});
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
            // A stream can be long, so it has no total limit: the timeout
            // applies to each wait for the next piece of data instead.
            timer?.stop();
            const body =
                timer != null && response.body != null && typeof response.body.getReader === "function"
                    ? limitEachRead(
                          response.body,
                          timer,
                          // Bound here, so the stream does not keep the request (and its upload) alive.
                          bindTimeoutError(args.streamTimeoutError ?? defaultStreamTimeoutError, rawResponse),
                      )
                    : response.body;
            return { ok: true, body: body as R, headers: response.headers, rawResponse };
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
    } catch (cause) {
        // The status is known, so it is reported, whatever stopped the read
        // (the timeout included, as `cause`).
        return { ok: false, error: { reason: "status-code", statusCode: response.status, body: undefined, cause }, rawResponse };
    } finally {
        timer?.stop();
    }
    return { ok: false, error: { reason: "status-code", statusCode: response.status, body }, rawResponse };
}

function defaultStreamTimeoutError(): unknown {
    return new DOMException("The request timed out.", "TimeoutError");
}

function bindTimeoutError(make: (rawResponse: RawResponse) => unknown, rawResponse: RawResponse): () => unknown {
    return () => make(rawResponse);
}

/**
 * `body`, with `timer` running only while a read waits for data from the
 * server: a slow consumer is not timed. When it fires, the request is aborted
 * and the stream fails with `timeoutError()`.
 */
function limitEachRead(
    body: ReadableStream<Uint8Array>,
    timer: RequestTimer,
    timeoutError: () => unknown,
): ReadableStream<Uint8Array> {
    // Taken at the first read, so a stream that is never read stays as the
    // response's own body, which is released with it.
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    return new ReadableStream<Uint8Array>(
        {
            async pull(controller) {
                if (reader == null) {
                    reader = body.getReader();
                    // An abort while nobody reads still reaches the stream.
                    reader.closed.catch((error) => controller.error(timer.fired ? timeoutError() : error));
                }
                timer.start();
                try {
                    const { done, value } = await reader.read();
                    if (done) {
                        controller.close();
                    } else {
                        controller.enqueue(value);
                    }
                } catch (error) {
                    controller.error(timer.fired ? timeoutError() : error);
                } finally {
                    timer.stop();
                }
            },
            cancel(reason) {
                timer.stop();
                return reader != null ? reader.cancel(reason) : body.cancel(reason);
            },
        },
        // No read ahead: `pull` runs only when the consumer asks for data.
        { highWaterMark: 0 },
    );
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

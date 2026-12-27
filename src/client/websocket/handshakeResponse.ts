import type { IncomingMessage } from "node:http";
import { statusError } from "../../api/errors/toFishAudioError.js";
import { Headers } from "../../core/fetcher/Headers.js";
import type { RawResponse } from "../../core/fetcher/RawResponse.js";
import { APIError } from "../../errors/APIError.js";
import { setKeyAdvice } from "../../http/keyAdvice.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

// The handshake response of both realtime clients (speech to text and text to
// speech), so that a refused connection is reported the same way by both.

/** Most of a refused handshake's response body that is read. */
const MAX_REFUSAL_BODY_BYTES = 64 * 1024;

/** How long the rest of a refused handshake's body is waited for. */
const REFUSAL_BODY_WAIT_MS = 1000;

/**
 * The headers with every value as sent, joined as `fetch` joins them.
 * `response.headers` has joined a repeated header already, and `append` would
 * trim an empty last value off it: `t1` and an empty one would read `t1,`.
 */
function headersOf(response: IncomingMessage): Headers {
    const headers = new Headers();
    // Names and values, alternating.
    for (let i = 0; i + 1 < response.rawHeaders.length; i += 2) {
        headers.append(response.rawHeaders[i]!, response.rawHeaders[i + 1]!);
    }
    return headers;
}

/**
 * The error for a WebSocket handshake the server answered with an HTTP
 * response instead of an upgrade. An error status gets the class and the
 * message HTTP calls give, the message from the body only when it was
 * received whole; any other response (a 200 page, a redirect) says the
 * connection was refused.
 *
 * @param keyAdvice - What to do about a refused API key, when the SDK's own was sent.
 */
export function handshakeError(
    url: string,
    response: IncomingMessage,
    body: unknown,
    complete: boolean,
    keyAdvice: string | undefined,
): APIError {
    const headers = headersOf(response);
    const statusCode = response.statusCode ?? 0;
    const rawResponse: RawResponse = {
        headers,
        redirected: false,
        status: statusCode,
        statusText: response.statusMessage ?? "",
        type: "basic",
        url,
    };
    setKeyAdvice(rawResponse, keyAdvice);
    // The message and the error code read only a body received whole; `body` keeps what arrived.
    const shown = complete ? body : undefined;
    const error =
        statusCode >= 400
            ? statusError(statusCode, shown, rawResponse)
            : new APIError(
                  statusCode,
                  shown,
                  rawResponse,
                  `The realtime connection was refused. ${httpErrorMessage(statusCode, undefined, rawResponse.statusText)}`,
              );
    return withResponse(error, statusCode, body, rawResponse, shown);
}

/** The handshake response in the shape HTTP calls report theirs. */
export function upgradeResponse(url: string, response: IncomingMessage): RawResponse {
    return {
        headers: headersOf(response),
        redirected: false,
        status: response.statusCode ?? 0,
        statusText: response.statusMessage ?? "",
        type: "basic",
        url,
    };
}

export interface RefusalBody {
    /** `error.body`: the parsed JSON, else the text, else `undefined` for an empty body. */
    body: unknown;
    /** Whether the body was received whole: the response ended, with all its declared `Content-Length`, within 64 KiB. */
    complete: boolean;
}

/**
 * Reads a refused handshake's body once, as `body` was always read. A body
 * cut short by the timer, an early close, an error or the 64 KiB limit is
 * not `complete`.
 */
export function readRefusalBody(response: IncomingMessage): Promise<RefusalBody> {
    return new Promise((resolve) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        const finish = (ended: boolean): void => {
            if (done) {
                return;
            }
            done = true;
            clearTimeout(timer);
            const declared = response.headers["content-length"];
            const complete =
                ended &&
                response.complete &&
                size <= MAX_REFUSAL_BODY_BYTES &&
                (declared === undefined || Number(declared) === size);
            const text = Buffer.concat(chunks).toString("utf8");
            let body: unknown = undefined;
            if (text !== "") {
                try {
                    body = JSON.parse(text);
                } catch {
                    body = text;
                }
            }
            resolve({ body, complete });
        };
        const timer = setTimeout(() => finish(false), REFUSAL_BODY_WAIT_MS);
        response.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size <= MAX_REFUSAL_BODY_BYTES) {
                chunks.push(chunk);
            }
        });
        response.once("end", () => finish(true));
        response.once("error", () => finish(false));
        response.once("close", () => finish(false));
    });
}

import type { IncomingMessage } from "node:http";
import * as apiErrors from "../../api/errors/index.js";
import { Headers } from "../../core/fetcher/Headers.js";
import type { RawResponse } from "../../core/fetcher/RawResponse.js";
import { FishAudioError } from "../../errors/FishAudioError.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

// The handshake response of both realtime clients (speech to text and text to
// speech), so that a refused connection is reported the same way by both.

/** Most of a refused handshake's response body that is read. */
const MAX_REFUSAL_BODY_BYTES = 64 * 1024;

/** How long the rest of a refused handshake's body is waited for. */
const REFUSAL_BODY_WAIT_MS = 1000;

/**
 * The error for a WebSocket handshake the server answered with an HTTP
 * response instead of an upgrade. An error status gets the message HTTP
 * calls give, from the body only when it was received whole; any other
 * response (a 200 page, a redirect) says the connection was refused.
 */
export function handshakeError(url: string, response: IncomingMessage, body: unknown, complete: boolean): FishAudioError {
    const headers = new Headers();
    for (const [name, value] of Object.entries(response.headers)) {
        for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
            headers.append(name, item);
        }
    }
    const statusCode = response.statusCode ?? 0;
    const rawResponse: RawResponse = {
        headers,
        redirected: false,
        status: statusCode,
        statusText: response.statusMessage ?? "",
        type: "basic",
        url,
    };
    // The message reads only a body received whole; `body` keeps what arrived.
    const shown = complete ? body : undefined;
    let error: FishAudioError;
    switch (statusCode) {
        case 400:
            error = new apiErrors.BadRequestError(shown as apiErrors.BadRequestErrorBody, rawResponse);
            break;
        case 401:
            error = new apiErrors.UnauthorizedError(shown, rawResponse);
            break;
        case 403:
            error = new apiErrors.ForbiddenError(shown, rawResponse);
            break;
        case 404:
            error = new apiErrors.NotFoundError(shown, rawResponse);
            break;
        default: {
            const status = httpErrorMessage(statusCode, statusCode >= 400 ? shown : undefined, rawResponse.statusText);
            error = new FishAudioError({
                message: statusCode >= 400 ? status : `The realtime connection was refused. ${status}`,
            });
        }
    }
    return withResponse(error, statusCode, body, rawResponse);
}

/** The handshake response in the shape HTTP calls report theirs. */
export function upgradeResponse(url: string, response: IncomingMessage): RawResponse {
    const headers = new Headers();
    for (const [name, value] of Object.entries(response.headers)) {
        for (const item of Array.isArray(value) ? value : [value ?? ""]) {
            headers.append(name, item);
        }
    }
    return {
        headers,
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

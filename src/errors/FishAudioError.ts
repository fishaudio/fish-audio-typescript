import * as core from "../core/index.js";
import { toJson } from "../core/json.js";
import type { FieldError } from "../api/errors/UnprocessableEntityError.js";

export class FishAudioError extends Error {
    public readonly statusCode?: number | undefined;
    public readonly body?: unknown | undefined;
    public readonly rawResponse?: core.RawResponse | undefined;
    /** The API's machine-readable reason, such as `concurrency_limit_exceeded` (`reason` in the body, else `code`). */
    declare public readonly reason?: string | undefined;
    /** The fields that failed validation, when the API lists them. */
    declare public readonly errors?: FieldError[] | undefined;
    /** Seconds to wait before trying again, when the API says so. */
    declare public readonly retryAfter?: number | undefined;
    /** The API's id for this request, when it sends one. Include it when you contact support. */
    declare public readonly requestId?: string | undefined;
    /**
     * The `x-fish-trace-id` of `rawResponse`. Include it when you contact support. `undefined` when there
     * is none of at most 128 printable ASCII characters without a space, and always on a `RealtimeSTTError`.
     */
    declare public readonly traceId?: string | undefined;
    /**
     * The API's machine-readable code for an error response, such as `invalid_api_key` or
     * `invalid_audio`: the `x-fish-error-code` header, else the body's `reason`, else its `code`.
     * Only a short plain token (at most 64 letters, digits and `_.:-`) counts.
     * Set on an `APIError` only: an error after a success's headers, such as a `TTSStreamError`,
     * and an error on an open realtime connection have none.
     */
    declare public readonly errorCode?: string | undefined;

    constructor({
        message,
        statusCode,
        body,
        rawResponse,
    }: {
        message?: string | undefined;
        statusCode?: number | undefined;
        body?: unknown;
        rawResponse?: core.RawResponse | undefined;
    }) {
        super(buildMessage({ message, statusCode, body }));
        this.statusCode = statusCode;
        this.body = body;
        this.rawResponse = rawResponse;
        const traceId = traceIdOf(rawResponse);
        if (traceId !== undefined) {
            this.traceId = traceId;
        }
    }
}

// A response is untrusted text. Only a short plain token is a code or a trace id;
// anything else counts as not sent.
const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;
const TRACE_ID = /^[!-~]{1,128}$/;
// Spaces and tabs around a header value are not part of it (RFC 9110, 5.5); Node's fetch keeps them.
// Matching the one word between them, not the spaces, keeps a long header linear.
const HEADER_WORD = /^[ \t]*([^ \t]+)[ \t]*$/;

function plainToken(value: unknown, pattern: RegExp): string | undefined {
    return typeof value === "string" && pattern.test(value) ? value : undefined;
}

function headerToken(value: string | null | undefined, pattern: RegExp): string | undefined {
    // `get` joins a header sent twice with ", "; checked before the trim, which could hide an empty second one.
    if (typeof value !== "string" || value.includes(", ")) {
        return undefined;
    }
    return plainToken(HEADER_WORD.exec(value)?.[1], pattern);
}

/** `value` when it can be an error code, else `undefined`. */
export function codeToken(value: unknown): string | undefined {
    return plainToken(value, CODE);
}

/** The trace id in the response's headers. Never throws in place of the error. */
export function traceIdOf(rawResponse: Pick<core.RawResponse, "headers"> | undefined): string | undefined {
    try {
        return headerToken(rawResponse?.headers?.get("x-fish-trace-id"), TRACE_ID);
    } catch {
        return undefined;
    }
}

/** The error code in the headers. Never throws: the other fields of the error do not depend on it. */
export function errorCodeHeader(headers: Pick<Headers, "get"> | undefined): string | undefined {
    try {
        return headerToken(headers?.get("x-fish-error-code"), CODE);
    } catch {
        return undefined;
    }
}

function buildMessage({
    message,
    statusCode,
    body,
}: {
    message: string | undefined;
    statusCode: number | undefined;
    body: unknown | undefined;
}): string {
    let lines: string[] = [];
    if (message != null) {
        lines.push(message);
    }

    if (statusCode != null) {
        lines.push(`Status code: ${statusCode.toString()}`);
    }

    if (body != null) {
        try {
            lines.push(`Body: ${toJson(body, undefined, 2)}`);
        } catch {
            // A body that cannot be shown never costs the caller the error.
        }
    }

    return lines.join("\n");
}

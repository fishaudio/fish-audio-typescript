import * as core from "../core/index.js";
import { toJson } from "../core/json.js";
import type { FieldError } from "../api/errors/UnprocessableEntityError.js";
import { echoesCredential } from "./sentCredentials.js";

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
    /** The `x-fish-trace-id` of the response the error belongs to, when it has one. Include it when you contact support. */
    declare public readonly traceId?: string | undefined;
    /**
     * The API's machine-readable code for an error response, such as `invalid_api_key` or
     * `invalid_audio`: the `x-fish-error-code` header, else the body's `reason`, else its `code`.
     * Only a short plain token (at most 64 letters, digits and `_.:-`) without the API key counts.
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
        message?: string;
        statusCode?: number;
        body?: unknown;
        rawResponse?: core.RawResponse;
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

// A response is untrusted text. Only a short plain token that does not hold a
// credential of the request is a code or a trace id, so both are safe to log as
// they are; anything else counts as not sent.
const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;
const TRACE_ID = /^[!-~]{1,128}$/;

function plainToken(value: unknown, pattern: RegExp, headers: object | undefined): string | undefined {
    return typeof value === "string" && pattern.test(value) && !echoesCredential(value, headers) ? value : undefined;
}

/** `value` when it can be the error code of the response with these `headers`, else `undefined`. */
export function codeToken(value: unknown, headers: object | undefined): string | undefined {
    return plainToken(value, CODE, headers);
}

/** The trace id in the response's headers. Never throws in place of the error. */
export function traceIdOf(rawResponse: Pick<core.RawResponse, "headers"> | undefined): string | undefined {
    try {
        const headers = rawResponse?.headers;
        return plainToken(headers?.get("x-fish-trace-id"), TRACE_ID, headers);
    } catch {
        return undefined;
    }
}

/** The error code in the headers. Never throws: the other fields of the error do not depend on it. */
export function errorCodeHeader(headers: Pick<Headers, "get"> | undefined): string | undefined {
    try {
        return codeToken(headers?.get("x-fish-error-code"), headers);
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

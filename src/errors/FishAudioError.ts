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
        lines.push(`Body: ${toJson(body, undefined, 2)}`);
    }

    return lines.join("\n");
}

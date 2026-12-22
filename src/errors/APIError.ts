import type * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";
import { readError, withRawResponse } from "./httpErrorMessage.js";

/**
 * The API answered with an HTTP status the call cannot use: an error status,
 * or a status with a body that is not what the call returns. The class of each
 * status (`BadRequestError`, `UnauthorizedError`, ...) extends this one; a
 * status without a class of its own is an `APIError` itself. A connection that
 * failed, a timeout, and an error on an open realtime connection are not
 * `APIError`s.
 */
export class APIError extends FishAudioError {
    /** The HTTP status the API answered with. */
    declare public readonly statusCode: number;

    /** @param message - Replaces the message made from the status and the body. */
    constructor(statusCode: number, body?: unknown, rawResponse?: core.RawResponse, message?: string) {
        const read = readError(statusCode, body, body, rawResponse, message);
        super({ message: read.message });
        this.name = "APIError";
        Object.assign(withRawResponse(this, rawResponse), { statusCode, body }, read.fields);
    }
}

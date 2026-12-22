import type * as core from "../../core/index.js";
import { APIError } from "../../errors/APIError.js";

/** HTTP 401: the API key is missing or invalid. */
export class UnauthorizedError extends APIError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super(401, body, rawResponse);
        this.name = "UnauthorizedError";
    }
}

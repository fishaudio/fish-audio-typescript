import type * as core from "../../core/index.js";
import { APIError } from "../../errors/APIError.js";

/** HTTP 404: the voice or other resource does not exist. */
export class NotFoundError extends APIError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super(404, body, rawResponse);
        this.name = "NotFoundError";
    }
}

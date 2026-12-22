import type * as core from "../../core/index.js";
import { APIError } from "../../errors/APIError.js";

/** HTTP 403: the API key may not do this. */
export class ForbiddenError extends APIError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super(403, body, rawResponse);
        this.name = "ForbiddenError";
    }
}

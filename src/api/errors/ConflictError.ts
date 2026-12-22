import type * as core from "../../core/index.js";
import { APIError } from "../../errors/APIError.js";

/** HTTP 409: the request conflicts with the current state. `reason` says how, when the API names it. */
export class ConflictError extends APIError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super(409, body, rawResponse);
        this.name = "ConflictError";
    }
}

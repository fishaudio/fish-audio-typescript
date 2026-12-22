import type * as core from "../../core/index.js";
import { APIError } from "../../errors/APIError.js";

/** HTTP 425. */
export class TooEarlyError extends APIError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super(425, body, rawResponse);
        this.name = "TooEarlyError";
    }
}

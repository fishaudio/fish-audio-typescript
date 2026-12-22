import type * as core from "../../core/index.js";
import { APIError } from "../../errors/APIError.js";

/** HTTP 402: the account has not enough API credit for the request. */
export class PaymentRequiredError extends APIError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super(402, body, rawResponse);
        this.name = "PaymentRequiredError";
    }
}

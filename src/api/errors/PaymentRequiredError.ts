import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyJson } from "../../core/fetcher/readErrorBody.js";

/** HTTP 402: the account has not enough API credit for the request. */
export class PaymentRequiredError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, json?: ErrorBodyJson) {
        super({ message: httpErrorMessage(402, body, rawResponse, json) });
        this.name = "PaymentRequiredError";
        withResponse(this, 402, body, rawResponse);
    }
}

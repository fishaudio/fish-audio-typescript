import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/** HTTP 402: the account has not enough API credit for the request. */
export class PaymentRequiredError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(402, body, rawResponse?.statusText) });
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = "PaymentRequiredError";
        withResponse(this, 402, body, rawResponse);
    }
}

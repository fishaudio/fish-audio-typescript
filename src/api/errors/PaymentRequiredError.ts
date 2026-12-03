import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

/** HTTP 402: the account has not enough API credit for the request. */
export class PaymentRequiredError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({
            statusCode: 402,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, PaymentRequiredError.prototype);
        this.name = "PaymentRequiredError";
        this.message = httpErrorMessage(402, body, rawResponse?.statusText);
    }
}

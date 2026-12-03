import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/** HTTP 429: rate limited. The SDK has already retried the request (`maxRetries`, 2 by default). */
export class TooManyRequestsError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(429, body, rawResponse?.statusText) });
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = "TooManyRequestsError";
        withResponse(this, 429, body, rawResponse);
    }
}

import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

/** HTTP 429: rate limited. The SDK has already retried the request (`maxRetries`, 2 by default). */
export class TooManyRequestsError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({
            statusCode: 429,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, TooManyRequestsError.prototype);
        this.name = "TooManyRequestsError";
        this.message = httpErrorMessage(429, body, rawResponse?.statusText);
    }
}

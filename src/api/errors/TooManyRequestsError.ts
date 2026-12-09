import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/**
 * HTTP 429: rate limited. The SDK has already retried an HTTP request
 * (`maxRetries`, 2 by default); it does not retry a refused realtime connection
 * or a write under `client.agents` other than `calls.create()`.
 */
export class TooManyRequestsError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(429, body, rawResponse?.statusText) });
        this.name = "TooManyRequestsError";
        withResponse(this, 429, body, rawResponse);
    }
}

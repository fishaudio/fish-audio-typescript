import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyRead } from "../../core/fetcher/readErrorBody.js";

/** HTTP 429: rate limited. The SDK has already retried the request (`maxRetries`, 2 by default). */
export class TooManyRequestsError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, read?: ErrorBodyRead) {
        super({ message: httpErrorMessage(429, body, rawResponse, read) });
        this.name = "TooManyRequestsError";
        withResponse(this, 429, body, rawResponse);
    }
}

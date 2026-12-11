import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/**
 * HTTP 429: rate limited. The SDK may have sent the request again before it
 * throws this (`maxRetries`, 2 by default). In `client.agents` and
 * `client.request()` it does so only for reads and `calls.create()`. No call
 * but `textToSpeech.convert()` sends it again when the API asks for a wait of
 * more than 60 s. A refused realtime connection is never retried.
 */
export class TooManyRequestsError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(429, body, rawResponse?.statusText) });
        this.name = "TooManyRequestsError";
        withResponse(this, 429, body, rawResponse);
    }
}

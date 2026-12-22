import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/**
 * HTTP 5xx: the server failed. `statusCode` says which status. The SDK may
 * have sent the request again before it throws this (`maxRetries`, 2 by
 * default). In `client.agents` and `client.request()` it does so only for
 * reads and `calls.create()`. A read and `calls.create()` wait as the
 * `Retry-After` header, else `retry_after` in the body, says, and are not sent
 * again when that is more than 60 s. `textToSpeech.convert()`,
 * `textToSpeech.streamWithTimestamps()`, `textToSpeech.convertWithTimestamps()`,
 * `speechToText.convert()` and the voice writes wait only as the `Retry-After` or
 * `X-RateLimit-Reset` header says, and are not sent again when that is more than
 * 60 s; a `retry_after` in the body does not change their wait and does not stop
 * them sending again (it is still in `retryAfter`). A refused realtime connection
 * is never retried.
 */
export class ServerError extends errors.FishAudioError {
    constructor(statusCode: number, body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(statusCode, body, rawResponse?.statusText) });
        this.name = "ServerError";
        withResponse(this, statusCode, body, rawResponse);
    }
}

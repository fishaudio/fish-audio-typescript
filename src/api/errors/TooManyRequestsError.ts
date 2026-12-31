import type * as core from "../../core/index.js";
import { APIError } from "../../errors/APIError.js";

/**
 * HTTP 429: rate limited. Also exported as `RateLimitError`, the same class. The SDK may have sent the request again before it
 * throws this (`maxRetries`, 2 by default). In `client.agents` and
 * `client.request()` it does so only for reads, `calls.create()` and
 * `campaigns.create()`. These wait as the `Retry-After` header, else `retry_after`
 * in the body, else the `X-RateLimit-Reset` header says, and are not sent again
 * when that is more than 60 s.
 * `textToSpeech.convert()`, `textToSpeech.streamWithTimestamps()`,
 * `textToSpeech.convertWithTimestamps()`, `speechToText.convert()` and the voice writes wait
 * only as the `Retry-After` or `X-RateLimit-Reset` header says, and are not sent
 * again when that is more than 60 s; a `retry_after` in the body does not change
 * their wait and does not stop them sending again (it is still in `retryAfter`).
 * A refused realtime connection is never retried.
 */
export class TooManyRequestsError extends APIError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super(429, body, rawResponse);
        this.name = "TooManyRequestsError";
    }
}

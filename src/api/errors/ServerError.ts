import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

/**
 * HTTP 5xx: the server failed. `statusCode` says which status. The SDK has
 * already retried the request (`maxRetries`, 2 by default).
 */
export class ServerError extends errors.FishAudioError {
    constructor(statusCode: number, body?: unknown, rawResponse?: core.RawResponse) {
        super({
            statusCode,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, ServerError.prototype);
        this.name = "ServerError";
        this.message = httpErrorMessage(statusCode, body, rawResponse?.statusText);
    }
}

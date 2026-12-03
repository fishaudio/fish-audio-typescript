import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/**
 * HTTP 5xx: the server failed. `statusCode` says which status. The SDK has
 * already retried the request (`maxRetries`, 2 by default).
 */
export class ServerError extends errors.FishAudioError {
    constructor(statusCode: number, body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(statusCode, body, rawResponse?.statusText) });
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = "ServerError";
        withResponse(this, statusCode, body, rawResponse);
    }
}

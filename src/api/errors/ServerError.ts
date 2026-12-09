import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/**
 * HTTP 5xx: the server failed. `statusCode` says which status. The SDK has
 * already retried an HTTP request (`maxRetries`, 2 by default); it does not
 * retry a refused realtime connection or a write under `client.agents` other
 * than `calls.create()`.
 */
export class ServerError extends errors.FishAudioError {
    constructor(statusCode: number, body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(statusCode, body, rawResponse?.statusText) });
        this.name = "ServerError";
        withResponse(this, statusCode, body, rawResponse);
    }
}

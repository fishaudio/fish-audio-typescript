import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyJson } from "../../core/fetcher/readErrorBody.js";

/**
 * HTTP 5xx: the server failed. `statusCode` says which status. The SDK has
 * already retried the request (`maxRetries`, 2 by default).
 */
export class ServerError extends errors.FishAudioError {
    constructor(statusCode: number, body?: unknown, rawResponse?: core.RawResponse, json?: ErrorBodyJson) {
        super({ message: httpErrorMessage(statusCode, body, rawResponse, json) });
        this.name = "ServerError";
        withResponse(this, statusCode, body, rawResponse);
    }
}

import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyJson } from "../../core/fetcher/readErrorBody.js";

/** HTTP 401: the API key is missing or invalid. */
export class UnauthorizedError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, json?: ErrorBodyJson) {
        super({ message: httpErrorMessage(401, body, rawResponse, json) });
        this.name = "UnauthorizedError";
        withResponse(this, 401, body, rawResponse);
    }
}

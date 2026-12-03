import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyJson } from "../../core/fetcher/readErrorBody.js";

/** HTTP 404: the voice or other resource does not exist. */
export class NotFoundError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, json?: ErrorBodyJson) {
        super({ message: httpErrorMessage(404, body, rawResponse, json) });
        this.name = "NotFoundError";
        withResponse(this, 404, body, rawResponse);
    }
}

import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyJson } from "../../core/fetcher/readErrorBody.js";

/** HTTP 403: the API key may not do this. */
export class ForbiddenError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, json?: ErrorBodyJson) {
        super({ message: httpErrorMessage(403, body, rawResponse, json) });
        this.name = "ForbiddenError";
        withResponse(this, 403, body, rawResponse);
    }
}

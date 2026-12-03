import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyRead } from "../../core/fetcher/readErrorBody.js";

/** HTTP 403: the API key may not do this. */
export class ForbiddenError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, read?: ErrorBodyRead) {
        super({ message: httpErrorMessage(403, body, rawResponse, read) });
        this.name = "ForbiddenError";
        withResponse(this, 403, body, rawResponse);
    }
}

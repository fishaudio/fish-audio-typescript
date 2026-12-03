import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyRead } from "../../core/fetcher/readErrorBody.js";

/** HTTP 425. */
export class TooEarlyError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, read?: ErrorBodyRead) {
        super({ message: httpErrorMessage(425, body, rawResponse, read) });
        this.name = "TooEarlyError";
        withResponse(this, 425, body, rawResponse);
    }
}

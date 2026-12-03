import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyJson } from "../../core/fetcher/readErrorBody.js";

/** HTTP 425. */
export class TooEarlyError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse, json?: ErrorBodyJson) {
        super({ message: httpErrorMessage(425, body, rawResponse, json) });
        this.name = "TooEarlyError";
        withResponse(this, 425, body, rawResponse);
    }
}

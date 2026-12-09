import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/** HTTP 409: the request conflicts with the current state. `reason` says how, when the API names it. */
export class ConflictError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(409, body, rawResponse?.statusText) });
        this.name = "ConflictError";
        withResponse(this, 409, body, rawResponse);
    }
}

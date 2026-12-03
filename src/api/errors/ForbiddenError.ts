import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/** HTTP 403: the API key may not do this. */
export class ForbiddenError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(403, body, rawResponse?.statusText) });
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = "ForbiddenError";
        withResponse(this, 403, body, rawResponse);
    }
}

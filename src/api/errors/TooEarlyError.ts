import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/** HTTP 425. */
export class TooEarlyError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(425, body, rawResponse?.statusText) });
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = "TooEarlyError";
        withResponse(this, 425, body, rawResponse);
    }
}

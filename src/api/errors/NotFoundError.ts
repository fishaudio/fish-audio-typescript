import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";

/** HTTP 404: the voice or other resource does not exist. */
export class NotFoundError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({ message: httpErrorMessage(404, body, rawResponse?.statusText) });
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = "NotFoundError";
        withResponse(this, 404, body, rawResponse);
    }
}

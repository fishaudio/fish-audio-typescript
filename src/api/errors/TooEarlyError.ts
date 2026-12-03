import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

/** HTTP 425. */
export class TooEarlyError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({
            statusCode: 425,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, TooEarlyError.prototype);
        this.name = "TooEarlyError";
        this.message = httpErrorMessage(425, body, rawResponse?.statusText);
    }
}

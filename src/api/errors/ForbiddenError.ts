import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

/** HTTP 403: the API key may not do this. */
export class ForbiddenError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({
            statusCode: 403,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, ForbiddenError.prototype);
        this.name = "ForbiddenError";
        this.message = httpErrorMessage(403, body, rawResponse?.statusText);
    }
}

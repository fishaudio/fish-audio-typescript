import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

/** HTTP 401: the API key is missing or invalid. */
export class UnauthorizedError extends errors.FishAudioError {
    constructor(body?: unknown, rawResponse?: core.RawResponse) {
        super({
            statusCode: 401,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, UnauthorizedError.prototype);
        this.name = "UnauthorizedError";
        this.message = httpErrorMessage(401, body, rawResponse?.statusText);
    }
}

import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

/** The body of a 400 response. */
export interface BadRequestErrorBody {
    status?: number;
    message?: string;
    /** Sent by some endpoints, such as `invalid_audio` from speech to text. */
    code?: string;
    /** Sent by some endpoints. Include it when you contact support. */
    request_id?: string;
    error?: string;
}

/** HTTP 400: the request was refused, such as an invalid parameter or an unknown `reference_id`. */
export class BadRequestError extends errors.FishAudioError {
    constructor(body: BadRequestErrorBody, rawResponse?: core.RawResponse) {
        super({
            statusCode: 400,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, BadRequestError.prototype);
        this.name = "BadRequestError";
        this.message = httpErrorMessage(400, body, rawResponse?.statusText);
    }
}

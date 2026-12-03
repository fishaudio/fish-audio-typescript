import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage } from "../../errors/httpErrorMessage.js";

export type ValidationErrorLocItem = string | number;

export interface ValidationError {
    loc: ValidationErrorLocItem[];
    msg: string;
    type: string;
}

/** One field that failed validation, in the API's 422 body. */
export interface FieldError {
    field?: string;
    /** Where the field was sent, such as `query` or `body`. */
    in?: string;
    code?: string;
    message?: string;
}

/** The body of a 422 response. The API sends `status`, `message` and `errors`. */
export interface HttpValidationError {
    status?: number;
    message?: string;
    errors?: FieldError[];
    detail?: ValidationError[];
}

/** HTTP 422: a parameter or form field failed validation. */
export class UnprocessableEntityError extends errors.FishAudioError {
    constructor(body: HttpValidationError, rawResponse?: core.RawResponse) {
        super({
            statusCode: 422,
            body: body,
            ...(rawResponse != null ? { rawResponse } : {}),
        });
        Object.setPrototypeOf(this, UnprocessableEntityError.prototype);
        this.name = "UnprocessableEntityError";
        this.message = httpErrorMessage(422, body, rawResponse?.statusText);
    }
}

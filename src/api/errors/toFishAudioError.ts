import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import type { ErrorBodyRead } from "../../core/fetcher/readErrorBody.js";
import { BadRequestError, type BadRequestErrorBody } from "./BadRequestError.js";
import { UnauthorizedError } from "./UnauthorizedError.js";
import { PaymentRequiredError } from "./PaymentRequiredError.js";
import { ForbiddenError } from "./ForbiddenError.js";
import { NotFoundError } from "./NotFoundError.js";
import { UnprocessableEntityError, type HttpValidationError } from "./UnprocessableEntityError.js";
import { TooEarlyError } from "./TooEarlyError.js";
import { TooManyRequestsError } from "./TooManyRequestsError.js";
import { ServerError } from "./ServerError.js";

/**
 * The error for an HTTP status the API answered with: a subclass of
 * `FishAudioError` per status, `FishAudioError` itself for any other.
 */
export function statusError(
    statusCode: number,
    body: unknown,
    rawResponse?: core.RawResponse,
    cause?: unknown,
    read?: ErrorBodyRead,
): errors.FishAudioError {
    const error = classFor(statusCode, body, rawResponse, read);
    if (cause !== undefined) {
        // The body could not be read; the status and headers are still known.
        error.cause = cause;
    }
    return error;
}

function classFor(
    statusCode: number,
    body: unknown,
    rawResponse: core.RawResponse | undefined,
    read: ErrorBodyRead | undefined,
): errors.FishAudioError {
    switch (statusCode) {
        case 400:
            return new BadRequestError(body as BadRequestErrorBody, rawResponse, read);
        case 401:
            return new UnauthorizedError(body, rawResponse, read);
        case 402:
            return new PaymentRequiredError(body, rawResponse, read);
        case 403:
            return new ForbiddenError(body, rawResponse, read);
        case 404:
            return new NotFoundError(body, rawResponse, read);
        case 422:
            return new UnprocessableEntityError(body as HttpValidationError, rawResponse, read);
        case 425:
            return new TooEarlyError(body, rawResponse, read);
        case 429:
            return new TooManyRequestsError(body, rawResponse, read);
    }
    if (statusCode >= 500 && statusCode <= 599) {
        return new ServerError(statusCode, body, rawResponse, read);
    }
    const error = new errors.FishAudioError({ message: httpErrorMessage(statusCode, body, rawResponse, read) });
    return withResponse(error, statusCode, body, rawResponse);
}

/**
 * The error every HTTP method throws for a failed request, so they all map
 * statuses and timeouts the same way.
 *
 * @param endpoint - Method and path for the timeout message, such as `GET /model`.
 */
export function toFishAudioError(
    error: core.Fetcher.Error,
    rawResponse: core.RawResponse,
    endpoint: string,
): errors.FishAudioError {
    switch (error.reason) {
        case "status-code":
            return statusError(error.statusCode, error.body, rawResponse, error.cause, error.read);
        case "non-json":
            return statusError(error.statusCode, error.rawBody, rawResponse);
        case "timeout":
            return new errors.FishAudioTimeoutError(`Timeout exceeded when calling ${endpoint}.`, rawResponse);
        case "unknown":
            return new errors.FishAudioError({ message: error.errorMessage, rawResponse });
    }
}

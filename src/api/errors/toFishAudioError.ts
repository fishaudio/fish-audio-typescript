import * as errors from "../../errors/index.js";
import * as core from "../../core/index.js";
import { httpErrorMessage, withResponse } from "../../errors/httpErrorMessage.js";
import { BadRequestError, type BadRequestErrorBody } from "./BadRequestError.js";
import { UnauthorizedError } from "./UnauthorizedError.js";
import { PaymentRequiredError } from "./PaymentRequiredError.js";
import { ForbiddenError } from "./ForbiddenError.js";
import { ConflictError } from "./ConflictError.js";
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
): errors.FishAudioError {
    const error = classFor(statusCode, body, rawResponse);
    if (cause !== undefined) {
        // The body could not be read; the status and headers are still known.
        error.cause = cause;
    }
    return error;
}

function classFor(statusCode: number, body: unknown, rawResponse?: core.RawResponse): errors.FishAudioError {
    switch (statusCode) {
        case 400:
            return new BadRequestError(body as BadRequestErrorBody, rawResponse);
        case 401:
            return new UnauthorizedError(body, rawResponse);
        case 402:
            return new PaymentRequiredError(body, rawResponse);
        case 403:
            return new ForbiddenError(body, rawResponse);
        case 404:
            return new NotFoundError(body, rawResponse);
        case 409:
            return new ConflictError(body, rawResponse);
        case 422:
            return new UnprocessableEntityError(body as HttpValidationError, rawResponse);
        case 425:
            return new TooEarlyError(body, rawResponse);
        case 429:
            return new TooManyRequestsError(body, rawResponse);
    }
    if (statusCode >= 500 && statusCode <= 599) {
        return new ServerError(statusCode, body, rawResponse);
    }
    const error = new errors.FishAudioError({ message: httpErrorMessage(statusCode, body, rawResponse?.statusText) });
    return withResponse(error, statusCode, body, rawResponse);
}

/**
 * The error every HTTP method throws for a failed request, so they all map
 * statuses and timeouts the same way.
 *
 * @param endpoint - Method and path for the message, such as `GET /model`.
 * @param returns - What the call returns: a JSON object, or nothing (it takes an empty or any JSON body).
 */
export function toFishAudioError(
    error: core.Fetcher.Error,
    rawResponse: core.RawResponse,
    endpoint: string,
    returns: "object" | "nothing" = "object",
): errors.FishAudioError {
    switch (error.reason) {
        case "status-code":
            return statusError(error.statusCode, error.body, rawResponse, error.cause);
        case "non-json":
            return notJsonObject(endpoint, error.statusCode, error.rawBody, rawResponse, returns === "object" ? "a JSON object" : "JSON");
        case "timeout":
            return new errors.FishAudioTimeoutError(`Timeout exceeded when calling ${endpoint}.`, rawResponse);
        case "unknown":
            return new errors.FishAudioError({ message: error.errorMessage, rawResponse });
    }
}

/**
 * The data of a call that returns a JSON object. Any other 2xx body (an empty
 * one, a list, a string) is an error, as in the new core. A 3xx, such as a 304
 * without a body, is passed on as it is.
 */
export function jsonObject<T>(body: unknown, rawResponse: core.RawResponse, endpoint: string): T {
    const success = rawResponse.status >= 200 && rawResponse.status < 300;
    if (success && (typeof body !== "object" || body === null || Array.isArray(body))) {
        throw notJsonObject(endpoint, rawResponse.status, body === undefined ? "" : body, rawResponse);
    }
    return body as T;
}

function notJsonObject(
    endpoint: string,
    statusCode: number,
    body: unknown,
    rawResponse: core.RawResponse,
    expected = "a JSON object",
): errors.FishAudioError {
    const message = `${endpoint} answered ${statusCode} with a body that is not ${expected}.`;
    return withResponse(new errors.FishAudioError({ message }), statusCode, body, rawResponse);
}

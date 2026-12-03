import * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * A request was stopped by the caller's `abortSignal`. `name` is `"AbortError"`,
 * as for an aborted `fetch`, so `error.name === "AbortError"` recognises it;
 * `cause` is the signal's `reason`.
 */
export class FishAudioAbortError extends FishAudioError {
    constructor(cause?: unknown, rawResponse?: core.RawResponse) {
        super({ message: "The user aborted a request", ...(rawResponse != null ? { rawResponse } : {}) });
        Object.setPrototypeOf(this, FishAudioAbortError.prototype);
        this.name = "AbortError";
        if (cause !== undefined) {
            this.cause = cause;
        }
    }
}

import * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * A request took longer than its timeout (`timeoutInSeconds`, 240 s by default)
 * to return its response headers. `name` is `"TimeoutError"`, as for a signal
 * from `AbortSignal.timeout()`.
 */
export class FishAudioTimeoutError extends FishAudioError {
    constructor(message: string, rawResponse?: core.RawResponse) {
        super({ message, ...(rawResponse != null ? { rawResponse } : {}) });
        Object.setPrototypeOf(this, FishAudioTimeoutError.prototype);
        this.name = "TimeoutError";
    }
}

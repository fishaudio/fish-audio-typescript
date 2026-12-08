import * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * A request took longer than its timeout (`timeoutInSeconds`, 240 s by default)
 * to return its response headers, or in `client.agents` its whole response. `name` is `"TimeoutError"`, as for a signal
 * from `AbortSignal.timeout()`.
 */
export class FishAudioTimeoutError extends FishAudioError {
    constructor(message: string, rawResponse?: core.RawResponse) {
        super({ message, ...(rawResponse != null ? { rawResponse } : {}) });
        this.name = "TimeoutError";
    }
}

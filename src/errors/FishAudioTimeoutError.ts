import * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * A request did not complete within its timeout (`timeoutInSeconds`, 240 s by
 * default): its response, body included; for the audio stream of
 * `textToSpeech.convert()`, `streamWithTimestamps()` and `convertWithTimestamps()`,
 * its response headers. `name` is `"TimeoutError"`,
 * as for a signal from `AbortSignal.timeout()`.
 */
export class FishAudioTimeoutError extends FishAudioError {
    constructor(message: string, rawResponse?: core.RawResponse) {
        super({ message, ...(rawResponse != null ? { rawResponse } : {}) });
        this.name = "TimeoutError";
    }
}

import { FishAudioError } from "./FishAudioError.js";

/**
 * A request took longer than its timeout (`timeoutInSeconds`, 240 s by default)
 * to return its response headers. `name` is `"TimeoutError"`, as for a signal
 * from `AbortSignal.timeout()`.
 */
export class FishAudioTimeoutError extends FishAudioError {
    constructor(message: string) {
        super({ message });
        Object.setPrototypeOf(this, FishAudioTimeoutError.prototype);
        this.name = "TimeoutError";
    }
}

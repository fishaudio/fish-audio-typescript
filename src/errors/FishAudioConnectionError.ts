import { FishAudioError } from "./FishAudioError.js";

/**
 * A request of `client.agents`, `client.user`, `voices.get()`, `voices.search()` or `client.request()` got no complete response:
 * the connection could not be made or was lost. `cause` has the runtime's error.
 * A write may still have reached the API.
 */
export class FishAudioConnectionError extends FishAudioError {
    constructor(message: string, cause?: unknown) {
        super({ message });
        this.name = "FishAudioConnectionError";
        this.cause = cause;
    }
}

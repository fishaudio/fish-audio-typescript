import { FishAudioError } from "./FishAudioError.js";

/**
 * An HTTP request got no complete response: the connection could not be made or was lost, also while the
 * audio stream of `textToSpeech.convert()` is read. `cause` has the runtime's error.
 * A write may still have reached the API; its message then says so.
 */
export class FishAudioConnectionError extends FishAudioError {
    constructor(message: string, cause?: unknown) {
        super({ message });
        this.name = "FishAudioConnectionError";
        this.cause = cause;
    }
}

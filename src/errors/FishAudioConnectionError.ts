import { FishAudioError } from "./FishAudioError.js";

/**
 * An HTTP request got no complete response: the connection could not be made or was lost. Every HTTP call
 * throws it but `textToSpeech.convert()`, which throws a plain `FishAudioError`. `cause` has the runtime's error.
 * A write may still have reached the API; its message then says so.
 */
export class FishAudioConnectionError extends FishAudioError {
    constructor(message: string, cause?: unknown) {
        super({ message });
        this.name = "FishAudioConnectionError";
        this.cause = cause;
    }
}

import { FishAudioError } from "./FishAudioError.js";

/**
 * An HTTP request got no complete response: the connection could not be made or was lost before the
 * response was complete. (Once `textToSpeech.convert()` has returned its audio stream, a lost connection is the
 * runtime's own error while the stream is read. A `TTSTimestampStream` throws this class instead, with
 * `rawResponse`.) `cause` has the runtime's error.
 * A write may still have reached the API; its message then says so.
 */
export class FishAudioConnectionError extends FishAudioError {
    constructor(message: string, cause?: unknown) {
        super({ message });
        this.name = "FishAudioConnectionError";
        this.cause = cause;
    }
}

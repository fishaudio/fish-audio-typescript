import { FishAudioError } from "./FishAudioError.js";

/**
 * An HTTP request got no complete response: the connection could not be made or was lost before the
 * response was complete. (Once `textToSpeech.convert()` has returned its audio stream, a lost connection is the
 * runtime's own error while the stream is read. A `TTSTimestampStream` throws this class instead, with
 * `rawResponse`.) `cause` has the runtime's error.
 * A write may still have reached the API; its message then says so.
 * Also exported as `APIConnectionError`, the same class. The SDK's own request timeout
 * (`timeoutInSeconds`) throws `FishAudioTimeoutError`, which is not an `APIConnectionError`, unlike in the
 * Python and Go SDKs: catch it too. A connect timeout of the runtime, such as Node.js giving up on opening
 * the connection, is this class.
 */
export class FishAudioConnectionError extends FishAudioError {
    constructor(message: string, cause?: unknown) {
        super({ message });
        this.name = "FishAudioConnectionError";
        this.cause = cause;
    }
}

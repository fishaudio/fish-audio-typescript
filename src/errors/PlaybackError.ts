import { FishAudioError } from "./FishAudioError.js";

/** `ffplay` failed or stopped before the end of the audio that `play()` gave it. */
export class PlaybackError extends FishAudioError {
    /** The complete audio, also what `ffplay` did not play. Not enumerable, so loggers leave it out. */
    declare public readonly audio: Uint8Array;

    constructor({ message, audio }: { message: string; audio: Uint8Array }) {
        super({ message });
        this.name = "PlaybackError";
        Object.defineProperty(this, "audio", { value: audio });
    }
}

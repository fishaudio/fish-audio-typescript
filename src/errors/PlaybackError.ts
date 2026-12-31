import { FishAudioError } from "./FishAudioError.js";

/** `ffplay` failed or stopped before the end of the audio that `play()` gave it. */
export class PlaybackError extends FishAudioError {
    /**
     * The complete audio, also what `ffplay` did not play. Backed by an `ArrayBuffer`, so
     * `new Blob([audio])` compiles. Not enumerable, so loggers leave it out.
     */
    declare public readonly audio: Uint8Array & { readonly buffer: ArrayBuffer };

    constructor({ message, audio }: { message: string; audio: Uint8Array & { readonly buffer: ArrayBuffer } }) {
        super({ message });
        this.name = "PlaybackError";
        Object.defineProperty(this, "audio", { value: audio });
    }
}

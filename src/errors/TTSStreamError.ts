import type * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * Why a text-to-speech stream with timestamps failed after its response headers arrived:
 *
 * - `server_error`: the API reported an error inside the stream (an `error` event).
 * - `malformed_event`: the API sent an event the SDK cannot read.
 * - `incomplete`: the stream stopped in the middle of an event, so the audio is incomplete.
 * - `closed`: `collect()` could not return the whole result, because the stream was closed before its end.
 */
export type TTSStreamErrorKind = "server_error" | "malformed_event" | "incomplete" | "closed";

/**
 * A text-to-speech stream with timestamps (`textToSpeech.streamWithTimestamps()`,
 * `convertWithTimestamps()`) failed after its response headers arrived. Check `kind`, not the
 * message. `rawResponse` holds the response headers, such as `x-fish-trace-id`, for support.
 */
export class TTSStreamError extends FishAudioError {
    /** The response headers and status; always present here. */
    declare public readonly rawResponse: core.RawResponse;
    /** Why the stream failed; stable, unlike the message. */
    public readonly kind: TTSStreamErrorKind;

    constructor({
        message,
        kind,
        rawResponse,
        cause,
    }: {
        message: string;
        kind: TTSStreamErrorKind;
        rawResponse: core.RawResponse;
        cause?: unknown;
    }) {
        super({ message, rawResponse });
        this.name = "TTSStreamError";
        this.kind = kind;
        if (cause !== undefined) {
            this.cause = cause;
        }
    }
}

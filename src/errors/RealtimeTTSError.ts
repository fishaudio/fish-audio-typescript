import type * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * A realtime text-to-speech stream failed after its connection was made: the
 * server sent an error, the connection closed before the stream finished, the
 * connection itself failed, or a message could not be decoded. A refused
 * connection is reported with the class for its HTTP status instead, such as
 * `UnauthorizedError`.
 */
export class RealtimeTTSError extends FishAudioError {
    /** WebSocket close code, when the connection closed before the stream finished. */
    public readonly closeCode?: number | undefined;

    constructor({
        message,
        closeCode,
        rawResponse,
        cause,
    }: {
        message: string;
        closeCode?: number | undefined;
        /** The handshake response, when the connection was made. Its headers carry the trace id. */
        rawResponse?: core.RawResponse | undefined;
        cause?: unknown;
    }) {
        super({ message, ...(rawResponse != null ? { rawResponse } : {}) });
        this.name = "RealtimeTTSError";
        this.closeCode = closeCode;
        if (cause !== undefined) {
            this.cause = cause;
        }
    }
}

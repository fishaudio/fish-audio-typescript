import type * as core from "../core/index.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * A realtime text-to-speech stream failed: the connection did not open in time
 * (`timeoutInSeconds`, 30 s by default), the server sent an error (an `error`
 * message, or `finish` with reason `error`), or the connection closed before
 * the stream finished (`closeCode`; 1006 means the connection was lost, by
 * whichever side). A refused connection is reported with the class for its
 * HTTP status instead, such as `UnauthorizedError`. Errors that are not the
 * server's, such as a connection that cannot be made, a message that cannot be
 * decoded or your text source's own error, are passed on as they are.
 */
export class RealtimeTTSError extends FishAudioError {
    /** WebSocket close code, when the connection closed before the stream finished. */
    public readonly closeCode?: number | undefined;

    constructor({
        message,
        closeCode,
        rawResponse,
    }: {
        message: string;
        closeCode?: number | undefined;
        /** The response the server sent to the WebSocket handshake. Its headers carry the trace id. */
        rawResponse?: core.RawResponse | undefined;
    }) {
        super({ message, ...(rawResponse != null ? { rawResponse } : {}) });
        this.name = "RealtimeTTSError";
        this.closeCode = closeCode;
    }
}

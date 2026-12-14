import type { RawResponse } from "../core/fetcher/RawResponse.js";
import { FishAudioError } from "./FishAudioError.js";

/**
 * A Duplex session failed: the server sent an error that ends it, the
 * connection closed with a code other than 1000 or was lost, the SDK refused
 * something locally, or a sender was called while the session was not open.
 */
export class DuplexError extends FishAudioError {
    /** `code` of the server's `error` event, such as `invalid_session_start`. Match on this field. */
    public readonly code?: string | undefined;
    /** `recoverable` of the server's `error` event. */
    public readonly recoverable?: boolean | undefined;
    /** WebSocket close code, when the connection was closed with one; 1006 when it was lost. */
    public readonly closeCode?: number | undefined;
    /** `session_id` of `session.started`, once it has arrived. */
    public readonly sessionId?: string | undefined;

    constructor({
        message,
        code,
        recoverable,
        closeCode,
        sessionId,
        rawResponse,
        cause,
    }: {
        message: string;
        code?: string | undefined;
        recoverable?: boolean | undefined;
        closeCode?: number | undefined;
        sessionId?: string | undefined;
        rawResponse?: RawResponse | undefined;
        cause?: unknown;
    }) {
        super({ message, ...(rawResponse !== undefined ? { rawResponse } : {}) });
        this.name = "DuplexError";
        this.code = code;
        this.recoverable = recoverable;
        this.closeCode = closeCode;
        this.sessionId = sessionId;
        if (cause !== undefined) {
            this.cause = cause;
        }
    }
}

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
    /**
     * The fields of `cause` that a Node.js system error has, copied when `cause`
     * has them, so that a check such as `error.code === "ECONNREFUSED"` works as
     * it did when the socket's error was emitted itself. Absent otherwise.
     */
    declare public readonly code?: string;
    declare public readonly errno?: number;
    declare public readonly syscall?: string;
    declare public readonly address?: string;
    declare public readonly port?: number;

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
            copySocketFields(this, cause);
        }
    }
}

const SOCKET_FIELDS = ["code", "errno", "syscall", "address", "port"] as const;

/** Copies the fields a Node.js socket error has, and only those it has. */
function copySocketFields(error: RealtimeTTSError, cause: unknown): void {
    if (typeof cause !== "object" || cause === null) return;
    for (const name of SOCKET_FIELDS) {
        const value: unknown = (cause as Record<string, unknown>)[name];
        if (typeof value === "string" || typeof value === "number") {
            Object.defineProperty(error, name, { value, enumerable: true, configurable: true, writable: false });
        }
    }
}

/** The most bytes of an error body that are parsed as JSON for the error's message. */
export const ERROR_MESSAGE_JSON_LIMIT = 64 * 1024;

/**
 * The facts about an error response's body that its message is built from,
 * read once by the HTTP client and by the realtime refusal reader alike.
 */
export interface ErrorBodyRead {
    /** The length of the whole body in bytes, also when only its start was kept. */
    byteLength: number;
    /** Whether the bytes (after an optional UTF-8 byte order mark) are valid UTF-8. */
    validUtf8: boolean;
    /** The bytes decoded as UTF-8, invalid sequences replaced, without a byte order mark. */
    text: string;
    /** Whether `json` holds the parsed body: valid UTF-8, at most 64 KiB, and `JSON.parse` succeeded. */
    parsed: boolean;
    /** The parsed JSON when `parsed` is true. */
    json?: unknown;
}

/**
 * Reads the facts of an error body from its bytes.
 *
 * @param byteLength - The length of the whole body, when `bytes` is only its start.
 */
export function readErrorBody(bytes: Uint8Array, byteLength: number = bytes.byteLength): ErrorBodyRead {
    let text: string;
    let validUtf8: boolean;
    try {
        // Strips one UTF-8 byte order mark, as Response.text() does.
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        validUtf8 = true;
    } catch {
        text = new TextDecoder("utf-8").decode(bytes);
        validUtf8 = false;
    }
    if (validUtf8 && byteLength <= ERROR_MESSAGE_JSON_LIMIT && text.length > 0) {
        try {
            return { byteLength, validUtf8, text, parsed: true, json: JSON.parse(text) };
        } catch {
            // Not JSON.
        }
    }
    return { byteLength, validUtf8, text, parsed: false };
}

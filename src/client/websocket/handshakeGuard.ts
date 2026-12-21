import { FishAudioError } from "../../errors/FishAudioError.js";

/** A header name as RFC 9110 allows it: one or more token characters. */
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** Headers `ws` sets itself under these exact names, replacing the caller's. */
const SET_BY_WS = new Set(["Connection", "Upgrade", "Sec-WebSocket-Key", "Sec-WebSocket-Version", "Sec-WebSocket-Extensions"]);

/**
 * The handshake headers as they are sent, checked first. Node's own error for a
 * header it cannot send quotes the header name, which may be an API key put
 * there by mistake; this error repeats neither the name nor the value.
 *
 * Checks every name and every string value. A string value is sent without the
 * spaces, tabs and line breaks at either end, as `fetch` sends it on HTTP
 * calls, so that a key read from a file with its line break works here too;
 * `model` and a value of whitespace only are sent as given. Any other value (an array or number from
 * JavaScript) is neither read nor changed: `ws` gets it as before. Uses no
 * `Headers` or `fetch`, which Node can run without.
 */
export function checkedHandshakeHeaders(headers: Record<string, string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [name, value] of Object.entries(headers) as [string, unknown][]) {
        if (SET_BY_WS.has(name)) {
            result[name] = value as string;
            continue;
        }
        if (!TOKEN.test(name)) {
            throw new FishAudioError({ message: "A header name is not allowed by HTTP." });
        }
        if (typeof value !== "string") {
            result[name] = value as string;
            continue;
        }
        const trimmed = trimHttpWhitespace(value);
        // A value of whitespace only is sent as given: an empty one would let
        // Node fill in its own, such as `Host` or `Authorization` from the URL.
        const sent = name.toLowerCase() === "model" || trimmed === "" ? value : trimmed;
        if (!validFieldValue(sent)) {
            throw new FishAudioError({ message: "A header value is not allowed by HTTP." });
        }
        result[name] = sent;
    }
    return result;
}

function isHttpWhitespace(code: number): boolean {
    return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function trimHttpWhitespace(value: string): string {
    let start = 0;
    let end = value.length;
    while (start < end && isHttpWhitespace(value.charCodeAt(start))) start++;
    while (end > start && isHttpWhitespace(value.charCodeAt(end - 1))) end--;
    return value.slice(start, end);
}

/** As Node checks a header value: tab, visible ASCII, space and Latin-1 only. */
function validFieldValue(value: string): boolean {
    for (let i = 0; i < value.length; i++) {
        const code = value.charCodeAt(i);
        if (!(code === 0x09 || (code >= 0x20 && code <= 0x7e) || (code >= 0x80 && code <= 0xff))) {
            return false;
        }
    }
    return true;
}

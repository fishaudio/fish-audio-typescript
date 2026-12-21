import { FishAudioError } from "../../errors/FishAudioError.js";
import { badHeaderValueMessage } from "../../http/guards.js";

/** A header name as RFC 9110 allows it: one or more token characters. */
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/**
 * The handshake headers as they are sent, checked first. Node's own error for a
 * header it cannot send quotes the header name, which may be an API key put
 * there by mistake; the SDK's error names neither the header nor its value.
 *
 * A string value is sent without the spaces, tabs and line breaks at either
 * end, as `fetch` sends it on HTTP requests, so that a key read from a file
 * with its line break works here too. `model` is sent as given. Any other
 * value (such as an array from JavaScript) is passed to `ws` unchanged.
 * Uses no `Headers` or `fetch`: Node can run without them.
 */
export function checkedHandshakeHeaders(headers: Record<string, string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [name, value] of Object.entries(headers) as [string, unknown][]) {
        if (!TOKEN.test(name)) {
            throw new FishAudioError({ message: "A header name is not allowed by HTTP." });
        }
        let sent = value;
        if (typeof value === "string" && name.toLowerCase() !== "model") {
            sent = trimHttpWhitespace(value);
        }
        const parts = Array.isArray(sent) ? sent : sent == null ? [] : [sent];
        if (!parts.every((part) => validFieldValue(String(part)))) {
            throw new FishAudioError({ message: badHeaderValueMessage(name) });
        }
        result[name] = sent as string;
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

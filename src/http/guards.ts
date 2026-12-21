import { FishAudioError } from "../errors/FishAudioError.js";
import type { Operation } from "./types.js";

/** Characters forbidden in HTTP header field values (RFC 9110 §5.5 / `node:http`). */
const INVALID_HEADER_VALUE = /[^\t\x20-\x7e\x80-\xff]/;

/** Spaces, tabs and line breaks at either end, which `fetch` drops from a header value. */
const EDGE_WHITESPACE = /^[\t\n\r ]+|[\t\n\r ]+$/g;

/**
 * The value as it is sent: without the whitespace `fetch` drops at either end,
 * so that a key read from a file with its line break works on WebSocket
 * connections as it does on HTTP requests.
 *
 * Checked here because the errors of `fetch` and `ws` (`node:http`) quote the
 * header, which may hold the API key, and `Headers` alone allows control
 * characters such as `0x7f`. A bad name is not named either: it may be a key
 * put in its place.
 */
export function checkedHeader(name: string, value: string): string {
    if (!allowed(name, "")) {
        throw new FishAudioError({ message: "A header name is not allowed by HTTP." });
    }
    value = String(value).replace(EDGE_WHITESPACE, "");
    if (!allowed(name, value) || INVALID_HEADER_VALUE.test(value)) {
        const shown = name
            .toLowerCase()
            .replace(/(^|-)([a-z])/g, (_, dash: string, letter: string) => dash + letter.toUpperCase());
        throw new FishAudioError({ message: `The ${shown} header has a value that HTTP does not allow.` });
    }
    return value;
}

function allowed(name: string, value: string): boolean {
    try {
        new Headers([[name, value]]);
        return true;
    } catch {
        return false;
    }
}

/** The path with its ids filled in, each encoded. Refuses an id that would address another resource. */
export function fillPath({ path, pathParams = {} }: Pick<Operation, "path" | "pathParams">): string {
    if (!path.startsWith("/") || path.startsWith("//")) {
        const message = `The path must start with one "/", such as "/v1/agent/agents": ${path}. Set another host as baseUrl of the client.`;
        throw new FishAudioError({ message });
    }
    if (path.includes("?")) {
        throw new FishAudioError({ message: `Pass the query of the path as { query: { name: value } }: ${path}` });
    }
    return path.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
        if (!(name in pathParams)) {
            return placeholder;
        }
        const value = String(pathParams[name] ?? "");
        // These would address another resource, such as the whole collection.
        if (["", ".", ".."].includes(value.trim())) {
            throw new FishAudioError({ message: `${name} is ${JSON.stringify(value)}, which is not an id (${path}).` });
        }
        return encodeURIComponent(value);
    });
}

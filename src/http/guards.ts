import { FishAudioError } from "../errors/FishAudioError.js";
import type { Operation } from "./types.js";

/**
 * Checked here because the error of `fetch` quotes the header, which may hold
 * the API key. A bad name is not named either: it may be a key put in its place.
 */
export function checkedHeader(name: string, value: string): string {
    if (!allowed(name, "")) {
        throw new FishAudioError({ message: "A header name is not allowed by HTTP." });
    }
    if (!allowed(name, value)) {
        // Names reach here in lower case; the message spells them as HTTP documents them.
        const shown = name.replace(/(^|-)([a-z])/g, (_, dash: string, letter: string) => dash + letter.toUpperCase());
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

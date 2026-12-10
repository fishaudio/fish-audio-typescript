import { FishAudioError } from "../errors/FishAudioError.js";
import type { Operation } from "./types.js";

/** Checked here because the error of `fetch` quotes the value, which may be the API key. */
export function checkedHeader(name: string, value: string): string {
    try {
        new Headers([[name, value]]);
        return value;
    } catch {
        throw new FishAudioError({ message: `The ${name} header has a name or value that HTTP does not allow.` });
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

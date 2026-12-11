import type { UploadPart } from "../../../http/types.js";

/**
 * A list as one form part per item, which the API reads as a list. A single
 * string, which the API takes as a one-item list, is one part, as before.
 * Anything else is refused: the message names the field, never the value.
 */
export function listParts(name: string, values: readonly string[] | string): UploadPart[] {
    if (typeof values === "string") {
        return [{ name, text: values }];
    }
    if (!Array.isArray(values)) {
        throw new TypeError(`${name} must be an array of strings, such as ["a", "b"].`);
    }
    const parts: UploadPart[] = [];
    // A loop, as before: a hole in the list is sent as "undefined", and a long list needs no spread.
    for (const value of values) {
        parts.push({ name, text: value });
    }
    return parts;
}

/** Adds parts one by one: spreading a long list into `push` exceeds the argument limit. */
export function pushParts(upload: UploadPart[], parts: readonly UploadPart[]): void {
    for (const part of parts) {
        upload.push(part);
    }
}

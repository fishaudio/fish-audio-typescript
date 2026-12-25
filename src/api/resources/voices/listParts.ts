import type { UploadPart } from "../../../http/types.js";

/**
 * A list as one form part per item, which the API reads as a list. A single
 * string, which the API takes as a one-item list, is one part, as before.
 * A form has no null, so a `null` or `undefined` item is not sent.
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
    for (const value of values as readonly (string | null | undefined)[]) {
        if (value != null) {
            parts.push({ name, text: value });
        } else if (name === "texts") {
            // The API pairs the texts with the voices by position: a blank keeps the others in their places.
            parts.push({ name, text: "" });
        }
    }
    return parts;
}

/** Adds parts one by one: spreading a long list into `push` exceeds the argument limit. */
export function pushParts(upload: UploadPart[], parts: readonly UploadPart[]): void {
    for (const part of parts) {
        upload.push(part);
    }
}

import type * as core from "../../../core/index.js";

type FormData = Awaited<ReturnType<typeof core.newFormData>>;

/**
 * Appends a list as one form field per item, which the API reads as a list.
 * A single string, which the API takes as a one-item list, is appended once,
 * as before. Anything else is refused: the message names the field, never
 * the value.
 */
export function appendList(form: FormData, name: string, values: readonly string[] | string): void {
    if (typeof values === "string") {
        form.append(name, values);
        return;
    }
    if (!Array.isArray(values)) {
        throw new TypeError(`${name} must be an array of strings, such as ["a", "b"].`);
    }
    for (const value of values) {
        form.append(name, value);
    }
}

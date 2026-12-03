import type * as core from "../../../core/index.js";

type FormData = Awaited<ReturnType<typeof core.newFormData>>;

/**
 * Appends a list as one form field per item, which the API reads as a list.
 * `append` alone would send `String(list)`, a single comma-joined value. A
 * string from untyped code would be split into characters, so it is refused.
 */
export function appendList(form: FormData, name: string, values: readonly string[]): void {
    if (!Array.isArray(values)) {
        throw new TypeError(`${name} must be an array of strings, such as ["a", "b"].`);
    }
    for (const value of values) {
        form.append(name, value);
    }
}

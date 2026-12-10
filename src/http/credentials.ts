const INSPECT = Symbol.for("nodejs.util.inspect.custom");

/** How a hidden credential is shown. */
export const HIDDEN = "**********";

const hiddenKeys = new WeakMap<object, Set<string>>();

/**
 * Hides the credentials of a response (signed URLs, tokens, secrets) when it is printed
 * with Node's `util.inspect`, which `console.log` uses. Each path is a list of field
 * names, `"*"` for every item of a list or value of a map, as the contract marks them.
 *
 * The data does not change: reading the field, `JSON.stringify`, spreading and
 * `structuredClone` give the value. A browser's console shows it too.
 */
export function hideCredentials(data: unknown, paths: readonly (readonly string[])[] | undefined): void {
    for (const path of paths ?? []) {
        mark(data, path);
    }
}

function mark(node: unknown, [key, ...rest]: readonly string[]): void {
    if (typeof node !== "object" || node === null || key === undefined) {
        return;
    }
    if (key === "*") {
        for (const value of Object.values(node)) {
            mark(value, rest);
        }
        return;
    }
    if (rest.length > 0) {
        mark((node as Record<string, unknown>)[key], rest);
        return;
    }
    if (Array.isArray(node)) {
        return;
    }
    let keys = hiddenKeys.get(node);
    if (!keys) {
        keys = new Set();
        hiddenKeys.set(node, keys);
        // Not enumerable: JSON, spreading and comparisons do not see it.
        Object.defineProperty(node, INSPECT, { value: inspectHidden, configurable: true, writable: true });
    }
    keys.add(key);
}

function inspectHidden(this: Record<string, unknown>): Record<string, unknown> {
    const shown = { ...this };
    for (const key of hiddenKeys.get(this) ?? []) {
        if (shown[key] !== undefined && shown[key] !== null) {
            shown[key] = HIDDEN;
        }
    }
    return shown;
}

const INSPECT = Symbol.for("nodejs.util.inspect.custom");

/** How a hidden credential is shown. */
export const HIDDEN = "**********";

const hiddenKeys = new WeakMap<object, Set<string>>();

/**
 * Hides the credentials of a response (signed URLs, tokens, secrets, header values) when it is printed
 * with Node's `util.inspect`, which `console.log` and `console.error` use. Each path is a list of field
 * names, `"*"` for every item of a list or value of a map, as the contract marks them. A
 * marked map of headers shows each value hidden and keeps the names.
 *
 * The data does not change: reading the field, `JSON.stringify`, spreading and
 * `structuredClone` give the value. A browser's console, `console.dir`, `console.table`
 * and loggers that read the fields themselves (pino) show it too.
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
        if (rest.length === 0) {
            // The path ends at a map of header values: each value is hidden.
            if (!Array.isArray(node)) {
                for (const name of Object.keys(node)) {
                    hide(node, name);
                }
            }
            return;
        }
        for (const value of Object.values(node)) {
            mark(value, rest);
        }
        return;
    }
    if (rest.length > 0) {
        mark((node as Record<string, unknown>)[key], rest);
        return;
    }
    if (!Array.isArray(node)) {
        hide(node, key);
    }
}

function hide(node: object, key: string): void {
    let keys = hiddenKeys.get(node);
    if (!keys) {
        const own = new Set<string>();
        keys = own;
        hiddenKeys.set(node, own);
        // Not enumerable: JSON, spreading and comparisons do not see it. The keys are
        // its own, so a Proxy around the object is shown masked too.
        Object.defineProperty(node, INSPECT, {
            value(this: Record<string, unknown>): Record<string, unknown> {
                const shown = { ...this };
                for (const key of own) {
                    if (shown[key] !== undefined && shown[key] !== null) {
                        shown[key] = HIDDEN;
                    }
                }
                return shown;
            },
            configurable: true,
            writable: true,
        });
    }
    keys.add(key);
}

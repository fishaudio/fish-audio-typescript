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

/**
 * `value` kept in a function's closure, for an object the SDK owns that a developer may print or
 * wrap in a `Proxy` (the client, its resources, a realtime connection): `console.log`,
 * `util.inspect` with any options, `JSON.stringify` and `String()` of that object do not show
 * `value` (`util.inspect` shows `**********`), and reading it needs no `this`.
 */
export function hidden<T>(value: T): () => T {
    const read = () => value;
    Object.defineProperty(read, INSPECT, { value: () => HIDDEN });
    return read;
}

/**
 * The options with the API key and an `Authorization` header behind {@link hidden}, as
 * suppliers that give the same values. The same object when there is nothing to hide (a key
 * given as a function is already one); otherwise a copy, so the caller's object is left as it is.
 */
export function withHiddenKey<T extends { apiKey?: unknown; headers?: Record<string, unknown> | null | undefined }>(
    options: T,
): T {
    const shown = (value: unknown) => value != null && typeof value !== "function";
    const headers = options.headers ?? {};
    const names = Object.keys(headers).filter(
        // Only a plain value: a getter is left to be read where the request is built.
        (name) => name.toLowerCase() === "authorization" && shown(Object.getOwnPropertyDescriptor(headers, name)?.value),
    );
    if (!shown(options.apiKey) && names.length === 0) {
        return options;
    }
    const copy = { ...options };
    if (shown(options.apiKey)) {
        copy.apiKey = hidden(options.apiKey);
    }
    if (names.length > 0) {
        const kept = Object.defineProperties({}, Object.getOwnPropertyDescriptors(headers)) as Record<string, unknown>;
        for (const name of names) {
            Object.defineProperty(kept, name, { value: hidden(headers[name]), enumerable: true, writable: true, configurable: true });
        }
        copy.headers = kept;
    }
    return copy;
}

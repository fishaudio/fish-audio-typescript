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
    const read = (): T => value;
    Object.defineProperty(read, INSPECT, { value: () => HIDDEN });
    return read;
}

const HELD = Symbol("fish-audio.held");

/**
 * Keeps `value` (the options the SDK was given, or an HTTP client made from them) on `owner`
 * behind {@link hidden}, under a symbol no subclass can collide with. The SDK reads the options
 * themselves, as given, when it builds a request, so getters, suppliers and later changes behave
 * as before; only printing is affected. A `Proxy` around `owner` reaches it like any property.
 */
export function hold(owner: object, value: unknown): void {
    Object.defineProperty(owner, HELD, { value: hidden(value), configurable: true, writable: true });
}

/** What {@link hold} kept on `owner`. */
export function held<T>(owner: object): T {
    return (owner as { [HELD]: () => T })[HELD]();
}

const SETTINGS = ["environment", "baseUrl", "timeoutInSeconds", "maxRetries"] as const;

/**
 * What a subclass sees as `_options`: the client's settings read from `options` when it reads
 * them, without `apiKey`, and `headers` without `Authorization`. No getter of `options` is read
 * when it is made.
 */
export function shownOptions<T extends object>(options: T): T {
    const shown: Record<string, unknown> = {};
    const source = options as Record<string, unknown>;
    for (const name of SETTINGS) {
        if (name in options) {
            Object.defineProperty(shown, name, { get: () => source[name], enumerable: true, configurable: true });
        }
    }
    if ("headers" in options) {
        Object.defineProperty(shown, "headers", {
            get: () => {
                const headers = source.headers;
                if (headers == null || typeof headers !== "object") {
                    return headers;
                }
                const kept = Object.getOwnPropertyDescriptors(headers) as PropertyDescriptorMap;
                for (const name of Reflect.ownKeys(kept)) {
                    if (typeof name === "string" && name.toLowerCase() === "authorization") {
                        delete kept[name];
                    }
                }
                return Object.defineProperties({}, kept);
            },
            enumerable: true,
            configurable: true,
        });
    }
    return shown as T;
}

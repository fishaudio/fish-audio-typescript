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

const hiddenReaders = new WeakSet<object>();

/**
 * `value` kept in a function's closure, for an object the SDK owns that a developer may print or
 * wrap in a `Proxy` (the client, its resources, a realtime connection): `console.log`,
 * `util.inspect` with any options, `JSON.stringify` and `String()` of that object do not show
 * `value` (`util.inspect` shows `**********`), and reading it needs no `this`.
 */
export function hidden<T>(value: T): () => T {
    return reader(() => value);
}

function reader<T>(read: () => T): () => T {
    Object.defineProperty(read, INSPECT, { value: () => HIDDEN });
    hiddenReaders.add(read);
    return read;
}

/**
 * A supplier that reads `holder[name]` when it is called and gives what that gives as a supplier
 * would (calling a function), behind {@link hidden}: the key or header is read when a request
 * is built, as before, and neither it nor the holder can be printed.
 */
function hiddenSupplier(holder: object, name: string | symbol): () => unknown {
    return reader(() => {
        const value = (holder as Record<string | symbol, unknown>)[name];
        return typeof value === "function" ? (value as () => unknown)() : value;
    });
}

function needsHiding(holder: object, name: string): boolean {
    if (!(name in holder)) {
        return false;
    }
    const own = Object.getOwnPropertyDescriptor(holder, name);
    // A getter or an inherited value is not read here: it is read where the request is built.
    return own === undefined || own.get !== undefined || (own.value != null && !hiddenReaders.has(own.value));
}

/**
 * The options with the API key and an `Authorization` header (a string, promise or function, given
 * directly or by a getter) behind {@link hidden}, as suppliers read when a request is built. The
 * same object when there is nothing to hide; otherwise a copy, so the caller's object is left as it is.
 */
export function withHiddenKey<T extends { apiKey?: unknown; headers?: Record<string, unknown> | null | undefined }>(
    options: T,
): T {
    const headers = options.headers ?? {};
    const names = Object.keys(headers).filter((name) => name.toLowerCase() === "authorization" && needsHiding(headers, name));
    const key = needsHiding(options, "apiKey");
    if (!key && names.length === 0) {
        return options;
    }
    const field = (value: unknown): PropertyDescriptor => ({ value, enumerable: true, writable: true, configurable: true });
    // Copied by descriptor, with the same prototype: no getter is read here, and an option that
    // is a getter or inherited is read when it is used, as before.
    const copied = Object.getOwnPropertyDescriptors(options) as PropertyDescriptorMap;
    if (key) {
        const own = Object.getOwnPropertyDescriptor(options, "apiKey");
        copied.apiKey =
            own !== undefined && own.get === undefined
                ? field(hiddenSupplier(options, "apiKey"))
                : {
                      // A getter or an inherited key is read where it was read before; one that gives
                      // nothing leaves the key unset, so an Authorization header is sent instead, as before.
                      get: () => (options.apiKey == null ? options.apiKey : hiddenSupplier(options, "apiKey")),
                      enumerable: true,
                      configurable: true,
                  };
    }
    if (names.length > 0) {
        const kept = Object.getOwnPropertyDescriptors(headers) as PropertyDescriptorMap;
        for (const name of names) {
            kept[name] = field(hiddenSupplier(headers, name));
        }
        copied.headers = field(Object.create(Object.getPrototypeOf(headers), kept));
    }
    return Object.create(Object.getPrototypeOf(options), copied) as T;
}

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
    return masked(() => value);
}

function masked<T>(read: () => T): () => T {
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

const OPTIONS = ["environment", "baseUrl", "timeoutInSeconds", "maxRetries", "apiKey", "headers"];

/**
 * What a subclass sees as `_options`: a view of the options the SDK holds. Setting, defining or
 * deleting an option through it does that to the held options, as before; it lists the options
 * the held object has. `apiKey` reads as a function that gives the key (a valid `Supplier`, shown
 * as `**********`); `headers` reads as a view of the held headers without `Authorization`, through
 * which a header is set, defined or deleted in the held headers (`Authorization` too). No getter of
 * the options is read when the view is made.
 */
export function shownOptions<T extends object>(options: T): T {
    const source = options as Record<string, unknown>;
    return forwarding(
        source,
        OPTIONS.filter((name) => name in source),
        (name) => OPTIONS.includes(name),
        (name) => OPTIONS.includes(name),
        (name) => {
            const value = source[name];
            if (name === "apiKey") {
                return value == null ? value : masked(typeof value === "function" ? () => (value as () => unknown)() : () => value);
            }
            if (name === "headers" && value != null && typeof value === "object") {
                const headers = value as Record<string, unknown>;
                const isAuthorization = (header: string): boolean => header.toLowerCase() === "authorization";
                return forwarding(
                    headers,
                    Object.keys(headers).filter((header) => !isAuthorization(header)),
                    () => true,
                    (header) => !isAuthorization(header),
                    (header) => headers[header],
                );
            }
            return value;
        },
    ) as T;
}

/**
 * An object that shows `names` of `source`, each read with `read` when read, and passes setting,
 * defining and deleting the properties `passes` names to `source`; `shown` says which it then shows.
 */
function forwarding(
    source: Record<string, unknown>,
    names: string[],
    passes: (name: string) => boolean,
    shown: (name: string) => boolean,
    read: (name: string) => unknown,
): object {
    const view: Record<string, unknown> = {};
    const show = (name: string): void => {
        if (shown(name)) {
            Object.defineProperty(view, name, { get: () => read(name), enumerable: true, configurable: true });
        }
    };
    names.forEach(show);
    const passed = (name: string | symbol): name is string => typeof name === "string" && passes(name);
    return new Proxy(view, {
        set: (target, name, value) => {
            if (!passed(name)) {
                return Reflect.set(target, name, value);
            }
            source[name] = value;
            Reflect.deleteProperty(target, name);
            show(name);
            return true;
        },
        defineProperty: (target, name, descriptor) => {
            if (!passed(name) || descriptor.configurable === false) {
                return Reflect.defineProperty(target, name, descriptor);
            }
            Object.defineProperty(source, name, descriptor);
            Reflect.deleteProperty(target, name);
            show(name);
            return true;
        },
        deleteProperty: (target, name) => {
            if (passed(name)) {
                delete source[name];
            }
            return Reflect.deleteProperty(target, name);
        },
    });
}

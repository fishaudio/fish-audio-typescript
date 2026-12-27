/** What a client or a realtime call without an API key says. */
export const MISSING_API_KEY = "Please pass in your FishAudio API Key or export FISH_API_KEY in your environment.";

export const INSPECT: unique symbol = Symbol.for("nodejs.util.inspect.custom") as never;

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
 * Keeps the named fields of an SDK object (those that hold the API key, an `Authorization`
 * header or a socket that sent one) out of what loggers print. Each keeps its value and stays
 * writable and configurable; only `enumerable` becomes false, so `console.log`, `util.inspect`
 * with default options, `JSON.stringify`, spreading and `Object.keys` / `Object.entries` skip it.
 * `util.inspect` with `showHidden`, a debugger and reading the field still show it.
 */
export function unlisted(owner: object, ...names: string[]): void {
    for (const name of names) {
        const own = Object.getOwnPropertyDescriptor(owner, name) ?? { value: undefined, writable: true, configurable: true };
        Object.defineProperty(owner, name, { ...own, enumerable: false });
    }
}

/**
 * What a client, a resource or the HTTP core shows when printed: where it sends (the origin and
 * path of `baseUrl` or `environment` when given as a string URL), never the key, headers or a
 * URL's query. No getter is read.
 */
export function printable(options: unknown): Record<string, string> {
    const shown: Record<string, string> = {};
    if (typeof options === "object" && options !== null) {
        for (const name of ["baseUrl", "environment"]) {
            const value = Object.getOwnPropertyDescriptor(options, name)?.value;
            const url = typeof value === "string" && URL.canParse(value) ? new URL(value) : undefined;
            if (url !== undefined) {
                // Origin and path only: a query or user info could carry a key.
                shown[name] = `${url.origin}${url.pathname === "/" && !value.endsWith("/") ? "" : url.pathname}`;
            }
        }
    }
    return shown;
}

/** {@link printable}, for `util.inspect`: `Voices { baseUrl: '…' }`. */
export function inspected(owner: object, options: unknown, inspect: (value: unknown) => string): string {
    return `${owner.constructor.name} ${inspect(printable(options))}`;
}

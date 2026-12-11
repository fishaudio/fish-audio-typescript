/**
 * Node.js built-in modules, loaded only when the code runs on Node.js.
 *
 * No file of the SDK imports a built-in (`node:events`, `stream`, ...) by
 * name: a bundler for the browser would have to resolve it, and Vite,
 * esbuild and webpack 5 fail or warn on one. The few parts that need Node.js
 * (`play()`, Node.js streams as uploads, the realtime clients) take the
 * module from here at the time they run.
 */

type Process = { getBuiltinModule?: (id: string) => unknown; versions?: { node?: string } };

const processOf = () => (globalThis as { process?: Process }).process;

/** Modules `preloadNodeBuiltin` loaded, for a Node.js without `process.getBuiltinModule`. */
const preloaded = new Map<string, unknown>();

/**
 * The built-in module `id`, such as `"node:util"`, through
 * `process.getBuiltinModule` (Node.js 20.16 and 22.3 on), else as
 * `preloadNodeBuiltin` loaded it; `undefined` in a browser and in another runtime.
 */
export function nodeBuiltin<T>(id: string): T | undefined {
    return (processOf()?.getBuiltinModule?.(id) ?? preloaded.get(id)) as T | undefined;
}

/**
 * Starts loading `id` when the code runs on a Node.js without
 * `process.getBuiltinModule` (20.0 to 20.15, 22.0 to 22.2), so that
 * `nodeBuiltin` has it by the time a call needs it. A module calls this when
 * it is loaded. Elsewhere it does nothing.
 */
export function preloadNodeBuiltin(id: string): void {
    const process = processOf();
    if (process?.versions?.node === undefined || process.getBuiltinModule !== undefined || preloading.has(id)) return;
    preloading.set(
        id,
        import(/* webpackIgnore: true */ /* @vite-ignore */ id).then(
            (module: unknown) => {
                preloaded.set(id, module);
                return module;
            },
            () => undefined,
        ),
    );
}

/** The load `preloadNodeBuiltin` started for `id` and that has not ended yet; else `undefined`. */
export function preloadingNodeBuiltin<T>(id: string): Promise<T | undefined> | undefined {
    return preloaded.has(id) ? undefined : (preloading.get(id) as Promise<T | undefined> | undefined);
}

const preloading = new Map<string, Promise<unknown>>();

/**
 * The built-in module `id` on any Node.js the SDK supports: as `nodeBuiltin`,
 * else imported. The specifier is a variable and marked to be ignored, so no
 * bundler follows it.
 */
export async function importNodeBuiltin<T>(id: string): Promise<T> {
    return nodeBuiltin<T>(id) ?? ((await import(/* webpackIgnore: true */ /* @vite-ignore */ id)) as T);
}

/**
 * Whether `value` is an Error, also one from another realm (`node:vm`, a
 * worker), where `instanceof` does not hold: `Error.isError` where the
 * runtime has it, else Node's `util.types.isNativeError`. Like `instanceof`,
 * it throws for a revoked Proxy.
 */
preloadNodeBuiltin("node:util");

export function isError(value: unknown): value is Error {
    if (value instanceof Error) return true;
    const native = (Error as { isError?: (value: unknown) => boolean }).isError;
    if (native) return native(value);
    const util = nodeBuiltin<{ types: { isNativeError(value: unknown): boolean } }>("node:util");
    return util?.types.isNativeError(value) ?? false;
}

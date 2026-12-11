/**
 * Node.js built-in modules, loaded only when the code runs on Node.js.
 *
 * No file of the SDK imports a built-in (`node:events`, `stream`, ...) by
 * name: a bundler for the browser would have to resolve it, and Vite,
 * esbuild and webpack 5 fail or warn on one. The few parts that need Node.js
 * (`play()`, Node.js streams as uploads, the realtime clients) take the
 * module from here at the time they run.
 */

type Process = { getBuiltinModule?: (id: string) => unknown };

/**
 * The built-in module `id`, such as `"node:util"`, through
 * `process.getBuiltinModule` (Node.js 20.16 and 22.3 on); `undefined` in a
 * browser, in another runtime, and in an older Node.js.
 */
export function nodeBuiltin<T>(id: string): T | undefined {
    const process = (globalThis as { process?: Process }).process;
    return process?.getBuiltinModule?.(id) as T | undefined;
}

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
export function isError(value: unknown): value is Error {
    if (value instanceof Error) return true;
    const native = (Error as { isError?: (value: unknown) => boolean }).isError;
    if (native) return native(value);
    const util = nodeBuiltin<{ types: { isNativeError(value: unknown): boolean } }>("node:util");
    return util?.types.isNativeError(value) ?? false;
}

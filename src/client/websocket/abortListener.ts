import { nodeBuiltin, preloadNodeBuiltin } from "../../core/node.js";

preloadNodeBuiltin("node:events");

type AddAbortListener = (signal: AbortSignal, listener: () => void) => { [Symbol.dispose](): void };

/**
 * Calls `listener` once when `signal` aborts, also when another listener of
 * the signal calls `stopImmediatePropagation()` first (Node's
 * `events.addAbortListener`; a plain listener where Node.js does not give it).
 * Returns a function that removes it.
 */
export function onAbort(signal: AbortSignal, listener: () => void): () => void {
    const add = nodeBuiltin<{ addAbortListener?: AddAbortListener }>("node:events")?.addAbortListener;
    if (add) {
        const disposable = add(signal, listener);
        return () => disposable[Symbol.dispose]();
    }
    signal.addEventListener("abort", listener, { once: true });
    return () => signal.removeEventListener("abort", listener);
}

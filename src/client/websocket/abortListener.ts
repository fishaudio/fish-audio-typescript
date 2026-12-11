import { nodeBuiltin, preloadNodeBuiltin, preloadingNodeBuiltin } from "../../core/node.js";

preloadNodeBuiltin("node:events");

type AddAbortListener = (signal: AbortSignal, listener: () => void) => { [Symbol.dispose](): void };
type Events = { addAbortListener?: AddAbortListener };

/**
 * Calls `listener` once when `signal` aborts, also when another listener of
 * the signal calls `stopImmediatePropagation()` first (Node's
 * `events.addAbortListener`; a plain listener where Node.js does not give it).
 * On a Node.js that is still loading `node:events` (one without
 * `process.getBuiltinModule`), a plain listener holds the place until it has
 * loaded. Returns a function that removes it.
 */
export function onAbort(signal: AbortSignal, listener: () => void): () => void {
    const add = nodeBuiltin<Events>("node:events")?.addAbortListener;
    if (add) {
        const disposable = add(signal, listener);
        return () => disposable[Symbol.dispose]();
    }
    let removed = false;
    let called = false;
    const once = () => {
        // Not after cleanup: Node runs the listener of an already aborted signal in a microtask.
        if (called || removed) return;
        called = true;
        listener();
    };
    let stop = () => signal.removeEventListener("abort", once);
    signal.addEventListener("abort", once, { once: true });
    void preloadingNodeBuiltin<Events>("node:events")?.then((events) => {
        if (removed || called || !events?.addAbortListener) return;
        signal.removeEventListener("abort", once);
        // An abort the plain listener missed meanwhile (another listener stopped it) is delivered now.
        const disposable = events.addAbortListener(signal, once);
        stop = () => disposable[Symbol.dispose]();
    });
    return () => {
        removed = true;
        stop();
    };
}

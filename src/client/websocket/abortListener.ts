import * as events from "events";

type AddAbortListener = (signal: AbortSignal, listener: () => void) => { [Symbol.dispose](): void };

/**
 * Calls `listener` once when `signal` aborts, also when another listener of
 * the signal calls `stopImmediatePropagation()` first (Node's
 * `events.addAbortListener`, from Node 20.5; a plain listener before that).
 * Returns a function that removes it.
 */
export function onAbort(signal: AbortSignal, listener: () => void): () => void {
    const add = (events as unknown as { addAbortListener?: AddAbortListener }).addAbortListener;
    if (add) {
        const disposable = add(signal, listener);
        return () => disposable[Symbol.dispose]();
    }
    signal.addEventListener("abort", listener, { once: true });
    return () => signal.removeEventListener("abort", listener);
}

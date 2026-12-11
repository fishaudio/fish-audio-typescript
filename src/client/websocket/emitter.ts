type Listener = (...args: any[]) => void;

/**
 * The part of Node's `EventEmitter` that the realtime connection uses, with
 * the same rules, so that the module imports no Node.js built-in:
 *
 * - Listeners run in the order they were added, synchronously; one added or
 *   removed during `emit` takes effect from the next `emit`.
 * - A listener that throws stops `emit`, and the exception goes to its caller.
 * - `off` removes the last added copy of a listener.
 * - `emit("error", error)` without an `"error"` listener throws `error`, or
 *   for a value that is not an `Error` of this realm, an `Error` with code
 *   `ERR_UNHANDLED_ERROR` and the value as `context`.
 */
export class Emitter {
    private readonly listeners = new Map<string, Listener[]>();

    on(event: string, listener: Listener): void {
        this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    }

    off(event: string, listener: Listener): void {
        const current = this.listeners.get(event) ?? [];
        const index = current.lastIndexOf(listener);
        if (index !== -1) {
            this.listeners.set(event, current.toSpliced(index, 1));
        }
    }

    emit(event: string, ...args: unknown[]): boolean {
        const current = this.listeners.get(event) ?? [];
        if (current.length === 0) {
            if (event === "error") {
                const [error] = args;
                if (error instanceof Error) throw error;
                // Node's ERR_UNHANDLED_ERROR, also for an Error from another realm.
                throw Object.assign(new Error(`Unhandled error. (${describe(error)})`), { code: "ERR_UNHANDLED_ERROR", context: error });
            }
            return false;
        }
        for (const listener of current) {
            listener.apply(this, args);
        }
        return true;
    }
}

/** Text for a value in a message; never throws. */
function describe(value: unknown): string {
    try {
        return typeof value === "string" ? `'${value}'` : String(value);
    } catch {
        return typeof value;
    }
}

/**
 * Lets the SDK's own code learn that a realtime TTS stream has ended without
 * using one of the caller's CLOSE listeners. Not exported from the package.
 */
const listeners = new WeakMap<object, Array<() => void>>();

/** Calls `listener` once, when the connection's current stream ends. */
export function onStreamEnd(connection: object, listener: () => void): void {
    const list = listeners.get(connection);
    if (list) {
        list.push(listener);
    } else {
        listeners.set(connection, [listener]);
    }
}

/** Runs and forgets the listeners registered for the connection's current stream. */
export function notifyStreamEnd(connection: object): void {
    for (const listener of listeners.get(connection)?.splice(0) ?? []) {
        listener();
    }
}

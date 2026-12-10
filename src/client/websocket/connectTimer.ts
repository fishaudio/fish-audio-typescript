/** How long a realtime connection may take to open when the caller does not say. */
const DEFAULT_CONNECT_TIMEOUT_MS = 30_000;
/** The longest delay Node's timers take (about 24.8 days). */
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * Starts the limit on opening a realtime connection, for both realtime
 * clients. Without it, a peer that accepts the connection and never answers
 * the WebSocket handshake would leave the stream waiting forever. Clear the
 * returned timer once the connection is open or has failed.
 *
 * @param onTimeout - Called at the limit, with the message for the stream's error.
 * @param startedAt - When the opening started (`performance.now()`, which a change
 * of the system clock does not move), for a limit that began before this timer: the
 * timer fires at the same moment as one started then.
 */
export function startConnectTimer(
    timeoutMs: number | undefined,
    onTimeout: (message: string) => void,
    startedAt: number = performance.now(),
): ReturnType<typeof setTimeout> {
    const limit = timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    // Rounded up: Node drops the fraction, and would fire before the limit.
    // At most what Node's timers can hold; a larger value would fire at once.
    const delay = Math.min(Math.max(0, Math.ceil(startedAt + limit - performance.now())), MAX_TIMER_MS);
    return setTimeout(() => onTimeout(timeoutMessage(limit)), delay);
}

/** The timeout message if the limit that began at `startedAt` has passed, else `undefined`. */
export function connectExpired(timeoutMs: number | undefined, startedAt: number): string | undefined {
    const limit = timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    return performance.now() - startedAt >= limit ? timeoutMessage(limit) : undefined;
}

function timeoutMessage(limit: number): string {
    return `The realtime connection timed out: it did not open within ${limit / 1000} s.`;
}

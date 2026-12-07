/** How long a realtime connection may take to open when the caller does not say. */
const DEFAULT_CONNECT_TIMEOUT_MS = 30_000;

/**
 * Starts the limit on opening a realtime connection, for both realtime
 * clients. Without it, a peer that accepts the connection and never answers
 * the WebSocket handshake would leave the stream waiting forever. Clear the
 * returned timer once the connection is open or has failed.
 *
 * @param onTimeout - Called at the limit, with the message for the stream's error.
 */
export function startConnectTimer(
    timeoutInSeconds: number | undefined,
    onTimeout: (message: string) => void,
): ReturnType<typeof setTimeout> {
    const timeoutMs = timeoutInSeconds != null ? timeoutInSeconds * 1000 : DEFAULT_CONNECT_TIMEOUT_MS;
    return setTimeout(
        () => onTimeout(`The realtime connection timed out: it did not open within ${timeoutMs / 1000} s.`),
        timeoutMs,
    );
}

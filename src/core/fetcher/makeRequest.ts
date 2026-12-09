import { linkedSignal, RequestTimedOut, RequestTimer } from "./signals.js";

/**
 * A response with the timer of its attempt. The timer is still running: the
 * caller stops it once the body is read, or uses it to limit each wait for a
 * streamed body.
 */
export interface RequestAttempt {
    response: Response;
    timer: RequestTimer | undefined;
}

export const makeRequest = async (
    fetchFn: (url: string, init: RequestInit) => Promise<Response>,
    url: string,
    method: string,
    /** Resolves the headers; called once the timeout and the caller's signal cover it. */
    getHeaders: () => Promise<Record<string, string>>,
    requestBody: BodyInit | undefined,
    timeoutMs?: number,
    abortSignal?: AbortSignal,
    withCredentials?: boolean,
    duplex?: "half",
): Promise<RequestAttempt> => {
    const signals: AbortSignal[] = [];

    // Add timeout signal
    const timer = timeoutMs != null ? new RequestTimer(timeoutMs) : undefined;
    if (timer != null) {
        timer.start();
        signals.push(timer.signal);
    }

    // Add arbitrary signal
    if (abortSignal != null) {
        signals.push(abortSignal);
    }
    const { signal: newSignals, unlink } = linkedSignal(signals);
    try {
        // A header function (an API key function included) that hangs is
        // stopped by the same abort or timeout as the request, within one budget.
        const headers = await untilAborted(getHeaders, newSignals);
        const response = await fetchFn(url, {
            method: method,
            headers,
            body: requestBody,
            signal: newSignals,
            credentials: withCredentials ? "include" : undefined,
            // @ts-ignore
            duplex,
        });
        return { response, timer };
    } catch (error) {
        // Also when fetch rejects (a refused connection, an invalid header):
        // a timer left running keeps the Node process alive until it fires.
        // After a response, the caller stops it.
        timer?.stop();
        // The request is over, so nothing is left to abort: stop listening to
        // the caller's signal, which may be reused for many requests. (After
        // a response the link stays, so the caller can still abort the body.)
        unlink();
        // A timeout is decided here, where the SDK owns the timer: the
        // rejection is the timer's reason, as `fetch` rejects with, or an
        // "AbortError" after the timer fired. A fired timer alone is not proof
        // (an invalid header rejects with a TypeError all the same).
        if (timer?.fired && (error === timer.signal.reason || isAbortError(error))) {
            throw new RequestTimedOut();
        }
        throw error;
    }
};

function isAbortError(error: unknown): boolean {
    return error != null && typeof error === "object" && (error as { name?: unknown }).name === "AbortError";
}

/**
 * Runs `start` unless `signal` has aborted, and rejects with the signal's reason
 * as soon as it aborts. A result that comes later is still handled, so it
 * leaves no unhandled rejection.
 */
function untilAborted<T>(start: () => Promise<T>, signal: AbortSignal): Promise<T> {
    if (signal.aborted) {
        return Promise.reject(signal.reason);
    }
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(signal.reason);
        signal.addEventListener("abort", onAbort, { once: true });
        start()
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", onAbort));
    });
}

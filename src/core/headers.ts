import { Supplier } from "./fetcher/Supplier.js";

/**
 * Single-value headers the SDK sets on HTTP requests itself, by lowercase name,
 * in the SDK's spelling. (The fetcher sets Content-Type from the body and
 * User-Agent through withUserAgent, which handles every spelling.)
 */
const SDK_HEADERS = new Map([
    ["authorization", "Authorization"],
    ["model", "model"],
]);

export function mergeHeaders<THeaderValue>(
    ...headersArray: (Record<string, THeaderValue> | null | undefined)[]
): Record<string, string | THeaderValue> {
    const result: Record<string, THeaderValue> = {};

    for (const [key, value] of headersArray
        .filter((headers) => headers != null)
        .flatMap((headers) => Object.entries(headers))) {
        // A header the SDK sets, named in another spelling, is that header: a
        // later source replaces it as one in the SDK's spelling does, instead
        // of both being sent and joined ("Bearer a, Bearer b"). For these names
        // an earlier value or supplier under another spelling is replaced and
        // not run, and null removes it, exactly as for the same spelling.
        const name = SDK_HEADERS.get(key.toLowerCase()) ?? key;
        if (value != null) {
            result[name] = value;
        } else if (name in result) {
            delete result[name];
        }
    }

    return result;
}

export function mergeOnlyDefinedHeaders<THeaderValue>(
    ...headersArray: (Record<string, THeaderValue> | null | undefined)[]
): Record<string, THeaderValue> {
    const result: Record<string, THeaderValue> = {};

    for (const [key, value] of headersArray
        .filter((headers) => headers != null)
        .flatMap((headers) => Object.entries(headers))) {
        if (value != null) {
            result[key] = value;
        }
    }

    return result;
}

/**
 * The SDK's `Authorization` for an HTTP request: the call's `apiKey`, else the
 * client's, else `undefined` (a client-level `Authorization` header is then sent).
 *
 * A client key given as a promise or a function becomes a header function, so
 * the fetcher resolves it where it resolves every other header function: once
 * per attempt, after the request is built. A key that resolves to `undefined`
 * sends no `Authorization`; one that throws rejects the call. A per-call
 * `Authorization` header replaces this one before it is called.
 */
export function authorizationHeader(
    requestApiKey: string | undefined,
    clientApiKey: Supplier<string | undefined>,
): string | (() => Promise<string | undefined>) | undefined {
    if (requestApiKey != null) {
        return `Bearer ${requestApiKey}`;
    }
    if (clientApiKey == null || typeof clientApiKey === "string") {
        return clientApiKey != null ? `Bearer ${clientApiKey}` : undefined;
    }
    return async () => {
        const key = await Supplier.get(clientApiKey);
        return key != null ? `Bearer ${key}` : undefined;
    };
}

/**
 * Marks a promise given as a header value or an API key as handled, so that a
 * rejection before the SDK awaits it, or in a call that never awaits it (one
 * aborted early), does not end the process as an unhandled rejection. The
 * promise itself is kept: a call that awaits it still fails with its error.
 */
export function handleRejectionsLater(
    headers: Record<string, unknown> | null | undefined,
    apiKey?: unknown,
): void {
    // Only plain values: a getter is left to be read once, where the request is built.
    const values = Object.values(Object.getOwnPropertyDescriptors(headers ?? {})).map((property) => property.value);
    for (const value of [apiKey, ...values]) {
        if (value != null && typeof (value as PromiseLike<unknown>).then === "function") {
            (value as PromiseLike<unknown>).then(undefined, () => {});
        }
    }
}

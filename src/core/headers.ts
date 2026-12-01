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

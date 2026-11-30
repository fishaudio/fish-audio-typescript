export function mergeHeaders<THeaderValue>(
    ...headersArray: (Record<string, THeaderValue> | null | undefined)[]
): Record<string, string | THeaderValue> {
    const result: Record<string, THeaderValue> = {};

    for (const headers of headersArray) {
        if (headers == null) {
            continue;
        }
        // Header names are case-insensitive. A value from a later source replaces
        // an earlier source's header of the same name in another spelling, which
        // would otherwise be sent next to it ("Bearer a, Bearer b").
        const earlier = Object.keys(result);
        for (const [key, value] of Object.entries(headers)) {
            if (value != null) {
                const lowered = key.toLowerCase();
                for (const name of earlier) {
                    if (name !== key && name.toLowerCase() === lowered) {
                        delete result[name];
                    }
                }
                result[key] = value;
            } else if (key in result) {
                delete result[key];
            }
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

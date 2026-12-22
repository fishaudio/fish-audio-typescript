/** What authenticated the request a response answers, by the response's headers. */
const sent = new WeakMap<object, readonly string[]>();

/**
 * Notes the credentials of the request that `response` answers: the API key, or
 * what was sent in its place. An error must not give them as its code or trace id.
 *
 * @param response - The headers of a response, or a response of `node:http`.
 */
export function noteCredentials(response: object | undefined, headers: Record<string, unknown>, url: string): void {
    if (response === undefined) {
        return; // a `fetch` of the caller's own that gives none
    }
    const found: string[] = [];
    for (const [name, value] of Object.entries(headers)) {
        if (/^(proxy-)?authorization$|^api-key$/i.test(name)) {
            // Without the scheme, such as Bearer.
            found.push(String(value).trim().split(/\s+/).pop()!);
        }
    }
    try {
        found.push(...new URL(url, "http://localhost").searchParams.getAll("token"));
    } catch {
        // Not a URL: nothing was sent.
    }
    sent.set(response, found);
}

/** Notes for `headers` what was noted for the response they are of. */
export function copyCredentials(headers: object, response: object): void {
    const found = sent.get(response);
    if (found !== undefined) {
        sent.set(headers, found);
    }
}

/**
 * Whether `value` is or contains a credential of the request that `headers`
 * answer. One of under 8 characters is a placeholder: `key` is not looked for in
 * `invalid_api_key`.
 */
export function echoesCredential(value: string, headers: object | undefined): boolean {
    const credentials = headers === undefined ? undefined : sent.get(headers);
    return credentials?.some((each) => value === each || (each.length >= 8 && value.includes(each))) ?? false;
}

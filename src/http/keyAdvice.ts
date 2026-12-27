// What the SDK says about an API key that is missing or refused. A sentence names
// only the places the client it comes from reads the key from: `FishAudioClient`
// reads FISH_API_KEY, a resource or realtime client made without it does not.

/** What `new FishAudioClient()` says when it finds no key. */
export const NO_KEY = "Please pass in your FishAudio API Key or export FISH_API_KEY in your environment.";

/** What a realtime call says when its client's `apiKey` option gives no key. The environment is not read at that point. */
export const NO_KEY_IN_OPTION = "Please pass in your FishAudio API Key: the apiKey option is missing or empty.";

const environmentReaders = new WeakSet<object>();

/** Marks the options of a `FishAudioClient`, which its resources share. */
export function readsEnvironment(options: object): void {
    environmentReaders.add(options);
}

/** What to do about a refused key of the client that has these options. */
export function keyAdvice(options: object): string {
    return environmentReaders.has(options)
        ? "Check your API key: the SDK reads it from the apiKey option or the FISH_API_KEY environment variable."
        : "Check your API key: the SDK reads it from the apiKey option.";
}

const adviceOf = new WeakMap<object, string>();

/**
 * Keeps the advice for a refused key with a request (a socket, connection
 * parameters) or with the response to it, where the error looks for it. None is
 * kept for a request that carried a credential of the caller's own.
 */
export function setKeyAdvice(carrier: object, advice: string | undefined): void {
    if (advice !== undefined) {
        adviceOf.set(carrier, advice);
    }
}

export function getKeyAdvice(carrier: object | null | undefined): string | undefined {
    return carrier == null ? undefined : adviceOf.get(carrier);
}

/**
 * The advice for a handshake, or `undefined` when it does not send the SDK's
 * `Authorization` for `apiKey` (the call's headers replaced or removed it), or sends an
 * `api-key` header that is not empty, which the API reads first. Decided from the
 * headers as sent: the caller's own objects are not read again.
 */
export function handshakeKeyAdvice(options: object, apiKey: string, sent: Record<string, string>): string | undefined {
    const own =
        sent["Authorization"] !== `Bearer ${apiKey}` ||
        Object.entries(sent).some(([name, value]) => name.toLowerCase() === "api-key" && String(value).trim() !== "");
    return own ? undefined : keyAdvice(options);
}

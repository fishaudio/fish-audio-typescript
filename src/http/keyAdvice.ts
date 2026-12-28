// What the SDK says about an API key that is missing or refused. A sentence names
// only the places the client it comes from reads the key from: `FishAudioClient`
// reads FISH_API_KEY, a resource or realtime client made without it does not.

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

/**
 * What a realtime call says when the client that has these options gives no key.
 * `FishAudioClient` reads FISH_API_KEY only when no apiKey is given, and is not
 * made when neither is set.
 */
export function noKey(options: object): string {
    return environmentReaders.has(options)
        ? "Please pass in your FishAudio API Key: the apiKey option is empty, or it is not given and the FISH_API_KEY environment variable is empty."
        : "Please pass in your FishAudio API Key: the apiKey option is missing or empty.";
}

const adviceOf = new WeakMap<object, string>();

/**
 * Keeps the advice for a refused key with a request (a socket, connection
 * parameters) or with the response to it, where the error looks for it.
 */
export function setKeyAdvice(carrier: object, advice: string | undefined): void {
    if (advice !== undefined) {
        adviceOf.set(carrier, advice);
    }
}

export function getKeyAdvice(carrier: object | null | undefined): string | undefined {
    return carrier == null ? undefined : adviceOf.get(carrier);
}

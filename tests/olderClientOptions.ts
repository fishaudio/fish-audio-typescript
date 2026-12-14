import { FishAudioClient } from "../src/index.js";
import { mergeHeaders } from "../src/core/headers.js";

/**
 * The options the client of 0.13.x kept and its calls read: the key, from FISH_API_KEY if
 * not given, and its Authorization header before the caller's headers. Throws as the client does without a key.
 */
export function olderClientOptions(options: FishAudioClient.Options): FishAudioClient.Options {
    new FishAudioClient(options);
    const apiKey = options.apiKey ?? process.env.FISH_API_KEY;
    const authorization = typeof apiKey === "string" ? { Authorization: `Bearer ${apiKey}` } : {};
    return { ...options, apiKey, headers: mergeHeaders(authorization, options.headers) };
}

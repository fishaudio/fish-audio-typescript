// Compiles only when every call takes the per-call options of @elevenlabs/elevenlabs-js
// 2.82.0 (BaseRequestOptions in its BaseClient.d.ts), minus `stream`, which configures
// SSE reconnection and has no counterpart here.
import { FishAudioClient } from "../../src/index.js";

/** The per-call options of @elevenlabs/elevenlabs-js, as a migrating user has them. */
interface ElevenLabsRequestOptions {
    timeoutInSeconds?: number;
    maxRetries?: number;
    abortSignal?: AbortSignal;
    apiKey?: string | undefined;
    queryParams?: Record<string, unknown>;
    additionalBodyParameters?: Record<string, unknown>;
    headers?: Record<string, string | null | undefined>;
}

export async function calls(client: FishAudioClient, options: ElevenLabsRequestOptions, file: File): Promise<void> {
    await client.textToSpeech.convert({ text: "hi" }, "s3-pro", options);
    await client.speechToText.convert({ audio: file }, options);
    await client.voices.ivc.create({ title: "t", voices: [file] }, options);
    await client.voices.update("v", { title: "t" }, options);
    await client.voices.get("v", options);
    await client.voices.search({}, options);
    await client.voices.delete("v", options);
    await client.user.get_api_credit(options);
    await client.user.get_package(options);
    await client.request("POST", "/v1/x", { body: {} }, options);
    const { maxRetries: _, ...write } = options;
    await client.agents.config.update("a", {}, write);
}

// Passing a variable checks only the names both types have; these check that no name is missing.
type OptionsOf<F extends (...args: never[]) => unknown, N extends number> = NonNullable<Parameters<F>[N]>;
type NoneMissing<T, Except = never> = [Exclude<keyof ElevenLabsRequestOptions, keyof T | Except>] extends [never] ? true : false;
type C = FishAudioClient;

export const takesEveryName: true[] = [
    true satisfies NoneMissing<OptionsOf<C["textToSpeech"]["convert"], 2>>,
    true satisfies NoneMissing<OptionsOf<C["speechToText"]["convert"], 1>>,
    true satisfies NoneMissing<OptionsOf<C["voices"]["ivc"]["create"], 1>>,
    true satisfies NoneMissing<OptionsOf<C["voices"]["update"], 2>>,
    true satisfies NoneMissing<OptionsOf<C["voices"]["get"], 1>>,
    true satisfies NoneMissing<OptionsOf<C["voices"]["search"], 1>>,
    true satisfies NoneMissing<OptionsOf<C["voices"]["delete"], 1>>,
    true satisfies NoneMissing<OptionsOf<C["user"]["get_api_credit"], 0>>,
    true satisfies NoneMissing<OptionsOf<C["user"]["get_package"], 0>>,
    true satisfies NoneMissing<OptionsOf<C["request"], 3>>,
    // A write of client.agents is never sent again, so it has no maxRetries (docs/guide.md, "Good to know").
    true satisfies NoneMissing<OptionsOf<C["agents"]["config"]["update"], 2>, "maxRetries">,
];

// The named options interfaces take every name too.
import type { SpeechToText } from "../../src/api/resources/speechToText/Client.js";
import type { TextToSpeech } from "../../src/api/resources/textToSpeech/Client.js";
import type { User } from "../../src/api/resources/user/Client.js";
import type { Voices } from "../../src/api/resources/voices/Client.js";
import type { Ivc } from "../../src/api/resources/voices/ivc/Client.js";
import type { IdempotentRequestOptions, RequestOptions, RetryableRequestOptions } from "../../src/http/types.js";

export const namedInterfaces: true[] = [
    true satisfies NoneMissing<FishAudioClient.RequestOptions>,
    true satisfies NoneMissing<TextToSpeech.RequestOptions>,
    true satisfies NoneMissing<SpeechToText.RequestOptions>,
    true satisfies NoneMissing<Voices.RequestOptions>,
    true satisfies NoneMissing<Ivc.RequestOptions>,
    true satisfies NoneMissing<User.RequestOptions>,
    true satisfies NoneMissing<RetryableRequestOptions>,
    true satisfies NoneMissing<IdempotentRequestOptions>,
    true satisfies NoneMissing<RequestOptions, "maxRetries">,
];

// Under exactOptionalPropertyTypes, an options object that holds the name as undefined still fits.
export async function undefinedAlias(client: FishAudioClient, file: File): Promise<void> {
    const options = { timeoutInSeconds: 1, additionalBodyParameters: undefined };
    const named: FishAudioClient.RequestOptions = options;
    await client.textToSpeech.convert({ text: "hi" }, "s3-pro", options);
    await client.speechToText.convert({ audio: file }, options);
    await client.voices.ivc.create({ title: "t", voices: [file] }, options);
    await client.voices.update("v", { title: "t" }, options);
    await client.voices.get("v", named);
    await client.user.get_api_credit(options);
    await client.request("POST", "/v1/x", {}, options);
    await client.agents.delete("a", options);
}

// Compiles only when every optional field a caller fills in takes `undefined`, as a value
// read from optional configuration has it, also under `exactOptionalPropertyTypes`
// (the default of `tsc --init`), which tsconfig.exact.json turns on.
import type {
    CreateEphemeralTokenParams,
    DuplexRequest,
    DuplexRequestOptions,
    FishAudioClient,
    FishAudioError,
    GetBillingUsageParams,
    IdempotentRequestOptions,
    ModelCreateRequest,
    ModelListRequest,
    ProsodyControl,
    PronunciationItem,
    RealtimeSTTConfigureRequest,
    RealtimeSTTContextAddMessage,
    RealtimeSTTContext,
    RealtimeSTTRequest,
    RealtimeSTTRequestOptions,
    RealtimeSTTResults,
    RealtimeSTTTurnDetection,
    RetryableRequestOptions,
    RequestOptions,
    STTRequest,
    TTSRequest,
    UpdateModelRequest,
} from "../../src/index.js";

// The guide's custom-voice sample, with the voice id read from the environment.
export async function customVoice(client: FishAudioClient): Promise<ReadableStream<Uint8Array>> {
    return client.textToSpeech.convert({ text: "Hello!", reference_id: process.env.FISH_VOICE_ID });
}

type OptionalKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? K : never }[keyof T];
/** The optional keys of `T` that do not take `undefined`; `never` when there is none. */
type Refusing<T> = { [K in OptionalKeys<T>]-?: { [P in K]: undefined } extends Pick<T, K> ? never : K }[OptionalKeys<T>];
type Checked<T> = [Refusing<NonNullable<T>>] extends [never] ? true : Refusing<NonNullable<T>>;

type C = FishAudioClient;
type Arg<F extends (...args: never[]) => unknown, N extends number> = Parameters<F>[N];

export const everyOptionalFieldTakesUndefined: true[] = [
    true satisfies Checked<ConstructorParameters<typeof FishAudioClient>[0]>,
    true satisfies Checked<ConstructorParameters<typeof FishAudioError>[0]>,
    true satisfies Checked<RequestOptions>,
    true satisfies Checked<RetryableRequestOptions>,
    true satisfies Checked<IdempotentRequestOptions>,
    true satisfies Checked<TTSRequest>,
    true satisfies Checked<ProsodyControl>,
    true satisfies Checked<PronunciationItem>,
    true satisfies Checked<Arg<C["textToSpeech"]["convert"], 2>>,
    true satisfies Checked<Arg<C["textToSpeech"]["convertRealtime"], 3>>,
    true satisfies Checked<STTRequest>,
    true satisfies Checked<Arg<C["speechToText"]["convert"], 1>>,
    true satisfies Checked<RealtimeSTTRequest>,
    true satisfies Checked<RealtimeSTTTurnDetection>,
    true satisfies Checked<RealtimeSTTResults>,
    true satisfies Checked<RealtimeSTTContext>,
    true satisfies Checked<RealtimeSTTRequestOptions>,
    true satisfies Checked<RealtimeSTTConfigureRequest>,
    true satisfies Checked<NonNullable<RealtimeSTTConfigureRequest["context"]>>,
    true satisfies Checked<Arg<ReturnType<C["speechToText"]["convertRealtime"]>["addContext"], 1>>,
    true satisfies Checked<RealtimeSTTContextAddMessage>,
    true satisfies Checked<ModelListRequest>,
    true satisfies Checked<UpdateModelRequest>,
    true satisfies Checked<ModelCreateRequest>,
    true satisfies Checked<Arg<C["voices"]["get"], 1>>,
    true satisfies Checked<Arg<C["voices"]["ivc"]["create"], 1>>,
    true satisfies Checked<GetBillingUsageParams>,
    true satisfies Checked<Arg<C["user"]["getBillingUsage"], 1>>,
    true satisfies Checked<Arg<C["request"], 2>>,
    true satisfies Checked<CreateEphemeralTokenParams>,
    true satisfies Checked<DuplexRequest>,
    true satisfies Checked<DuplexRequestOptions>,
];

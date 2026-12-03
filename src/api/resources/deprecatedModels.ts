import type { EndpointMetadata } from "../../core/fetcher/EndpointMetadata.js";
import { EndpointSupplier } from "../../core/fetcher/EndpointSupplier.js";
import type { Fetcher } from "../../core/fetcher/Fetcher.js";

type Headers = NonNullable<Fetcher.Args["headers"]>;
/**
 * Models that retire on 2026-12-31, per endpoint, with the notice shown when a
 * request sends one. The wording is the Python SDK's.
 */
const DEPRECATED_MODELS = {
    tts: {
        s1:
            "Model 's1' is deprecated and will be retired on December 31, 2026. " +
            "After that date, requests that specify 's1' are served by 's3-pro' " +
            "and billed as 's3-pro'. Use 's3-pro' instead.",
    },
    asr: {
        "transcribe-1":
            "Model 'transcribe-1' is deprecated and will be retired on December 31, " +
            "2026. After that date, requests that specify 'transcribe-1' are served " +
            "by 'transcribe-2-pro' and billed as 'transcribe-2-pro'. " +
            "Use 'transcribe-2-pro' instead.",
    },
} satisfies Record<string, Record<string, string>>;

/**
 * The notice for a speech-to-text request sent without a model: it runs on
 * the API's default model, `transcribe-1` until that retires. True on both
 * sides of the retirement date, so no date is checked. The same words in
 * every Fish Audio SDK.
 */
const NO_MODEL_NOTICE =
    "No speech-to-text model was specified, so this request runs on the API's default " +
    "model. The default is 'transcribe-1' until it is retired on December 31, 2026. " +
    "After that date, requests without a model are served by 'transcribe-2-pro' and " +
    "billed as 'transcribe-2-pro', and transcripts can include speaker markers and " +
    "audio-event tags. Specify a model to choose it yourself, for example 'transcribe-2-pro'.";

/** Notices already given, by model name; the no-model notice has its own key. */
const warned = new Set<string | symbol>();
const NO_MODEL = Symbol("no model");

type Endpoint = keyof typeof DEPRECATED_MODELS;

/**
 * Emits a Node.js `DeprecationWarning` when `model`, the model a request
 * sends to `endpoint`, is one that retires. The value is compared as the
 * server reads the header: without the spaces and tabs around it, which HTTP
 * does not count as part of a header value. Any other character, such as a
 * no-break space, counts. Each model is announced once per loaded copy of the
 * SDK; the CommonJS and ESM builds are separate copies.
 */
export function warnIfDeprecatedModel(endpoint: Endpoint, model: unknown): void {
    if (typeof model !== "string") return;
    const name = model.replace(/^[\t ]+|[\t ]+$/g, "");
    const notices: Record<string, string> = DEPRECATED_MODELS[endpoint];
    if (!Object.hasOwn(notices, name)) return;
    warnOnce(`${endpoint}:${name}`, notices[name]!);
}

/**
 * Emits the notice for a speech-to-text request that sends no model, once per
 * loaded copy of the SDK, apart from the notices for a named model.
 */
function warnNoModel(): void {
    warnOnce(NO_MODEL, NO_MODEL_NOTICE);
}

function warnOnce(key: string | symbol, notice: string): void {
    if (warned.has(key)) return;
    warned.add(key);
    // Only where the runtime has it: a browser or a worker has no
    // `process.emitWarning`, and the notice must never fail the request.
    if (typeof process === "undefined" || typeof process.emitWarning !== "function") return;
    process.emitWarning(notice, {
        type: "DeprecationWarning",
        code: "FISH_AUDIO_DEPRECATED_MODEL",
    });
}

/**
 * The merged headers of an HTTP request (the merge puts every spelling of
 * `model` under that name), with the `model` entry checked when the request
 * is sent: the value then sent, also one a promise or function gives. A
 * speech-to-text request that then sends no model (none was given, or it gave
 * `null` or `undefined`, which the fetcher leaves out) gets the no-model
 * notice. A request without a model keeps sending none.
 */
export function checkingModel(endpoint: Endpoint, headers: Headers): Headers {
    const model = headers.model;
    if (model == null && endpoint !== "asr") return headers;
    return {
        ...headers,
        model: async (arg: { endpointMetadata: EndpointMetadata }) => {
            const value = model == null ? model : await EndpointSupplier.get(model, arg);
            if (value == null) {
                if (endpoint === "asr") warnNoModel();
            } else {
                warnIfDeprecatedModel(endpoint, value);
            }
            return value;
        },
    };
}

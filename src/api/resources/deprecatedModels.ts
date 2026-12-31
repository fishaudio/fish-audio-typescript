import type { EndpointMetadata } from "../../core/fetcher/EndpointMetadata.js";
import { EndpointSupplier } from "../../core/fetcher/EndpointSupplier.js";
import type { Fetcher } from "../../core/fetcher/Fetcher.js";

type Headers = NonNullable<Fetcher.Args["headers"]>;
/**
 * Retired models, per endpoint, with the notice shown when a request sends
 * one. The wording is the Python SDK's.
 */
const DEPRECATED_MODELS = {
    tts: {
        s1:
            "Model 's1' has been retired. Requests that specify it may be served and " +
            "billed as another model. Use 's3-pro' instead.",
    },
    asr: {
        "transcribe-1":
            "Model 'transcribe-1' has been retired. Requests that specify it may be " +
            "served and billed as another model. Use 'transcribe-2-pro' instead.",
    },
} satisfies Record<string, Record<string, string>>;

/** Notices already given, by endpoint and model name. */
const warned = new Set<string>();

type Endpoint = keyof typeof DEPRECATED_MODELS;

/**
 * Emits a Node.js `DeprecationWarning` when `model`, the model a request
 * sends to `endpoint`, is a retired one. The value is compared as the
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

function warnOnce(key: string, notice: string): void {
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
 * request without a model keeps sending none, and gets no notice.
 */
export function checkingModel(endpoint: Endpoint, headers: Headers): Headers {
    const model = headers.model;
    if (model == null) return headers;
    return {
        ...headers,
        model: async (arg: { endpointMetadata: EndpointMetadata }) => {
            const value = await EndpointSupplier.get(model, arg);
            warnIfDeprecatedModel(endpoint, value);
            return value;
        },
    };
}

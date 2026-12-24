// Runs wherever Web Crypto does (Node.js, Bun, Deno, Workers, edge functions):
// nothing here, and nothing it imports, may use a Node.js built-in.
import type {
    AgentSessionOverridesPayload,
    CallAnalyzedEvent,
    CallEndedEvent,
    CallInboundEvent,
    CallLlmFallbackEvent,
    PhoneCallDialFinishedEvent,
} from "./agents/types.js";
import { FishAudioError } from "./errors/FishAudioError.js";

export type { CallAnalyzedEvent, CallEndedEvent, CallInboundEvent, CallLlmFallbackEvent, PhoneCallDialFinishedEvent };

const SIGNATURE_HEADER = "X-Fish-Webhook-Signature";
const TOLERANCE_SECONDS = 300;

/** An event's name. The platform can add events: ignore the ones you do not handle. */
export type WebhookKind =
    | "call.ended"
    | "call.analyzed"
    | "phone_call.dial_finished"
    | "call.llm_fallback"
    | "call.inbound"
    // Any other name. Not plain string, which would hide the names above from autocomplete.
    | (string & {});

/**
 * A verified webhook or inbound-call request: `kind` is its event's name,
 * `payload.event`, and `payload` the body as it was sent. `isKnownEvent()`
 * tells a known event from an `OtherWebhookEvent`; after it, checking `kind`
 * narrows `payload` to the type of that event.
 */
export type WebhookEvent = KnownWebhookEvent | OtherWebhookEvent;

/** An event this version of the SDK has a type for. */
export type KnownWebhookEvent =
    | { kind: "call.ended"; payload: CallEndedEvent }
    | { kind: "call.analyzed"; payload: CallAnalyzedEvent }
    | { kind: "phone_call.dial_finished"; payload: PhoneCallDialFinishedEvent }
    | { kind: "call.llm_fallback"; payload: CallLlmFallbackEvent }
    | { kind: "call.inbound"; payload: CallInboundEvent };

/** An event this version of the SDK has no type for, such as one added to the platform later. */
export interface OtherWebhookEvent {
    kind: string;
    payload: { event: string } & Record<string, unknown>;
}

const KNOWN_EVENTS: ReadonlySet<string> = new Set<KnownWebhookEvent["kind"]>([
    "call.ended",
    "call.analyzed",
    "phone_call.dial_finished",
    "call.llm_fallback",
    "call.inbound",
]);

/**
 * Whether this version of the SDK has a type for the event. Check it before
 * `kind`: an `OtherWebhookEvent` can have any name, so without this check
 * TypeScript cannot narrow `payload`.
 */
export function isKnownEvent(event: WebhookEvent): event is KnownWebhookEvent {
    return KNOWN_EVENTS.has(event.kind);
}

/**
 * What to answer to a `call.inbound` request, as JSON with status 200.
 *
 * Every field is optional and sets something for this call only. The platform
 * leaves out what it cannot use and still connects the call;
 * `init_webhook_ignored` of the session (`client.agents.sessions.get()`) lists
 * what it left out and why.
 */
export interface InboundCallResponse {
    /** Values for the `{{placeholders}}` in the agent's prompt and first message. */
    dynamic_variables?: Record<string, string | number | boolean> | undefined;
    /**
     * Changes to the agent's config for this call, in the shape of `overrides`
     * in `client.agents.sessions.create()`, such as
     * `{ prompt: { first_message: "Welcome back." } }`. A section with a value
     * that is not valid is left out whole.
     */
    overrides?: AgentSessionOverridesPayload | null | undefined;
    /**
     * Your identifier for the caller, up to 256 characters. Find the caller's
     * sessions with `client.agents.sessions.list({ end_user_id })`.
     */
    end_user_id?: string | null | undefined;
    /** Your own key-value object, kept with the session, up to 16 KB. */
    metadata?: Record<string, unknown> | null | undefined;
    /** A JSON object, up to 16 KB, forwarded to your custom LLM endpoint. */
    llm_extra_body?: Record<string, unknown> | null | undefined;
}

/** The raw request body, before any JSON parsing. A `Buffer` is a `Uint8Array`. */
export type WebhookBody = string | Uint8Array | ArrayBuffer;

/** The request's headers: a `Headers` object, or Node.js's `req.headers`. */
export type WebhookHeaders =
    | { get(name: string): string | null }
    | { readonly [name: string]: string | readonly string[] | undefined };

export interface WebhookOptions {
    /**
     * The signing secret of the endpoint or the tool, or a list of secrets of
     * which one must match: the new and the old one while you rotate it.
     */
    secret: string | readonly string[];
}

/** Base of the errors a received request can cause. */
export class WebhookError extends FishAudioError {
    constructor(message: string) {
        super({ message });
        this.name = "WebhookError";
    }
}

/**
 * The request is not proven to come from Fish Audio: the signature is missing,
 * malformed or wrong, or its time is more than 5 minutes off this server's
 * clock. Do not use the request; answer 401.
 */
export class WebhookSignatureError extends WebhookError {
    constructor(message: string) {
        super(message);
        this.name = "WebhookSignatureError";
    }
}

/**
 * The signature is right, but the body is not what the function reads: not
 * JSON, or for `unwrap()` not an event.
 */
export class WebhookPayloadError extends WebhookError {
    constructor(message: string) {
        super(message);
        this.name = "WebhookPayloadError";
    }
}

/**
 * Verifies a webhook (`call.ended`, `call.analyzed`, ...) or an inbound-call
 * request (`call.inbound`) and returns its event. Needs no API key.
 *
 * @throws {WebhookSignatureError} The request is not proven to come from Fish Audio.
 * @throws {WebhookPayloadError} The signature is right, but the body is not an event.
 * @throws {TypeError} `body` is not the raw body, `headers` not the headers, or `secret` (or one in the list) is empty.
 */
export async function unwrap(
    body: WebhookBody,
    headers: WebhookHeaders,
    options: WebhookOptions,
): Promise<WebhookEvent> {
    const payload = parse(await verified(body, headers, options));
    const event = payload?.event;
    if (typeof event !== "string") {
        throw new WebhookPayloadError(
            'The signature is right, but the body is not an event: it has no "event" name. ' +
                "For a webhook-tool request, use verify().",
        );
    }
    return { kind: event, payload } as WebhookEvent;
}

/**
 * Verifies a webhook-tool request and returns its body: the parsed JSON, `null`
 * for an empty body, or the text if the request's Content-Type is not JSON.
 * Needs no API key.
 *
 * The signature covers the body only, not the URL or the method. A value that
 * the tool puts in the URL is not protected by it, and a GET request has no
 * body at all: pass `""`.
 *
 * @throws {WebhookSignatureError} The request is not proven to come from Fish Audio.
 * @throws {WebhookPayloadError} The signature is right, but the body is not the JSON its Content-Type says.
 * @throws {TypeError} `body` is not the raw body, `headers` not the headers, or `secret` (or one in the list) is empty.
 */
export async function verify(body: WebhookBody, headers: WebhookHeaders, options: WebhookOptions): Promise<any> {
    const raw = await verified(body, headers, options);
    if (raw.length === 0) {
        return null;
    }
    const mediaType = header(headers, "Content-Type").split(";")[0]!.trim().toLowerCase();
    const isJson = mediaType === "" || mediaType === "application/json" || mediaType.endsWith("+json");
    return isJson ? parse(raw) : text(raw);
}

/** The body's bytes, once the signature is proven right. */
async function verified(body: WebhookBody, headers: WebhookHeaders, options: WebhookOptions): Promise<Uint8Array> {
    const secret = options?.secret;
    // Array.from: a hole in the list becomes undefined, which is refused.
    const secrets: readonly unknown[] = Array.isArray(secret) ? Array.from(secret) : [secret];
    if (secrets.length === 0 || !secrets.every(isSecret)) {
        throw new TypeError(
            "secret is empty, or one in the list is. Pass { secret }, the signing secret of this endpoint or tool; " +
                "if it comes from an environment variable, check that it is set.",
        );
    }
    const raw = bytes(body);
    if (typeof headers !== "object" || headers === null) {
        throw new TypeError("headers must be the request's headers: pass req.headers.");
    }

    const value = header(headers, SIGNATURE_HEADER);
    if (value === "") {
        throw new WebhookSignatureError(
            `The request has no ${SIGNATURE_HEADER} header. Fish Audio signs a request only ` +
                "when the endpoint or tool has a signing secret.",
        );
    }
    const elements = value.split(",").map((element) => element.trim());
    const times = elements.filter((element) => /^t(=|$)/.test(element)).map((element) => element.slice(2));
    // One per active secret: there are two while a secret is being rotated.
    const signatures = elements.filter((element) => /^v1=[0-9a-f]{64}$/.test(element)).map((v1) => v1.slice(3));
    const time = times[0];
    if (time === undefined || times.length > 1 || !/^[0-9]{1,12}$/.test(time) || signatures.length === 0) {
        throw new WebhookSignatureError(
            `The ${SIGNATURE_HEADER} header is malformed: expected t=<unix time>,v1=<hex>.`,
        );
    }

    // A copy, made before the first await: what is returned is what was verified,
    // even if the caller reuses its buffer meanwhile.
    const prefix = new TextEncoder().encode(`${time}.`);
    const signed = new Uint8Array(prefix.length + raw.length);
    signed.set(prefix);
    signed.set(raw, prefix.length);
    const expected = await Promise.all(secrets.map((s) => hmacSha256Hex(s, signed)));
    if (!signatures.some((signature) => expected.some((e) => constantTimeEqual(signature, e)))) {
        throw new WebhookSignatureError(
            "The signature does not match. Check that secret is the one of this endpoint or tool, and that " +
                "body is the raw request body, not JSON that was parsed and serialized again.",
        );
    }
    if (Math.abs(Date.now() / 1000 - Number(time)) > TOLERANCE_SECONDS) {
        throw new WebhookSignatureError(
            "The request was signed more than 5 minutes from this server's time: " +
                "it is a replay, or the server's clock is wrong.",
        );
    }
    return signed.subarray(prefix.length);
}

function isSecret(value: unknown): value is string {
    return typeof value === "string" && value.trim() !== "";
}

function bytes(body: WebhookBody): Uint8Array {
    if (typeof body === "string") {
        return new TextEncoder().encode(body);
    }
    if (ArrayBuffer.isView(body)) {
        return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    }
    // Not instanceof: the buffer can come from another realm (a test runner, an edge sandbox).
    if (Object.prototype.toString.call(body) === "[object ArrayBuffer]") {
        return new Uint8Array(body);
    }
    const type = Object.prototype.toString.call(body).slice(8, -1);
    throw new TypeError(
        `body must be the raw request body (a string or bytes), not ${type}: the signature covers the exact bytes ` +
            "that were sent, so it cannot be checked on parsed JSON. Use `await req.arrayBuffer()` in a Next.js route " +
            'handler, Hono or Workers. In Express, put `express.raw({ type: () => true, limit: "10mb" })` on this ' +
            "route, before any express.json(), and pass req.body. For a request without a body, pass an empty string.",
    );
}

function header(headers: WebhookHeaders, name: string): string {
    if (typeof headers.get === "function") {
        return headers.get(name) ?? "";
    }
    // Frameworks differ in the case of names, and a plain object is case-sensitive.
    return Object.entries(headers)
        .filter(([key]) => key.toLowerCase() === name.toLowerCase())
        .flatMap(([, value]) => value ?? [])
        .join(",");
}

async function hmacSha256Hex(secret: string, data: Uint8Array<ArrayBuffer>): Promise<string> {
    const algorithm = { name: "HMAC", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), algorithm, false, ["sign"]);
    const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
    let difference = a.length ^ b.length;
    for (let i = 0; i < b.length; i++) {
        difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return difference === 0;
}

function text(raw: Uint8Array): string {
    try {
        return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
    } catch {
        throw new WebhookPayloadError("The signature is right, but the body is not UTF-8 text.");
    }
}

function parse(raw: Uint8Array): any {
    const json = text(raw);
    try {
        return JSON.parse(json);
    } catch {
        throw new WebhookPayloadError(
            "The signature is right, but the body is not JSON. For a webhook-tool request, " +
                "use verify() and check the tool's body template and content type.",
        );
    }
}

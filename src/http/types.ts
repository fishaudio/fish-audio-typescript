import type { LostNote } from "./lostConnection.js";

/** A value, a promise of it, or a function that returns either. */
export type Supplier<T> = T | Promise<T> | (() => T | Promise<T>);

export type HeaderValues = Record<string, Supplier<string | null | undefined>>;

/** The options of `FishAudioClient` that a request needs. */
export interface HttpClientOptions {
    environment?: Supplier<string>;
    baseUrl?: Supplier<string>;
    apiKey?: Supplier<string | undefined>;
    headers?: HeaderValues;
    timeoutInSeconds?: number | undefined;
    maxRetries?: number | undefined;
}

/** Options for one call. */
export interface RequestOptions {
    /**
     * The longest time one attempt may take, until the last byte of the response,
     * in seconds. Defaults to the client's, else 240. Node's fetch has its own
     * limits, whatever you pass here: it gives up after 300 s without response
     * headers, or 300 s without more of the body, and the call fails with
     * `FishAudioTimeoutError`. To wait longer, raise them with the `undici`
     * package: `setGlobalDispatcher(new Agent({ headersTimeout: 600_000, bodyTimeout: 600_000 }))`.
     */
    timeoutInSeconds?: number | undefined;
    /** Stops the call when it aborts, also between two attempts. */
    abortSignal?: AbortSignal | undefined;
    /** The API key for this call, instead of the client's. */
    apiKey?: string | undefined;
    /** Headers to add or replace. `null` removes one the client sets. */
    headers?: HeaderValues | undefined;
    /** Query parameters to add, such as one this version of the SDK does not have yet. */
    queryParams?: Record<string, unknown> | undefined;
    /** Top-level body fields to add, such as one this version of the SDK does not have yet. */
    bodyParams?: Record<string, unknown> | undefined;
    /**
     * Another name for `bodyParams`, the one the ElevenLabs SDK uses, except that a GET or HEAD ignores it and
     * a JSON array body is sent unchanged. Pass one of the two. Only `client.agents`, `client.auth` and `client.request()`
     * take `bodyParams`; the other calls take only this name.
     */
    additionalBodyParameters?: Record<string, unknown> | undefined;
}

/** Options for a call that is sent again when the connection fails or the API answers 408, 429 or 5xx. */
export interface RetryableRequestOptions extends RequestOptions {
    /**
     * How many times to send the request again. Defaults to the client's, else 2. When the API asks
     * for a wait of more than 60 seconds, the call fails at once and the error's
     * `retryAfter` has the wait. A request made with a one-time `ek-fish-` token
     * is sent once, whatever this says: its first attempt spends the token, also
     * when it then fails, so another attempt would only get 401
     * `ephemeral_token_already_used` in place of the first error.
     */
    maxRetries?: number | undefined;
}

/** Options for a write that an `Idempotency-Key` makes safe to send again. */
export interface IdempotentRequestOptions extends RetryableRequestOptions {
    /**
     * Identifies this write, so that sending it again has no second effect. By
     * default the SDK makes one per call. Pass a key you have stored if your own
     * code may run the call again.
     */
    idempotencyKey?: string | undefined;
}

/**
 * When a request is sent again: `never`; `read`, on a failed connection, 408, 429
 * and 5xx; `idempotency`, as `read`, with one `Idempotency-Key` on every attempt,
 * also while the API still works on the first one (409); `status`, on 408, 429
 * and 5xx only, never after a failed connection, as the older writes (voice
 * create, update and delete, speech to text, text to speech) have always been
 * sent. A timeout is
 * never followed by another attempt, and a body that cannot be sent a second
 * time (a stream) is sent once, whatever the class. So is a request whose
 * credential is a one-time `ek-fish-` token (see `maxRetries`).
 *
 * One case is outside the SDK: Node's fetch itself sends any request once more,
 * on a new connection, when the answer is 421 (Misdirected Request). A 421 means
 * the server did not process the request (RFC 9110, section 15.5.20), so a
 * `never` write still takes effect at most once.
 */
export type RetryClass = "never" | "read" | "idempotency" | "status";

/** One API operation and its arguments, as a resource method describes it. */
export interface Operation {
    method: string;
    /** The path, with its ids as `{name}`. */
    path: string;
    pathParams?: Record<string, string | number>;
    query?: object | undefined;
    /**
     * The names of `query` the operation sends, when its request may hold other
     * values: the rest are left out, or, when `body` or `form` is the same object,
     * sent there (see `splitQuery`).
     */
    queryFields?: readonly string[];
    /** Sent as JSON. */
    body?: object | undefined;
    /** Sent as `multipart/form-data`. */
    form?: object | undefined;
    /**
     * Sent as `multipart/form-data`, one part per entry, in order: a name given
     * twice is sent as two parts, which the API reads as a list. A file is read
     * whole before the first attempt, so every attempt sends the same bytes.
     */
    upload?: readonly UploadPart[] | undefined;
    /**
     * Sent as these bytes, with this `Content-Type` (which a caller's header
     * replaces), such as MessagePack. Extra body fields cannot be merged into
     * them: the resource encodes those into the bytes itself.
     */
    raw?: { readonly contentType: string; readonly data: Uint8Array } | undefined;
    retry: RetryClass;
    /** Headers the operation sets itself, replacing the client's and the call's of the same name. */
    headers?: HeaderValues | undefined;
    /** For a slow operation: the timeout is at least this, unless the call sets its own. */
    timeoutInSeconds?: number;
    /** The response has no data: a JSON body is ignored. */
    noContent?: boolean;
    /** The response is text, such as CSV: `data` is the body as a string. */
    text?: boolean;
    /**
     * The response is any JSON, or empty: `data` is the parsed value, `undefined`
     * for an empty body. A body that is not JSON throws.
     */
    anyJson?: boolean;
    /** Where the response holds credentials, hidden when it is printed (see `hideCredentials`). */
    sensitive?: readonly (readonly string[])[];
    /**
     * The top-level field of the response that is the credential the call exists
     * to return, such as a minted token. A success without it as a non-empty
     * string (a 304 included) throws as a body that is not a JSON object does,
     * and the error carries no body, which may hold the credential.
     */
    credential?: string;
    /** A relative base URL, such as "/api/fish", is joined as text as 0.12.0 joined it (see `joinAsText`). */
    relativeBaseUrl?: boolean;
    /**
     * What the error says to do when the connection of this write is lost after
     * the request may have reached the API (see `lostConnection.ts`). Without it,
     * a write of `client.agents` gets its note from `AGENT_WRITE_NOTES`, any other `other`.
     */
    lost?: LostNote;
    /**
     * For one method of an endpoint that two methods share: the `form` fields it
     * must send, not blank, and those it must not (the other method's). Only the
     * call's own fields are checked, before any attempt, also when it gives no
     * request; a file in any of them is refused too (see `checkOnly`).
     * `bodyParams` and `additionalBodyParameters` are sent as on every call.
     */
    only?: FormOnly;
}

/** See `Operation.only`. */
export interface FormOnly {
    readonly require?: readonly string[];
    readonly refuse?: readonly string[];
}

/** A known value, or one the API added after this version of the SDK. */
export type OpenEnum<T extends string> = T | (string & {});

/**
 * One part of an upload: a text field, or a file in any form the older calls
 * take (see `src/http/upload.ts`).
 */
export type UploadPart = { readonly name: string; readonly text: string } | { readonly name: string; readonly file: unknown };

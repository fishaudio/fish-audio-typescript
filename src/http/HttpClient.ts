import { statusError } from "../api/errors/toFishAudioError.js";
import { abortRawResponse, unknownRawResponse } from "../core/fetcher/RawResponse.js";
import { withUserAgent } from "../core/userAgent.js";
import { FishAudioEnvironment } from "../environments.js";
import { FishAudioConnectionError } from "../errors/FishAudioConnectionError.js";
import { FishAudioError } from "../errors/FishAudioError.js";
import { FishAudioTimeoutError } from "../errors/FishAudioTimeoutError.js";
import { hasBodyReason, retryAfterSeconds, withResponse } from "../errors/httpErrorMessage.js";
import { appendFormField, checkBodyFieldOptions, checkFormFields, setFormFields, type BodyFieldOptions } from "./extraFields.js";
import { checkedHeader, fillPath } from "./guards.js";
import { Page, PagePromise } from "./page.js";
import { hideCredentials, INSPECT, inspected, printable, unlisted } from "./credentials.js";
import { lostNote } from "./lostConnection.js";
import { ResponsePromise, type RawResponse, type WithBody, type WithRawResponse } from "./response.js";
import { encodeUpload } from "./upload.js";
import type {
    FormOnly,
    HeaderValues,
    HttpClientOptions,
    IdempotentRequestOptions,
    Operation,
    RetryableRequestOptions,
    Supplier,
} from "./types.js";

const DEFAULT_TIMEOUT_SECONDS = 240;
const DEFAULT_MAX_RETRIES = 2;
/** A longer `Retry-After` is left to the caller, who gets it as `error.retryAfter`. */
const MAX_RETRY_AFTER_SECONDS = 60;
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Sends the requests of every resource: builds them, retries, and maps errors. */
export class HttpClient {
    constructor(private readonly options: HttpClientOptions) {
        unlisted(this, "options");
    }

    /** Printed without the API key or headers: the class and where it sends. */
    [INSPECT](_depth: number, _options: unknown, inspect: (value: unknown) => string): string {
        return inspected(this, this.options, inspect);
    }

    /** What `JSON.stringify` gives: where it sends, without the API key or headers. */
    toJSON(): Record<string, string> {
        return printable(this.options);
    }

    request<T>(operation: Operation, options: IdempotentRequestOptions = {}): ResponsePromise<T> {
        return new ResponsePromise(this.sendObject<T>(operation, options, true), ({ data }) => data);
    }

    /** Takes any response: `await` gives its JSON, `withRawResponse()` also a body that is not JSON. */
    requestAny<T>(operation: Operation, options: RetryableRequestOptions = {}): ResponsePromise<T, WithBody<T>> {
        return new ResponsePromise(this.sendAny<T>(operation, options), ({ data, rawResponse, body }) => {
            if (data === undefined && rawResponse.status !== 204 && rawResponse.status !== 304 && operation.method !== "HEAD") {
                const problem = "a body that is not JSON. Await withRawResponse() on the call instead to get it as an ArrayBuffer";
                throw unexpected(operation, problem, rawResponse, decode(body));
            }
            return data as T;
        });
    }

    /**
     * Resolves when the response headers arrive, with the response body itself
     * as the stream. The timeout ends with the headers, and its timer is cleared;
     * the listener on `abortSignal` stays until it fires, as in 0.13.x, so only
     * `abortSignal` (and the runtime's own limit) stops the stream, and cancelling it frees the connection. An error
     * while it is read is the runtime's own, as from `fetch`.
     * `data` is `undefined` for a response without a body, such as a 204.
     */
    stream(operation: Operation, options: RetryableRequestOptions = {}): ResponsePromise<ReadableStream<Uint8Array>> {
        return new ResponsePromise(this.sendStream(operation, options), ({ data }) => data);
    }

    private async sendStream(
        operation: Operation,
        options: RetryableRequestOptions,
    ): Promise<WithRawResponse<ReadableStream<Uint8Array>>> {
        const { rawResponse, stream } = await this.send(operation, options, true);
        return { data: stream as ReadableStream<Uint8Array>, rawResponse };
    }

    /** @param itemsKey - The field of the response that holds the items. */
    list<Item, Extra = unknown>(
        operation: Operation,
        itemsKey: string,
        options: RetryableRequestOptions = {},
    ): PagePromise<Item, Extra> {
        return new PagePromise(this.sendList<Item, Extra>(operation, itemsKey, options));
    }

    private async sendList<Item, Extra>(
        operation: Operation,
        itemsKey: string,
        options: RetryableRequestOptions,
    ): Promise<WithRawResponse<Page<Item, Extra>>> {
        const { data, rawResponse } = await this.sendObject<Record<string, unknown>>(operation, options);
        if (!Array.isArray(data[itemsKey])) {
            throw unexpected(operation, `no list in "${itemsKey}"`, rawResponse, data);
        }
        const { cursor: firstCursor } = { ...queryOf(operation), ...options.queryParams } as { cursor?: unknown };
        const page = new Page<Item>(data, itemsKey, firstCursor, async (cursor) => {
            // `cursor` and `page` exclude each other.
            const queryParams = { ...options.queryParams, cursor, page: undefined };
            // Read by name: a spread would miss options given through a getter or a prototype.
            const next: RetryableRequestOptions = {
                timeoutInSeconds: options.timeoutInSeconds,
                maxRetries: options.maxRetries,
                abortSignal: options.abortSignal,
                apiKey: options.apiKey,
                headers: options.headers,
                bodyParams: options.bodyParams,
                additionalBodyParameters: options.additionalBodyParameters,
                queryParams,
            };
            return (await this.sendList<Item, Extra>(operation, itemsKey, next)).data;
        });
        return { data: page as Page<Item, Extra>, rawResponse };
    }

    /** @param notModified - Resolve a 304 with `data` undefined, as the older calls do; a page needs a body. */
    private async sendObject<T>(
        operation: Operation,
        options: IdempotentRequestOptions,
        notModified = false,
    ): Promise<WithRawResponse<T>> {
        const { rawResponse, body } = await this.send(operation, options);
        // Own properties only, here and below: a value on Object.prototype is not the operation's or the API's.
        const credential = Object.prototype.hasOwnProperty.call(operation, "credential") ? operation.credential : undefined;
        if (notModified && rawResponse.status === 304 && credential === undefined) {
            return { data: undefined as T, rawResponse };
        }
        const text = decode(body);
        if (operation.text && credential === undefined) {
            return { data: text as T, rawResponse };
        }
        const data = parseJson(text);
        // A credential is checked whatever the operation's other modes say.
        if (operation.anyJson && credential === undefined) {
            if (text !== "" && data === undefined) {
                throw unexpected(operation, "a body that is not JSON", rawResponse, text);
            }
            return { data: data as T, rawResponse };
        }
        if (operation.noContent && credential === undefined && (text === "" || data !== undefined)) {
            return { data: undefined as T, rawResponse };
        }
        if (typeof data !== "object" || data === null || Array.isArray(data)) {
            const shown = credential !== undefined ? undefined : data === undefined ? text : data;
            throw unexpected(operation, "a body that is not a JSON object", rawResponse, shown);
        }
        if (credential !== undefined) {
            const own = Object.prototype.hasOwnProperty.call(data, credential);
            const value = own ? (data as Record<string, unknown>)[credential] : undefined;
            if (typeof value !== "string" || value === "") {
                throw unexpected(operation, `no "${credential}"`, rawResponse, undefined);
            }
        }
        hideCredentials(data, operation.sensitive);
        return { data: data as T, rawResponse };
    }

    private async sendAny<T>(operation: Operation, options: RetryableRequestOptions): Promise<WithBody<T>> {
        const response = await this.send(operation, options);
        return { data: parseJson(decode(response.body)) as T | undefined, ...response };
    }

    /** @param stream - Hand over a success's body as a stream at the headers, instead of reading it. */
    private async send(operation: Operation, options: IdempotentRequestOptions, stream = false): Promise<Received> {
        for (const value of Object.values(options.headers ?? {})) {
            if (typeof (value as PromiseLike<unknown> | undefined)?.then === "function") {
                // A call that fails before it reads the header must not leave an unhandled rejection.
                (value as PromiseLike<unknown>).then(undefined, () => {});
            }
        }
        checkBodyFieldOptions(options);
        const path = fillPath(operation);
        // The header entries and the query are read once, when the call starts, as
        // the older calls did: a caller that changes its options object later does
        // not change an attempt sent again. Header functions run for each attempt.
        const sources = [this.options.headers, this.authorization(options.apiKey), options.headers, operation.headers].map(
            (source) => (source === undefined ? undefined : { ...source }),
        );
        const pairs: string[] = [];
        for (const [name, value] of Object.entries({ ...queryOf(operation), ...options.queryParams })) {
            appendQuery(pairs, name, value);
        }
        const body = operation.upload !== undefined ? await encodeUploadBody(operation, options) : encodeBody(operation, options);
        const contentType =
            typeof body === "string" ? "application/json" : operation.raw !== undefined ? operation.raw.contentType : undefined;
        const headers = mergeHeaders(contentType !== undefined ? { "content-type": contentType } : undefined, ...sources);
        if (body instanceof FormData) {
            // `fetch` sets it, with the boundary.
            headers.delete("content-type");
        }
        if (operation.raw !== undefined) {
            // A caller's Content-Type replaces the raw body's, but one that is (or gives)
            // null or undefined leaves it in place: `fetch` sets none for bytes.
            const own = operation.raw.contentType;
            const given = headers.get("content-type");
            headers.set("content-type", given === undefined ? own : async () => (await resolve(given)) ?? own);
        }
        if (options.idempotencyKey !== undefined) {
            headers.delete("idempotency-key");
        }
        const call: Call = {
            operation,
            options,
            path,
            body,
            headers,
            query: pairs.join("&"),
            idempotencyKey: options.idempotencyKey,
            // A JavaScript caller's null is no key: the SDK makes one, as before.
            ownKey: options.idempotencyKey != null,
            answered: new WeakSet(),
            stream,
        };
        // A stream can be read once: a second attempt would send it empty.
        const replayable = !(typeof ReadableStream !== "undefined" && body instanceof ReadableStream);
        const maxRetries =
            operation.retry === "never" || !replayable
                ? 0
                : (options.maxRetries ?? this.options.maxRetries ?? DEFAULT_MAX_RETRIES);
        for (let retries = 0; ; retries++) {
            try {
                return await this.attempt(call);
            } catch (error) {
                const delay = retries < maxRetries ? retryDelay(error, call, retries) : undefined;
                // A status that has arrived is reported, also when the caller has aborted since.
                if (delay === undefined || options.abortSignal?.aborted) {
                    throw error;
                }
                await sleep(delay, options.abortSignal);
            }
        }
    }

    private async attempt(call: Call): Promise<Received> {
        const { response, body, readError, stream } = await this.exchange(call);
        const rawResponse = rawOf(response);
        if (stream !== undefined) {
            return { rawResponse, body, stream };
        }
        if (response.status === 304) {
            // Not Modified: the answer to a conditional request the caller made, such as with If-None-Match.
            return { rawResponse, body };
        }
        const location = response.headers.get("location");
        if (response.status >= 300 && response.status < 400 && location !== null) {
            const message = `HTTP ${response.status}: ${endpoint(call.operation)} is redirected to ${shownLocation(location, response.url || requestUrl(call))}, which the SDK does not follow. Check baseUrl.`;
            throw withResponse(new FishAudioError({ message }), response.status, errorBody(body, response.headers), rawResponse);
        }
        if (!response.ok) {
            const error = statusError(response.status, errorBody(body, response.headers), rawResponse, readError);
            throw answered(call, withResetWait(withEndpoint(error, call.operation)));
        }
        return { rawResponse, body };
    }

    /**
     * Sends one request and reads the whole response, within one timeout. For a
     * stream, a success's body is handed over at the headers instead (`stream`,
     * `undefined` when the response has none), where the timeout ends.
     */
    private async exchange(
        call: Call,
    ): Promise<{ response: Response; body: Received["body"]; readError?: unknown; stream?: ReadableStream<Uint8Array> | undefined }> {
        const { operation, options } = call;
        const caller = options.abortSignal;
        const seconds =
            options.timeoutInSeconds ??
            Math.max(this.options.timeoutInSeconds ?? DEFAULT_TIMEOUT_SECONDS, operation.timeoutInSeconds ?? 0);
        const controller = new AbortController();
        const { signal } = controller;
        let timedOut = false;
        let sending = false;
        /** The response, once its headers have arrived. */
        let received: Response | undefined;
        /** Whether the caller's abortSignal stays linked to the request after this returns. */
        let linked = false;
        throwIfAborted(caller);
        const onAbort = () => controller.abort(caller?.reason);
        // Removed once it has fired, as the link of 0.13.x was.
        caller?.addEventListener("abort", onAbort, { once: true });
        const timer = setTimeout(
            () => {
                timedOut = true;
                controller.abort();
            },
            Math.min(seconds * 1000, MAX_TIMER_MS),
        );
        try {
            const { url, headers } = await untilAborted(signal, () => this.prepare(call));
            sending = true;
            const response = await fetch(url, {
                method: operation.method,
                headers,
                signal,
                // Following one would turn a POST into a GET (301, 302) or send it twice (307, 308).
                redirect: "manual",
                ...(call.body !== undefined ? { body: call.body as BodyInit } : {}),
            });
            call.mayHaveReached = true;
            received = response;
            if (call.stream && response.ok) {
                // A stream can be long, so the timeout ends with the headers, as it always
                // has for audio. The body is handed over as it is: an error while it is
                // read is the runtime's own, as it was in 0.13.x. As there, the listener
                // on the caller's abortSignal stays, so an abort still stops the body.
                linked = true;
                return { response, body: new ArrayBuffer(0), stream: response.body ?? undefined };
            }
            try {
                return { response, body: await readBody(response) };
            } catch (readError) {
                // The status of a failed request is known, so it is reported without its body.
                if (response.ok) {
                    throw readError;
                }
                // A timeout while reading an error's body is still a timeout: the
                // status error carries it as its cause, and is not sent again.
                const late = timedOut
                    ? `did not answer within ${seconds} s`
                    : nodeTimeout(readError) && `${nodeTimeout(readError)} within the limit of Node's fetch`;
                const cause = late
                    ? withCause(new FishAudioTimeoutError(`${endpoint(operation)} ${late}.`), readError)
                    : readError;
                return { response, body: new ArrayBuffer(0), readError: cause };
            }
        } catch (cause) {
            throwIfAborted(caller);
            // A connection that never opened sent nothing. Any other failure after
            // sending may have reached the API, and so may an earlier attempt.
            if (sending && !neverConnected(cause)) {
                call.mayHaveReached = true;
            }
            const check =
                call.mayHaveReached && operation.retry !== "read"
                    ? lostNote(operation.lost, endpoint(operation), call.ownKey === true)
                    : "";
            if (timedOut) {
                throw withCause(
                    new FishAudioTimeoutError(
                        `${endpoint(operation)} did not answer within ${seconds} s. Pass a larger timeoutInSeconds to wait longer.${check}`,
                        received ? rawOf(received) : abortRawResponse,
                    ),
                    cause,
                );
            }
            const nodeLimit = nodeTimeout(cause);
            if (nodeLimit !== undefined) {
                // Not retried, like the SDK's own timeout: a second attempt would wait as long again.
                throw withCause(
                    new FishAudioTimeoutError(
                        `${endpoint(operation)} ${nodeLimit} within the limit of Node's fetch (300 s by default), which timeoutInSeconds cannot raise.${check}`,
                        received ? rawOf(received) : abortRawResponse,
                    ),
                    cause,
                );
            }
            if (sending) {
                throw answered(call, withStandIn(
                    new FishAudioConnectionError(`Connection failed on ${endpoint(operation)}: ${describe(cause)}.${check}`, cause),
                ));
            }
            if (cause instanceof FishAudioError) {
                throw cause.rawResponse ? cause : withStandIn(cause);
            }
            // A header or API key function's own error keeps its message, as in the older calls.
            const message = invalidUrl(cause)
                ? `Could not build ${endpoint(operation)}: ${describe(cause)}. Check baseUrl.`
                : cause instanceof Error
                  ? cause.message
                  : String(cause);
            throw withCause(new FishAudioError({ message, rawResponse: unknownRawResponse }), cause);
        } finally {
            clearTimeout(timer);
            if (!linked) {
                caller?.removeEventListener("abort", onAbort);
            }
        }
    }

    /** The URL and headers of one attempt. A key function runs for each, so it can return a rotated key. */
    private async prepare(call: Call): Promise<{ url: string; headers: Record<string, string> }> {
        const { operation, path, headers: values } = call;
        const baseUrl = call.baseUrl ?? (await resolve(this.options.baseUrl)) ?? (await resolve(this.options.environment));
        // One after another, in order, as the older calls ran them: a header
        // function may read what an earlier one (such as a token refresh) set.
        const resolved: (readonly [string, string | null | undefined])[] = [];
        for (const [name, value] of values) {
            // A key already made or read is sent as it is: its header function does not run again.
            if (name === "idempotency-key" && call.idempotencyKey !== undefined) {
                continue;
            }
            resolved.push([name, await resolve(value)]);
        }

        // Read once, so that an idempotency key never reaches a second host.
        call.baseUrl = baseUrl ?? FishAudioEnvironment.Production;

        const headers: Record<string, string> = {};
        for (const [name, value] of resolved) {
            if (value != null) {
                headers[name] = checkedHeader(name, value);
            }
        }
        if (operation.retry === "idempotency") {
            // Made or read once, then the same on every attempt.
            if (call.idempotencyKey == null) {
                // A key in the caller's headers is the caller's own, as one passed as `idempotencyKey`.
                call.ownKey = headers["idempotency-key"] !== undefined;
                call.idempotencyKey = headers["idempotency-key"] ?? crypto.randomUUID();
            }
            if (call.idempotencyKey.trim() === "") {
                throw new FishAudioError({
                    message: "The idempotency key is empty. Pass a unique one, or leave it out and the SDK makes one.",
                });
            }
            headers["idempotency-key"] = checkedHeader("idempotency-key", call.idempotencyKey);
        }

        let url: string;
        if (relativeUrl(operation, call.baseUrl)) {
            const joined = joinAsText(call.baseUrl, path);
            url = call.query ? `${joined}?${call.query}` : joined;
        } else {
            const joined = joinUrl(call.baseUrl, path);
            joined.search = joinQuery(joined.search.slice(1), call.query);
            url = joined.href;
        }
        // Decided from what this attempt sends, wherever the key came from.
        call.singleUse = singleUse(headers, url);
        return { url, headers: withUserAgent(headers) };
    }

    private authorization(callKey: string | undefined): HeaderValues | undefined {
        const apiKey = callKey ?? this.options.apiKey;
        if (apiKey == null) {
            return undefined;
        }
        return {
            authorization: async () => {
                const key = await resolve(apiKey);
                return key != null ? `Bearer ${key}` : undefined;
            },
        };
    }
}

interface Call {
    readonly operation: Operation;
    readonly options: IdempotentRequestOptions;
    readonly path: string;
    readonly body: string | FormData | ReadableStream | Uint8Array | undefined;
    /** The headers of every attempt, read when the call starts; their functions run for each attempt. */
    readonly headers: Map<string, Supplier<string | null | undefined>>;
    /** The encoded query of every attempt, read when the call starts. */
    readonly query: string;
    idempotencyKey: string | undefined;
    /** Whether the caller passed the idempotency key, as `idempotencyKey` or a header, rather than the SDK making it. */
    ownKey: boolean;
    baseUrl?: string;
    /** The errors of this call's attempts that may lead to another attempt (see `answered`). */
    readonly answered: WeakSet<FishAudioError>;
    /** Whether an attempt so far may have reached the API: it got an answer, or failed after its connection opened. */
    mayHaveReached?: boolean;
    /** Whether a success's body is handed over as a stream (see `HttpClient.stream`). */
    readonly stream: boolean;
    /** Whether the last attempt was authenticated with a single-use token (see `singleUse`). */
    singleUse?: boolean;
}

type Received = Pick<WithBody<unknown>, "rawResponse" | "body"> & { stream?: ReadableStream<Uint8Array> | undefined };

/** A response without its body. */
function rawOf(response: Response): RawResponse {
    return {
        headers: response.headers,
        redirected: response.redirected,
        status: response.status,
        statusText: response.statusText,
        type: response.type,
        url: response.url,
    };
}

/** Method and path for messages, such as `GET /v1/agent/sessions/{session_id}`. */
const endpoint = ({ method, path }: Operation) => `${method} ${path.split(/[?#]/, 1)[0]}`;

/** The base URL with `path` added to its path; a query of the base URL is kept, its fragment dropped. */
function joinUrl(baseUrl: string, path: string): URL {
    const url = new URL(baseUrl);
    const [pathOnly = "", query] = path.split("?", 2);
    url.pathname = url.pathname.replace(/\/+$/, "") + pathOnly;
    url.hash = "";
    if (query !== undefined) {
        url.search = joinQuery(url.search.slice(1), query);
    }
    return url;
}

/**
 * Whether the operation takes a relative base URL, such as "/api/fish" for a
 * same-origin proxy in a browser, and `baseUrl` is one: it does not start with
 * a scheme and `new URL()` refuses it. Every other base URL is built by `joinUrl`.
 */
function relativeUrl({ relativeBaseUrl }: Operation, baseUrl: string): boolean {
    if (!relativeBaseUrl || baseUrl === "" || /^[a-z][a-z\d+\-.]*:/i.test(baseUrl)) {
        return false;
    }
    try {
        new URL(baseUrl);
        return false;
    } catch {
        return true;
    }
}

/**
 * A relative base URL and the path joined as text, as 0.12.0 joined them
 * (`core/url/join`): one slash between them, a trailing slash of the path
 * kept. Nothing is parsed or encoded; fetch resolves the result against the page.
 */
function joinAsText(baseUrl: string, path: string): string {
    const segment = path.replace(/^\//, "").replace(/\/$/, "");
    if (!segment) {
        return baseUrl;
    }
    const joined = baseUrl.endsWith("/") ? baseUrl + segment : `${baseUrl}/${segment}`;
    return path.endsWith("/") && !joined.endsWith("/") ? `${joined}/` : joined;
}

/** Query strings joined as they are, without encoding them again. */
const joinQuery = (...parts: string[]) => parts.filter((part) => part !== "").join("&");

/** The URL a call was sent to, without its query or fragment; `undefined` when it cannot be built. */
function requestUrl(call: Call): string | undefined {
    try {
        const url = joinUrl(call.baseUrl ?? "", call.path.split(/[?#]/, 1)[0]!);
        url.search = "";
        return url.href;
    } catch {
        return undefined;
    }
}

/**
 * Where a redirect points, for an error message: scheme, host and path of an
 * http(s) address, resolved against the request's URL as fetch would; only the
 * scheme of any other address. User and password, the query and the fragment
 * can hold credentials (signed URLs, tokens), and error messages end up in logs.
 */
function shownLocation(location: string, base: string | undefined): string {
    let url: URL;
    try {
        url = new URL(location, base);
    } catch {
        return "an address that is not a URL";
    }
    const shown =
        url.protocol === "http:" || url.protocol === "https:"
            ? `${url.protocol}//${url.host}${url.pathname}`
            : `a ${url.protocol} address`;
    return shown.length > 300 ? `${shown.slice(0, 299)}…` : shown;
}

/** The error for a success status whose body is not what the operation returns. */
function unexpected(operation: Operation, problem: string, rawResponse: RawResponse, body: unknown): FishAudioError {
    const message = `${endpoint(operation)} answered ${rawResponse.status} with ${problem}.`;
    return withResponse(new FishAudioError({ message }), rawResponse.status, body, rawResponse);
}

/**
 * Adds a query value as the older calls encode it (`encodeURIComponent`, so a
 * space is `%20`): a list as the name repeated, a plain object as `name[key]`,
 * `null` and `undefined` not at all.
 */
function appendQuery(pairs: string[], name: string, value: unknown): void {
    if (value == null) {
        return;
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            appendQuery(pairs, name, item);
        }
    } else if (isPlainObject(value)) {
        for (const [key, item] of Object.entries(value)) {
            appendQuery(pairs, `${name}[${key}]`, item);
        }
    } else {
        pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
    }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

async function resolve<T>(value: Supplier<T>): Promise<T> {
    return typeof value === "function" ? (value as () => T | Promise<T>)() : value;
}

/** By lowercase name; a later source replaces an earlier one, and `null` removes it. */
function mergeHeaders(...sources: (HeaderValues | undefined)[]): Map<string, Supplier<string | null | undefined>> {
    const merged = new Map<string, Supplier<string | null | undefined>>();
    for (const [name, value] of sources.flatMap((source) => Object.entries(source ?? {}))) {
        if (value == null) {
            merged.delete(name.toLowerCase());
        } else {
            merged.set(name.toLowerCase(), value);
        }
    }
    return merged;
}

/**
 * `bodyParams` is sent as given. `additionalBodyParameters`, its name in the
 * ElevenLabs SDK, does the same, except as the ElevenLabs SDK does: a GET or HEAD
 * and a call that sends no body ignore it, `null` counts as not given, and a JSON
 * body that is not an object, such as an array, is sent unchanged.
 */
function encodeBody({ method, path, body, form: given, raw, only }: Operation, options: BodyFieldOptions): string | FormData | Uint8Array | undefined {
    // A method with `only` checks its own fields, also when no request is given;
    // the extra body fields are merged in afterwards, unchecked, as for every call.
    const form = only === undefined ? given : checkOnly(`${method} ${path}`, only, { ...given });
    if (body !== undefined && form !== undefined) {
        throw new FishAudioError({ message: "Pass body (sent as JSON) or form (sent as multipart/form-data), not both." });
    }
    if (raw !== undefined) {
        if (body !== undefined || form !== undefined) {
            throw new FishAudioError({ message: "Pass one of body, form, upload and raw." });
        }
        if (options.bodyParams != null || options.additionalBodyParameters != null) {
            // The resource encodes them into its bytes itself, as textToSpeech.convert() does into MessagePack.
            throw new FishAudioError({ message: "Fields cannot be added to a raw body: encode them into its bytes." });
        }
        return raw.data;
    }
    const bodyless = method === "GET" || method === "HEAD";
    const hasBody = body !== undefined || form !== undefined;
    const alias = options.bodyParams == null && !bodyless && hasBody ? options.additionalBodyParameters ?? undefined : undefined;
    const extra = options.bodyParams !== undefined ? options.bodyParams : undefined;
    if (!hasBody && extra === undefined) {
        return undefined;
    }
    if (bodyless) {
        throw new FishAudioError({ message: `A ${method} request has no body. Use queryParams instead.` });
    }
    if (form !== undefined) {
        if (alias === undefined) {
            return encodeForm({ ...form, ...extra });
        }
        checkFormFields(alias);
        return encodeForm({ ...form, ...Object.fromEntries(Object.entries(alias).filter(([, value]) => value != null)) });
    }
    if (alias !== undefined) {
        const isObject = typeof body === "object" && body !== null && !Array.isArray(body);
        return encodeJson(isObject ? { ...body, ...alias } : body);
    }
    return encodeJson(extra === undefined ? body : { ...body, ...extra });
}

/**
 * `JSON.stringify` as before, refusing NaN and Infinity: it writes them as
 * `null`, which the API reads as a value, such as "use the team default". The
 * replacer sees each value as `JSON.stringify` writes it (after `toJSON`) and
 * returns it unchanged, so key order, `toJSON`, `JSON.rawJSON` and getters work
 * as before; a `Number` object is converted once, as `JSON.stringify` would.
 */
function encodeJson(value: unknown): string {
    let root = true;
    return JSON.stringify(value, function (this: unknown, key: string, member: unknown): unknown {
        const holder = root ? undefined : this;
        root = false;
        let number = member;
        if (typeof member === "object" && member !== null && isNumberObject(member)) {
            // `JSON.stringify` writes a Number object as its ToNumber value.
            number = +(member as unknown as number);
            member = number;
        }
        if (typeof number === "number" && !Number.isFinite(number)) {
            const path = holder === undefined ? "" : pathTo(value, holder, key);
            const subject = path === "" ? "The body" : path ?? "A value in the body";
            throw new FishAudioError({
                message: `${subject} is ${String(number)}; a JSON body cannot hold NaN or Infinity. This attempt was not sent.`,
            });
        }
        return member;
    });
}

/** A `Number` object, also from another realm, as `JSON.stringify` tells one: by its internal slot. */
function isNumberObject(value: object): boolean {
    const tag = Object.prototype.toString.call(value);
    if (tag !== "[object Number]" && !(Symbol.toStringTag in value)) {
        return false;
    }
    try {
        Number.prototype.valueOf.call(value);
        return true;
    } catch {
        return false;
    }
}

/** At most this many objects and arrays are searched for the field of a refused number. */
const PATH_SEARCH_LIMIT = 100_000;

/**
 * The path from `root` to `key` of `holder`, found only after a refusal: by own
 * data properties, so no getter or `toJSON` runs again, at most
 * `PATH_SEARCH_LIMIT` objects, each once, in the order `JSON.stringify` writes
 * them. `undefined` when not found, as for a value `toJSON` made.
 */
function pathTo(root: unknown, holder: unknown, key: string): string | undefined {
    const parents = new Map<object, { parent: object; key: string } | null>();
    const work: [unknown, { parent: object; key: string } | null][] = [[root, null]];
    try {
        for (let item = work.pop(); item !== undefined && parents.size < PATH_SEARCH_LIMIT; item = work.pop()) {
            const [node, link] = item;
            if (typeof node !== "object" || node === null || parents.has(node)) {
                continue;
            }
            parents.set(node, link);
            if (node === holder) {
                const steps = [{ parent: node, key }];
                for (let step = link; step !== null; step = parents.get(step.parent) ?? null) {
                    steps.push(step);
                }
                return steps.reduceRight((path, step) => (Array.isArray(step.parent) ? `${path}[${step.key}]` : fieldPath(path, step.key)), "");
            }
            const names = Object.keys(node);
            for (let index = names.length - 1; index >= 0; index--) {
                work.push([Object.getOwnPropertyDescriptor(node, names[index]!)?.value, { parent: node, key: names[index]! }]);
            }
        }
    } catch {
        // A Proxy that throws: the message goes without the field.
    }
    return undefined;
}

/** A key that is not a plain name is quoted, so `["a.b"]` and `a.b` are told apart. */
function fieldPath(parent: string, key: string): string {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        return `${parent}[${JSON.stringify(key)}]`;
    }
    return parent === "" ? key : `${parent}.${key}`;
}

/**
 * The form of an upload, part by part, with the fields of `additionalBodyParameters`
 * (or `bodyParams`) each replacing every part of its name, added at the end, as
 * the older calls did. They are checked before any file is read.
 */
async function encodeUploadBody(operation: Operation, options: BodyFieldOptions): Promise<FormData> {
    if (operation.body !== undefined || operation.form !== undefined || operation.raw !== undefined) {
        throw new FishAudioError({ message: "Pass one of body, form, upload and raw." });
    }
    const extra = options.bodyParams ?? options.additionalBodyParameters ?? undefined;
    if (extra !== undefined) {
        checkFormFields(extra);
    }
    const data = await encodeUpload(operation.upload ?? []);
    if (extra !== undefined) {
        setFormFields(data, extra);
    }
    return data;
}

/**
 * The query of an operation: with `queryFields`, only those names of `query`,
 * in the caller's order (`undefined` and `null` give none, as a spread does).
 * Read inside the call, so a getter that throws rejects its promise.
 */
function queryOf({ query, queryFields }: Operation): object | undefined {
    if (queryFields === undefined) {
        return query;
    }
    const given: Record<string, unknown> = { ...query };
    return Object.fromEntries(Object.entries(given).filter(([name]) => queryFields.includes(name)));
}

/** The method that passes `Operation.only`, and where its refused fields belong instead, by operation, for the message. */
const ONLY_CALLS: Readonly<Record<string, readonly [string, string]>> = {
    "POST /v1/agent/knowledge-sources": ["createFromUrl", "to upload a file use create"],
};

/**
 * The fields of a form whose method passes `only`, as the call gives them
 * (`{}` when it gives no request): throws when a required field is missing or
 * blank, a refused field is given, or any field is a file, before any attempt.
 * The form is built from what is left: the fields the call gives, without the
 * refused ones. The extra body fields are not checked: as on every other call,
 * a caller who overrides fields owns the result.
 */
function checkOnly(operation: string, only: FormOnly, fields: Record<string, unknown>): Record<string, unknown> {
    const [name, instead] = Object.prototype.hasOwnProperty.call(ONLY_CALLS, operation)
        ? (ONLY_CALLS[operation] as readonly [string, string])
        : ["This call", ""];
    const advice = instead === "" ? "" : `; ${instead}`;
    for (const field of only.require ?? []) {
        const value = Object.prototype.hasOwnProperty.call(fields, field) ? fields[field] : undefined;
        if (value == null || (typeof value === "string" && value.trim() === "")) {
            throw new FishAudioError({ message: `${field} is required and cannot be blank` });
        }
    }
    for (const field of only.refuse ?? []) {
        if (fields[field] !== undefined) {
            throw new FishAudioError({ message: `${name} takes no ${field}${advice}` });
        }
    }
    for (const [field, value] of Object.entries(fields)) {
        if (value instanceof Blob || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
            throw new FishAudioError({ message: `${name} takes no file in ${field}${advice}` });
        }
    }
    const refused = new Set(only.refuse ?? []);
    return Object.fromEntries(Object.entries(fields).filter(([field]) => !refused.has(field)));
}

function encodeForm(fields: Record<string, unknown>): FormData {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) {
        appendFormField(data, name, value);
    }
    return data;
}

const decode = (body: ArrayBuffer) => new TextDecoder().decode(body);

/**
 * The whole body, in an `ArrayBuffer` of its own: JSON and error bodies are
 * decoded from it, and `client.request()` gives it as it is (audio, for
 * example). Where the response has a web body stream it is read from that
 * and copied chunk by chunk, not with `response.arrayBuffer()`: the `fetch` of
 * Node.js 22.3.0 gives from that 8192 bytes of other memory for some
 * responses (a 201 of `POST /model`), while the stream holds the right
 * bytes. A fetch without body streams (React Native, whatwg-fetch and other
 * polyfills, older Safari) has `body` undefined: there `arrayBuffer()` is
 * the only way, and gives the bytes, or none for a 204.
 */
async function readBody(response: Response): Promise<ArrayBuffer> {
    const body: unknown = response.body;
    // Only a web stream that nobody has read from; anything else (no stream, a
    // Node.js stream from a fetch such as node-fetch, a body already used) is
    // read by the response itself, with its own limits and errors.
    if (response.bodyUsed || typeof (body as ReadableStream<Uint8Array> | null | undefined)?.getReader !== "function") {
        return response.arrayBuffer();
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    try {
        for (let read = await reader.read(); !read.done; read = await reader.read()) {
            chunks.push(read.value);
            length += read.value.byteLength;
        }
    } finally {
        // An error while reading has already ended the stream; this frees it either way.
        reader.releaseLock();
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes.buffer;
}

/** `undefined` when the text is not JSON. */
function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

/**
 * An error's body as the older calls read it: JSON when it is labelled JSON or
 * not labelled, and parses; otherwise the text (`""` when empty, but
 * `undefined` for an empty body labelled JSON or not labelled).
 */
function errorBody(body: ArrayBuffer, headers: Headers): unknown {
    const text = decode(body);
    const type = headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
    const json = type === "" || type === "application/json" || type === "text/json" || type.endsWith("+json");
    if (!json) {
        return text;
    }
    if (text === "") {
        return undefined;
    }
    const data = parseJson(text);
    return data === undefined ? text : data;
}

/** Whether `fetch` or `new URL()` refused the URL itself. */
function invalidUrl(error: unknown): boolean {
    return error instanceof TypeError && (error as { code?: unknown }).code === "ERR_INVALID_URL";
}

/**
 * A status error whose body gave no reason, only the status phrase, also
 * names the call: `HTTP 404: Not Found on GET /model`. Such an answer comes
 * from something other than the API (a wrong `baseUrl`, a proxy), and the
 * method and path say what was asked of it. A reason from the API is left as
 * it is. Only the message changes; the class and fields stay.
 */
function withEndpoint<E extends FishAudioError>(error: E, operation: Operation): E {
    if (!hasBodyReason(error.body)) {
        error.message = `${error.message} on ${shownEndpoint(operation)}`;
    }
    return error;
}

/**
 * `endpoint` for a status message, which stays one bounded line: a path the
 * caller gave `client.request()` may hold control characters or be long.
 */
function shownEndpoint(operation: Operation): string {
    const text = endpoint(operation).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
    const chars = [...text];
    return chars.length <= ENDPOINT_LIMIT ? text : `${chars.slice(0, ENDPOINT_LIMIT - 1).join("")}…`;
}

/** The most characters of the call named in a status message. */
const ENDPOINT_LIMIT = 200;

/**
 * Marks an error of one of this call's attempts that the API answered with a
 * status, or whose connection failed after it opened: the only errors that can
 * lead to another attempt. They are kept per call, so an error raised while
 * preparing a request, such as one a header function throws (also an error of
 * another call it made), ends the call, whatever its `statusCode`.
 */
function answered<E extends FishAudioError>(call: Call, error: E): E {
    call.answered.add(error);
    return error;
}

/** How long to wait before sending again, in milliseconds; `undefined` when it must not be sent again. */
function retryDelay(error: unknown, call: Call, retries: number): number | undefined {
    const { retry } = call.operation;
    if (!(error instanceof FishAudioError) || !call.answered.has(error)) {
        return undefined;
    }
    if (call.singleUse) {
        // The first attempt spent the token, also when it then failed: another
        // would only get 401 `ephemeral_token_already_used` and hide this error.
        return undefined;
    }
    if (error.cause instanceof FishAudioTimeoutError) {
        // The response came, but its body did not within the timeout.
        return undefined;
    }
    const { statusCode: status = 0, reason, retryAfter } = error;
    const retryable =
        (error instanceof FishAudioConnectionError && retry !== "status") ||
        status === 408 ||
        status === 429 ||
        status >= 500 ||
        (retry === "idempotency" && status === 409 && reason === "idempotency_key_conflict");
    if (!retryable) {
        return undefined;
    }
    // The older writes wait as they always did: for the Retry-After header, else
    // X-RateLimit-Reset. A retry_after in the body is only reported on the error.
    const wait =
        retry === "status"
            ? (retryAfterSeconds(error.rawResponse?.headers?.get("retry-after")) ?? rateLimitReset(error))
            : (retryAfter ?? rateLimitReset(error));
    if (wait !== undefined) {
        return wait <= MAX_RETRY_AFTER_SECONDS ? wait * 1000 : undefined;
    }
    return 500 * 2 ** Math.min(retries, 4) * (1 - Math.random() / 4);
}

/** The prefix of the API's single-use ephemeral tokens, minted with `client.auth.tokens.create()`. */
const SINGLE_USE_PREFIX = "ek-fish-";

/**
 * Whether a request is authenticated with a single-use `ek-fish-` token, read as
 * the API reads its credential: the `api-key` header when it is not empty, else
 * the `Authorization` bearer; or a `token` query parameter. Values are trimmed,
 * as `fetch` sends them. The API spends such a token on its first request,
 * before it checks limits or forwards it, so a request that then fails with
 * 408, 429 or 5xx, or whose connection breaks, cannot be sent again with it.
 * The SDK does not send it again, whatever `maxRetries` says.
 */
function singleUse(headers: Record<string, string>, url: string): boolean {
    const apiKey = headers["api-key"]?.trim();
    const bearer = /^bearer\s+(.*)$/is.exec(headers["authorization"]?.trim() ?? "")?.[1];
    let tokens: string[] = [];
    try {
        tokens = new URL(url, "http://localhost").searchParams.getAll("token");
    } catch {
        // A URL fetch cannot parse is refused before anything is sent.
    }
    return [apiKey || bearer, ...tokens].some((value) => value?.trim().startsWith(SINGLE_USE_PREFIX) === true);
}

/**
 * Puts the wait of `X-RateLimit-Reset` on the error as `retryAfter`, in whole
 * seconds rounded up, when the response has no `Retry-After`.
 */
function withResetWait(error: FishAudioError): FishAudioError {
    if (error.retryAfter === undefined) {
        const seconds = rateLimitReset(error);
        if (seconds !== undefined) {
            Object.assign(error, { retryAfter: Math.ceil(seconds) });
        }
    }
    return error;
}

/**
 * Seconds until the time in `X-RateLimit-Reset` (Unix seconds), which a proxy
 * may send instead of `Retry-After`; `undefined` when it is missing or past.
 */
function rateLimitReset(error: FishAudioError): number | undefined {
    const value = error.rawResponse?.headers?.get("x-ratelimit-reset");
    const reset = value != null && /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
    const seconds = reset - Date.now() / 1000;
    return seconds > 0 ? seconds : undefined;
}

/** Waits, or throws as soon as the signal aborts. */
export async function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
    throwIfAborted(signal);
    await new Promise<void>((done) => {
        const finish = () => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", finish);
            done();
        };
        const timer = setTimeout(finish, ms);
        signal?.addEventListener("abort", finish);
    });
    throwIfAborted(signal);
}

/** Listens before it starts the work, which may itself abort the signal. */
function untilAborted<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    return new Promise<T>((done, fail) => {
        signal.addEventListener("abort", () => fail(signal.reason), { once: true });
        work().then(done, fail);
    });
}

function throwIfAborted(signal: AbortSignal | undefined): void {
    if (signal?.aborted) {
        const error = new FishAudioError({ message: "The user aborted a request", rawResponse: abortRawResponse });
        throw withCause(error, signal.reason);
    }
}

/**
 * Errors without a response carry the stand-in `rawResponse` of the older calls
 * and of the ElevenLabs SDK (status 499 for an abort or a timeout, 0 for any
 * other failure), so that code reading `error.rawResponse.status` keeps working.
 */
function withStandIn<E extends FishAudioError>(error: E): E {
    return Object.assign(error, { rawResponse: unknownRawResponse });
}

function withCause<E extends Error>(error: E, cause: unknown): E {
    error.cause = cause;
    return error;
}

/** Codes of a connection that failed before it opened, so nothing of the request was sent. */
const NOT_CONNECTED = new Set([
    "ECONNREFUSED",
    "ENOTFOUND",
    "EAI_AGAIN",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "UND_ERR_CONNECT_TIMEOUT",
]);

function causeCode(error: unknown): unknown {
    return error instanceof Error ? (error.cause as { code?: unknown } | undefined)?.code : undefined;
}

/**
 * Whether `fetch` failed before its connection opened. With several addresses
 * (Node's `autoSelectFamily`), the cause is an `AggregateError` of one error per address.
 */
function neverConnected(error: unknown): boolean {
    if (refusedByFetch(error)) {
        return true;
    }
    const cause = error instanceof Error ? error.cause : undefined;
    const errors = cause instanceof AggregateError ? cause.errors : [cause];
    return errors.length > 0 && errors.every((e) => notConnected(e as { code?: unknown; message?: unknown } | undefined));
}

/**
 * A connection that was not made, or whose TLS handshake failed, before anything
 * of the request was written. Node gives a handshake that the other side ends the
 * code ECONNRESET with this message on Node 20, 22 and 24; an ECONNRESET with
 * another message may come after the request was written, so it keeps the note.
 */
function notConnected(error: { code?: unknown; message?: unknown } | undefined): boolean {
    if (notConnectedCode(error?.code)) {
        return true;
    }
    return (
        error?.code === "ECONNRESET" &&
        typeof error.message === "string" &&
        error.message.includes("before secure TLS connection was established")
    );
}

/** A code of a connection that was not made, or whose TLS certificate check failed before anything was sent. */
function notConnectedCode(code: unknown): boolean {
    return typeof code === "string" && (NOT_CONNECTED.has(code) || TLS_CERTIFICATE.test(code) || TLS_HANDSHAKE.has(code));
}

/**
 * OpenSSL's reasons (as Node's `ERR_SSL_` codes) that only a TLS handshake gives:
 * the version could not be agreed, or the other side sent the handshake_failure
 * or protocol_version alert, which TLS sends only during the handshake. Every
 * other SSL code keeps the note: it may come after the request was written.
 */
const TLS_HANDSHAKE = new Set([
    "ERR_SSL_WRONG_VERSION_NUMBER",
    "ERR_SSL_UNSUPPORTED_PROTOCOL",
    "ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION",
    "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE",
    "ERR_SSL_NO_PROTOCOLS_AVAILABLE",
]);

/** Node's codes for a certificate the TLS handshake refused. */
const TLS_CERTIFICATE = /^(CERT_|ERR_TLS_CERT|DEPTH_ZERO_SELF_SIGNED_CERT$|SELF_SIGNED_CERT_IN_CHAIN$|UNABLE_TO_)/;

/**
 * Whether `fetch` refused the request itself, before any connection: a TypeError
 * other than "fetch failed" (such as credentials in the URL), or "fetch failed"
 * for an unknown scheme or a port it does not allow.
 */
function refusedByFetch(error: unknown): boolean {
    if (!(error instanceof TypeError)) {
        return false;
    }
    if (error.message !== "fetch failed") {
        return true;
    }
    const cause = error.cause as { message?: unknown; code?: unknown } | undefined;
    return cause?.code === undefined && (cause?.message === "unknown scheme" || cause?.message === "bad port");
}

/** What was missing when a limit of Node's fetch itself ended the request; `undefined` for another failure. */
function nodeTimeout(error: unknown): string | undefined {
    switch (causeCode(error)) {
        case "UND_ERR_HEADERS_TIMEOUT":
            return "sent no response headers";
        case "UND_ERR_BODY_TIMEOUT":
            return "sent no more of its response";
        default:
            return undefined;
    }
}

/** `fetch` says only "fetch failed"; what went wrong is in its cause. */
function describe(error: unknown): string {
    if (!(error instanceof Error)) {
        return withoutUserInfo(String(error));
    }
    const inner = error.cause instanceof Error ? error.cause.message || (error.cause as { code?: string }).code : undefined;
    return withoutUserInfo(inner ? `${error.message} (${inner})` : error.message);
}

/** A URL's user and password (`https://user:secret@host`) shown as `***`: error messages end up in logs. */
function withoutUserInfo(text: string): string {
    return text.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/?#@]*@/gi, "$1***@");
}

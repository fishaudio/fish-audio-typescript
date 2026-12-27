import * as environments from "../environments.js";
import { handleRejectionsLater, mergeHeaders } from "../core/headers.js";
import { Supplier } from "../core/index.js";
import * as errors from "../errors/index.js";
import { TextToSpeechWebSocket } from "./websocket/TextToSpeechWebSocketClient.js";
import { Voices } from "../api/resources/voices/Client.js";
import { SpeechToTextWebSocket } from "./websocket/SpeechToTextWebSocketClient.js";
import { Auth } from "../auth/Auth.js";
import { INSPECT, inspected, printable, unlisted } from "../http/credentials.js";
import { NO_KEY, readsEnvironment } from "../http/keyAdvice.js";
import { DuplexClient } from "./websocket/DuplexClient.js";
import { User } from "../api/resources/user/Client.js";
import { Agents } from "../agents/Agents.js";
import { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise, WithBody } from "../http/response.js";
import type { RetryableRequestOptions } from "../http/types.js";

export declare namespace FishAudioClient {
    export interface Options {
        environment?: Supplier<environments.FishAudioEnvironment | string> | undefined;
        /** Specify a custom URL to connect the client to. */
        baseUrl?: Supplier<string> | undefined;
        /** Override the Authorization header */
        apiKey?: Supplier<string | undefined>;
        /** Additional headers to include in requests. */
        headers?: Record<string, string | Supplier<string | null | undefined> | null | undefined> | undefined;
        /**
         * The timeout of one attempt of every HTTP call, in seconds; for the audio of `textToSpeech.convert()`, `streamWithTimestamps()` and
         * `convertWithTimestamps()`, until the response headers arrive (an error response's body is still read within it). Defaults to 240. A few slow operations wait longer. A call's own `timeoutInSeconds` wins.
         */
        timeoutInSeconds?: number | undefined;
        /**
         * How many times an HTTP call is sent again after a failure that allows it (see the guide). Defaults to 2. A call's own `maxRetries` wins. Writes of
         * `client.agents` (except `calls.create()`) and `client.request()` with a method other than GET are never sent again.
         * Nor is any call made with a one-time `ek-fish-` token: its first attempt spends the token, also when it fails.
         */
        maxRetries?: number | undefined;
    }

    export interface RequestOptions {
        /** The maximum time to wait for a response in seconds. */
        timeoutInSeconds?: number | undefined;
        /** The number of times to retry the request. Defaults to 2. */
        maxRetries?: number | undefined;
        /** A hook to abort the request. */
        abortSignal?: AbortSignal | undefined;
        /** Override the Authorization header */
        apiKey?: string | undefined;
        /** Additional query string parameters to include in the request. */
        queryParams?: Record<string, unknown> | undefined;
        /** Additional headers to include in the request. */
        headers?: Record<string, string | Supplier<string | null | undefined> | null | undefined> | undefined;
        /**
         * Top-level fields to add to the request body, each replacing a field of its name. Named as in the
         * ElevenLabs SDK. A call that sends no body, and a GET or HEAD, ignores it; so does `null`. Only `client.agents`, `client.auth` and `client.request()` also
         * take `bodyParams`, the SDK's own name for it.
         */
        additionalBodyParameters?: Record<string, unknown> | undefined;
    }
}

export class FishAudioClient {
    protected readonly _options: FishAudioClient.Options;
    protected _textToSpeech: TextToSpeechWebSocket | undefined;
    protected _voices: Voices | undefined;
    protected _speechToText: SpeechToTextWebSocket | undefined;
    protected _user: User | undefined;
    protected _http: HttpClient | undefined;
    protected _agents: Agents | undefined;
    protected _auth: Auth | undefined;
    protected _duplex: DuplexClient | undefined;

    constructor(_options: FishAudioClient.Options = {}) {
        handleRejectionsLater(_options.headers, _options.apiKey);
        const given = _options.apiKey;
        const apiKey = given ?? process.env.FISH_API_KEY;
        // A blank FISH_API_KEY, such as an empty line in a .env file, is no key.
        if (apiKey == null || (given == null && typeof apiKey === "string" && apiKey.trim() === "")) {
            throw new errors.FishAudioError({ message: NO_KEY });
        }
        // A key from FISH_API_KEY goes into the client's copy only, not into the caller's
        // object, where printing the caller's options would show it. An inherited key is
        // copied too, as the assignment to the caller's object used to make it its own.
        const options = given == null || !Object.hasOwn(_options, "apiKey") ? { ..._options, apiKey } : { ..._options };
        // A getter can give a new promise on each read: neither read may go unhandled.
        handleRejectionsLater(undefined, given);
        handleRejectionsLater(undefined, options.apiKey);
        this._options = {
            ...options,
            // User-Agent is added to every request and handshake by withUserAgent();
            // a User-Agent in these headers is appended to it.
            headers: mergeHeaders(typeof apiKey === "string" ? { Authorization: `Bearer ${apiKey}` } : {}, _options?.headers),
        };
        readsEnvironment(this._options);
        unlisted(this, "_options");
    }

    /** Printed without the API key or headers: the class and where it sends. */
    [INSPECT](_depth: number, _options: unknown, inspect: (value: unknown) => string): string {
        return inspected(this, this._options, inspect);
    }

    /** What `JSON.stringify` gives: where it sends, without the API key or headers. */
    toJSON(): Record<string, string> {
        return printable(this._options);
    }

    public get textToSpeech(): TextToSpeechWebSocket {
        return (this._textToSpeech ??= new TextToSpeechWebSocket(this._options));
    }

    public get voices(): Voices {
        return (this._voices ??= new Voices(this._options));
    }

    public get speechToText(): SpeechToTextWebSocket {
        return (this._speechToText ??= new SpeechToTextWebSocket(this._options));
    }

    public get user(): User {
        return (this._user ??= new User(this._options));
    }

    public get agents(): Agents {
        return (this._agents ??= new Agents(this.http));
    }

    /** One-time tokens for browser, mobile and desktop clients that must not hold your API key. */
    public get auth(): Auth {
        return (this._auth ??= new Auth(this._options));
    }

    /** The Duplex API: the voice layer of a voice agent whose LLM and tools you run. Node.js only. */
    public get duplex(): DuplexClient {
        return (this._duplex ??= new DuplexClient(this._options));
    }

    /**
     * Sends a request to an API operation that has no method in this SDK yet,
     * with the client's key, headers and errors. `await` it for a JSON response.
     * For any other, such as audio, `withRawResponse()` gives the `body` as
     * an `ArrayBuffer`. A GET is sent again as `client.agents` does it; any other method is
     * sent once.
     *
     * @example
     *     const result = await client.request("GET", "/v1/new/endpoint", { query: { page_size: 10 } });
     *     const { body } = await client.request("GET", "/v1/new/audio").withRawResponse();
     */
    public request<T = unknown>(
        method: string,
        path: string,
        request: {
            query?: Record<string, unknown> | undefined;
            /** Sent as JSON. */
            body?: object | undefined;
            /** Sent as `multipart/form-data`; a file is a `File`. */
            form?: Record<string, unknown> | undefined;
        } = {},
        options?: RetryableRequestOptions,
    ): ResponsePromise<T, WithBody<T>> {
        const verb = method.toUpperCase();
        const { query, body, form } = request;
        return this.http.requestAny<T>(
            // Its own note, also for a path that a call of `client.agents` has.
            { method: verb, path, query, body, form, retry: verb === "GET" ? "read" : "never", lost: { kind: "other" } },
            options,
        );
    }

    private get http(): HttpClient {
        return (this._http ??= new HttpClient(this._options));
    }
}

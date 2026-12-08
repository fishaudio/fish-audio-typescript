import * as environments from "../environments.js";
import { handleRejectionsLater, mergeHeaders } from "../core/headers.js";
import { Supplier } from "../core/index.js";
import * as errors from "../errors/index.js";
import { TextToSpeechWebSocket } from "./websocket/TextToSpeechWebSocketClient.js";
import { Voices } from "../api/resources/voices/Client.js";
import { SpeechToTextWebSocket } from "./websocket/SpeechToTextWebSocketClient.js";
import { User } from "../api/resources/user/Client.js";
import { Agents } from "../agents/Agents.js";
import { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise } from "../http/response.js";
import type { RetryableRequestOptions } from "../http/types.js";

export declare namespace FishAudioClient {
    export interface Options {
        environment?: Supplier<environments.FishAudioEnvironment | string>;
        /** Specify a custom URL to connect the client to. */
        baseUrl?: Supplier<string>;
        /** Override the Authorization header */
        apiKey?: Supplier<string | undefined>;
        /** Additional headers to include in requests. */
        headers?: Record<string, string | Supplier<string | null | undefined> | null | undefined>;
    }

    export interface RequestOptions {
        /** The maximum time to wait for a response in seconds. */
        timeoutInSeconds?: number;
        /** The number of times to retry the request. Defaults to 2. */
        maxRetries?: number;
        /** A hook to abort the request. */
        abortSignal?: AbortSignal;
        /** Override the Authorization header */
        apiKey?: string | undefined;
        /** Additional query string parameters to include in the request. */
        queryParams?: Record<string, unknown>;
        /** Additional headers to include in the request. */
        headers?: Record<string, string | Supplier<string | null | undefined> | null | undefined>;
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

    constructor(_options: FishAudioClient.Options = {}) {
        handleRejectionsLater(_options.headers, _options.apiKey);
        const apiKey = _options.apiKey ?? process.env.FISH_API_KEY;
        if (apiKey == null) {
            throw new errors.FishAudioError({
                message: "Please pass in your FishAudio API Key or export FISH_API_KEY in your environment.",
            });
        }
        _options.apiKey = apiKey;
        this._options = {
            ..._options,
            // User-Agent is added to every request and handshake by withUserAgent();
            // a User-Agent in these headers is appended to it.
            headers: mergeHeaders(
                typeof _options?.apiKey === "string" ? { Authorization: `Bearer ${_options.apiKey}` } : {},
                _options?.headers,
            ),
        };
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

    /**
     * Sends a request to an API operation that has no method in this SDK yet,
     * with the client's key, headers and errors. The response must be JSON or
     * empty (204). A GET is sent again as `client.agents` does it; any other
     * method is sent once.
     *
     * @example
     *     const templates = await client.request("GET", "/v1/agent/templates", { query: { page_size: 10 } });
     */
    public request<T = unknown>(
        method: string,
        path: string,
        request: {
            query?: Record<string, unknown>;
            /** Sent as JSON. */
            body?: object;
            /** Sent as `multipart/form-data`; a file is a `File`. */
            form?: Record<string, unknown>;
        } = {},
        options?: RetryableRequestOptions,
    ): ResponsePromise<T> {
        const verb = method.toUpperCase();
        const { query, body, form } = request;
        return this.http.request<T>(
            { method: verb, path, query, body, form, retry: verb === "GET" ? "read" : "never" },
            options,
        );
    }

    private get http(): HttpClient {
        return (this._http ??= new HttpClient(this._options));
    }
}

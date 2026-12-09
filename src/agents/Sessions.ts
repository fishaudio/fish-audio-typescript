// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class Sessions {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List your team's sessions, newest first. Filter by agent, status,
     * conversation status, end reason, rejection reason, caller number, SIP
     * Call-ID, end user ID, call_sid, or creation time. Paginate with `cursor`
     * (recommended; follow `next_cursor` while `has_more` is true) or with
     * `page` for offset pagination with a `total` count. The two are mutually
     * exclusive.
     */
    list(
        request: types.SessionsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.AgentSessionSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/sessions",
                query: request,
                retry: "read",
            },
            "sessions",
            options,
        );
    }

    /**
     * Start a conversation session with an agent and receive a join token for the
     * session transport (currently LiveKit WebRTC). Authenticate with an API key to
     * start sessions with any agent in your team; without credentials only agents
     * published as public are reachable, and when the agent restricts origins the
     * request `Origin` must match its allowed origins.
     *
     * This call only issues the join token. The conversation starts when a client
     * (the web SDK or the widget) joins with it, so create a session when a user
     * starts a call, one per call. A session that no client joins before
     * `expires_at` ends as `failed`.
     *
     * `language` (and `overrides.language`) accepts `en`, `ja`, `zh`, `ko`, `es`,
     * `fr`, `de`, `pt`, `it`, `nl`; anything else is 422. Omit it to use the agent's configured
     * speaking language.
     *
     * `overrides.asr.model` picks the speech recognition model for this session,
     * nested like the agent config's `asr` section and with the same values as
     * `asr.model`. It needs an API key.
     *
     * `overrides.llm.fallback` replaces the agent's `llm.fallback` for this
     * session, with the same shape and rules; each `custom` model needs its
     * `api_key`. It needs an API key and `llm.fallback` in the agent's
     * `overrides_allowed`.
     *
     * When every concurrent line of your team is in use the answer is 429 with
     * `code: concurrency_limit_exceeded`, a `retry_after` in seconds and a
     * `Retry-After` header. The limit of a pay as you go team grows with its
     * total top-ups, and burst admits sessions above it.
     */
    create(
        request: types.AgentSessionCreatePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentSessionToken> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/sessions",
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Fetch one session's full detail: status, timing, and the conversation
     * timeline (transcript turns interleaved with tool calls, in order). Add
     * `include=turns` for each turn's latency; it is not returned by default.
     */
    get(
        sessionId: string,
        request: types.SessionsGetParams = {},
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.AgentSession> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/sessions/{session_id}",
                pathParams: { session_id: sessionId },
                query: request,
                retry: "read",
            },
            options,
        );
    }

    /**
     * Hang up a live session: the agent disconnects and the call terminates. The
     * session record, transcript, and recording are retained and stay readable.
     */
    end(sessionId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/sessions/{session_id}/end",
                pathParams: { session_id: sessionId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

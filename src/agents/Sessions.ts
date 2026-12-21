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
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["agent_id", "status", "end_reason", "rejection_reason", "conversation_status", "direction", "caller_number", "sip_call_id", "end_user_id", "call_sid", "campaign_id", "created_after", "created_before", "cursor", "page", "include_total", "page_size"].includes(name))),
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
     *
     * When the session has no voice it can speak the answer is 422 with
     * `code: voice_unavailable`: the agent's voice was deleted from the Voice
     * Library or taken down since it was saved, or `overrides.voice_id` names a
     * voice the agent's workspace cannot use. Select another voice.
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
                sensitive: [["token"]],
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
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["include"].includes(name))),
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

    /**
     * Issue short-lived, hidden, subscribe-only LiveKit credentials to monitor an
     * active phone or web session in real time. The observer cannot publish audio
     * or data and is hidden from the caller and agent. Returns 409 if the session
     * is not currently active.
     */
    listen(
        sessionId: string,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentSessionListenToken> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/sessions/{session_id}/listen",
                pathParams: { session_id: sessionId },
                retry: "never",
                sensitive: [["token"]],
            },
            options,
        );
    }

    /**
     * Return time-limited download URLs for the session's audio recording, one
     * per speaker track (agent and user are recorded separately).
     */
    getRecording(
        sessionId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.AgentSessionRecording> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/sessions/{session_id}/recording",
                pathParams: { session_id: sessionId },
                retry: "read",
                sensitive: [["tracks", "*", "url"], ["transfers", "*", "tracks", "*", "url"]],
            },
            options,
        );
    }

    /**
     * Run the session's post-call analysis again when the first run did not give
     * you a usable result. There is no request body.
     *
     * Only an analysis that ended in `error` or `skipped`, one that finished on a
     * transcript that was still incomplete, or one that is stuck can be rerun. An
     * analysis is stuck when it has been `queued` for more than 5 minutes, or
     * `running` for more than 15 minutes (its processing lease has expired). Any
     * other analysis returns 409. A session whose content has been deleted under the data
     * retention policy returns 410. A session with no analysis record returns
     * 404 with `Analysis not found`.
     *
     * The rerun uses the analysis settings that were pinned when the session
     * started, so changing the agent's analysis settings afterwards does not
     * change what a rerun produces. An analysis that completed on a full
     * transcript is rejected with 409.
     *
     * The call returns 201 with the analysis as it stands right after it was
     * queued: `status` is usually `queued` and the results are empty. The run
     * finishes in the background, so poll `GET /v1/agent/sessions/{session_id}`
     * and read its `analysis` for the outcome. A finished rerun sends the
     * `call.analyzed` webhook again.
     *
     * Each team can make 30 of these calls per minute; the 31st within the same
     * minute returns 429 and the count starts again the next minute.
     */
    rerunAnalysis(
        sessionId: string,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentSessionAnalysisResult> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/sessions/{session_id}/analysis/rerun",
                pathParams: { session_id: sessionId },
                retry: "never",
            },
            options,
        );
    }

    /**
     * Delete sessions of your team together with their transcript, recording
     * and post-call analysis. Send between 1 and 100 session IDs: one ID deletes
     * one session, several delete a batch. Deletion cannot be undone.
     *
     * The call returns 200 with one result per ID, in `results`. Each result
     * carries an `outcome`: `deleted` (also for a session deleted earlier),
     * `not_found` (your team has no session with this ID), `in_progress` (the
     * call, or the work that follows it, is still running: end the session
     * first or try again shortly) or `failed` (the session was left unchanged,
     * try again). One session that cannot be deleted does not stop the others.
     *
     * A deleted session stays in `GET /v1/agent/sessions` and in its `total`.
     * The list and `GET /v1/agent/sessions/{session_id}` return it with
     * `conversation_status` `deleted` and `deleted_at` set. It keeps
     * `session_id`, `agent_id`, `agent_name`, `status`, `source`, `direction`,
     * `created_at` and `campaign`, and every other field is null or empty. Its recording
     * and an analysis rerun answer 410. A list filter on a field the deleted
     * session no longer shows (`conversation_status`, `end_reason`,
     * `rejection_reason`, `caller_number`, `end_user_id`, `sip_call_id`,
     * `call_sid`) does not match it. Billing and usage records are kept:
     * deleting a session does not change what the call cost.
     */
    delete(
        request: types.AgentSessionDeletePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentSessionDeleteResult> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/sessions/delete",
                body: request,
                retry: "never",
            },
            options,
        );
    }
}

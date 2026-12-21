// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class DataRetention {
    constructor(private readonly _client: HttpClient) {}

    /**
     * Read how long this agent's session content (transcripts, recordings,
     * analysis and caller details) is kept, along with the team policy that
     * bounds it.
     *
     * `hours` is the agent's own setting (`null` follows the team default, `0`
     * deletes content right after each call). `effective_hours` is the duration
     * applied to new sessions after clamping against the team policy (`null`
     * means content is kept indefinitely). Call duration and billing records are
     * always kept.
     *
     * Requires an API key with the `agents:read` scope (or a classic key).
     */
    get(
        agentId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.AgentDataRetention> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/data-retention",
                pathParams: { agent_id: agentId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Set how long this agent's session content is kept, in integer hours. Pass
     * `0` to delete content right after each call (once post-call processing
     * finishes), or `null` to reset the agent to the team default. Values outside
     * `[policy.min_hours, policy.max_hours]` are rejected with 422.
     *
     * Data retention is an agent-level compliance setting and is not versioned:
     * changes apply to new sessions immediately and do not move on publish or
     * rollback. Shortening the period also shortens the agent's existing unpurged
     * sessions (reported in `rescheduled_sessions`) and cannot be undone.
     * Lengthening the period or resetting to indefinite only applies to new
     * sessions.
     *
     * Requires an API key with the `agents:write` scope (or a classic key)
     * created by an active team owner or admin. Calls made with a key whose
     * creator is not currently an active owner or admin of the team return 403.
     */
    update(
        agentId: string,
        request: types.AgentDataRetentionUpdatePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentDataRetentionUpdateResult> {
        return this._client.request(
            {
                method: "PUT",
                path: "/v1/agent/agents/{agent_id}/data-retention",
                pathParams: { agent_id: agentId },
                body: request,
                retry: "never",
            },
            options,
        );
    }
}

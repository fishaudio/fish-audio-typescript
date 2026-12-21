// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class Tools {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List your team's tools, newest first. Filter with `agent_id` to see one
     * agent's attached tools. Paginate with `cursor` (follow `next_cursor` while
     * `has_more` is true) or with `page` for offset pagination with a `total`
     * count — the two are mutually exclusive.
     */
    list(
        request: types.ToolsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.AgentToolSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/tools",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["search", "agent_id", "cursor", "page", "include_total", "page_size"].includes(name))),
                retry: "read",
            },
            "tools",
            options,
        );
    }

    /**
     * Create a workspace tool. `tool_type: webhook` calls your HTTP endpoint
     * during conversations; `tool_type: client` is executed by your own frontend
     * through the SDK (no URL). Describe the call with `parameters` (a JSON
     * Schema object, checked at call time under `parameter_mode: strict`) or
     * the older `arguments` list (every argument a required string, unchecked).
     * Attach it to agents via the agent config's `tools.tool_ids`. Credential
     * headers (authorization_bearer / authorization_basic, and custom headers
     * whose name looks like a credential, such as `X-Api-Key` or
     * `X-Webhook-Token`) are write-only and
     * read back as `has_secret`.
     *
     * Only what `body_template`, `url` and `headers` reference is sent to the
     * endpoint. A non-GET tool with no `body_template` sends no body, so its
     * parameters are lost unless the URL or headers use them; the response then
     * lists them under `warnings` (as do Get Tool and Update Tool). The tool is
     * still saved.
     */
    create(
        request: types.AgentToolCreatePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTool> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/tools",
                body: request,
                retry: "never",
                sensitive: [["headers", "*", "value"]],
            },
            options,
        );
    }

    /**
     * Fetch one tool's full definition. Credential header values are never
     * returned — each credential header (including a custom header whose name
     * looks like a credential) reports `has_secret` instead.
     */
    get(toolId: string, options?: RetryableRequestOptions): ResponsePromise<types.AgentTool> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/tools/{tool_id}",
                pathParams: { tool_id: toolId },
                retry: "read",
                sensitive: [["headers", "*", "value"]],
            },
            options,
        );
    }

    /**
     * Patch tool fields; omitted fields keep their value (null is rejected —
     * send an empty string to clear a text field). `headers` replaces the header
     * list wholesale, and a header left out is deleted. To change one header,
     * take the `headers` that Get Tool returned, change that one and send the
     * whole list back: write-only headers (credentials) come back with
     * `value: null`, and sending that null keeps the stored value, matched by
     * name (case-insensitive) and kind. To replace a credential give its new
     * value; to clear it send an empty string. Sending null for a header with
     * no stored value of that name and kind returns 422, as does null on a
     * header that is not write-only. Attached agents' drafts pick up the change
     * immediately; published versions stay frozen until re-published, except
     * for credential values: a new authorization_bearer / authorization_basic
     * value reaches published versions at their next session, as long as the
     * header keeps its name and kind. Calls already in progress keep the value
     * they started with.
     */
    update(
        toolId: string,
        request: types.AgentToolUpdatePayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTool> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/tools/{tool_id}",
                pathParams: { tool_id: toolId },
                body: request,
                retry: "never",
                sensitive: [["headers", "*", "value"]],
            },
            options,
        );
    }

    /**
     * Delete a tool. Returns 409 while any agent's draft configuration still
     * references it — check `GET /v1/agent/tools/{tool_id}/agents` and detach it
     * via the agent config first, so a delete can never silently change agent
     * behavior.
     */
    delete(toolId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/tools/{tool_id}",
                pathParams: { tool_id: toolId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /**
     * Call a webhook tool's endpoint once, the way an agent would during a
     * conversation: the stored method, URL, headers (credentials included),
     * body template and request signing are applied to `arguments`, and the
     * response comes back in the result. `name` placeholders in the URL are
     * filled in from `arguments` too, with each value URI-encoded as in
     * JavaScript's `encodeURIComponent`; a placeholder with no value becomes
     * empty. The URL is checked again after that, so a host that is not allowed
     * returns 400. **This is a real request to your
     * endpoint and can have side effects**, such as creating a record.
     *
     * The body is optional; leaving it out is the same as sending `{}`. Unknown
     * request fields return 422. Client tools have no server-side request and
     * return 400, as does a URL or host that is not allowed or a header that does
     * not render to a valid value.
     *
     * A failure to reach your endpoint is not an HTTP error: the call returns
     * 200 and `error` says what went wrong.
     *
     * Each team can make 30 of these calls per minute; the 31st within the same
     * minute returns 429 and the count starts again the next minute.
     */
    test(
        toolId: string,
        request: types.ToolsTestParams = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentToolTestResult> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/tools/{tool_id}/test",
                pathParams: { tool_id: toolId },
                body: request,
                retry: "never",
                timeoutInSeconds: 330,
                sensitive: [["response_headers", "*"]],
            },
            options,
        );
    }

    /** Stop signing this tool's requests and delete its secrets. */
    deleteSigningSecret(
        toolId: string,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentWebhookToolSigningStatus> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/tools/{tool_id}/signing-secret",
                pathParams: { tool_id: toolId },
                retry: "never",
            },
            options,
        );
    }

    /**
     * Turn on request signing for a webhook tool, or replace its secret. The
     * response returns the new secret once. The replaced secret keeps signing
     * next to the new one for `previous_secret_expires_in_seconds` (default 24
     * hours), so you can deploy the new secret without dropping a request.
     * Returns 409 while a previous secret is still active: revoke it first.
     * The change reaches every agent using the tool at its next session,
     * published versions included.
     *
     * Signed requests carry `X-Fish-Webhook-Signature: t=<unix>,v1=<hex>`, the
     * same header and scheme as post-call webhooks. Each `v1` is the hex
     * HMAC-SHA256 of `{t}.{body}` with one secret, where `body` is the exact
     * request body (empty for GET). Check every `v1` entry: during a rotation
     * window there are two, the new secret's first. Reject a request whose `t`
     * is more than 5 minutes off your clock.
     */
    rotateSigningSecret(
        toolId: string,
        request: types.AgentWebhookToolSigningSecretRotatePayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentToolSigningSecret> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/tools/{tool_id}/signing-secret/rotate",
                pathParams: { tool_id: toolId },
                body: request,
                retry: "never",
                sensitive: [["secret"]],
            },
            options,
        );
    }

    /**
     * End a rotation window now. Only the current secret signs from the next
     * session on.
     */
    deletePreviousSigningSecret(
        toolId: string,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentWebhookToolSigningStatus> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/tools/{tool_id}/signing-secret/previous",
                pathParams: { tool_id: toolId },
                retry: "never",
            },
            options,
        );
    }

    /**
     * Every agent whose draft configuration references this tool — the
     * pre-flight check before a delete. Published versions keep executing their
     * frozen tool snapshot, so only draft references block deletion.
     */
    listAgents(
        toolId: string,
        options?: RetryableRequestOptions,
    ): PagePromise<types.DependentAgent> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/tools/{tool_id}/agents",
                pathParams: { tool_id: toolId },
                retry: "read",
            },
            "agents",
            options,
        );
    }
}

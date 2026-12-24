// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class IntegrationsConnections {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List your team's integration connections across all workspaces, newest
     * first. Each connection says which workspace it lives in and which agents
     * have it attached (`used_by`, counted within the connection's own
     * workspace). Credentials are never returned. Filter with `provider_key`.
     * Paginate with `cursor` (follow `next_cursor` while `has_more` is true) or
     * with `page` for offset pagination with a `total` count — the two are
     * mutually exclusive.
     */
    list(
        request: types.IntegrationsConnectionsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.IntegrationConnection> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/integration-connections",
                query: request,
                queryFields: ["provider_key", "cursor", "page", "include_total", "page_size"],
                retry: "read",
            },
            "connections",
            options,
        );
    }

    /**
     * Connect a provider with a token you paste: Cal.com or Calendly. Fish checks
     * the token with the provider first, read-only, and stores it encrypted only
     * if the check passes. The connection is created in `workspace_id`, or in the
     * default workspace of the API key's owner when you leave it out, and comes
     * back without the token. A `workspace_id` that is not one of your team's
     * returns 404.
     *
     * Only providers that take a token can be created here: Cal.com and
     * Calendly. Google Calendar connects through OAuth; connect it in the
     * dashboard (asking for it here returns 422 with reason `oauth_provider`).
     * A `provider_key` Fish does not know also returns 422, as does a token the
     * provider refuses: the response carries `reason` (for example
     * `not_connected` or `missing_scope`) and a `message` you can show.
     *
     * Each team can make 30 of these calls per minute; the 31st within the same
     * minute returns 429 and the count starts again the next minute.
     */
    create(
        request: types.IntegrationConnectionCreate,
        options?: RequestOptions,
    ): ResponsePromise<types.IntegrationConnection> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/integration-connections",
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Fetch one integration connection of your team: its status, the account it
     * belongs to, its settings and the agents that have it attached. Credentials
     * are never returned.
     */
    get(
        connectionId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.IntegrationConnection> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/integration-connections/{connection_id}",
                pathParams: { connection_id: connectionId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Rename a connection or change its settings. Leave a field out to keep its
     * value; sending `null` is a 422. `settings` is merged into the stored
     * settings key by key rather than replacing them. A setting the provider
     * knows is checked: a value of the wrong kind or out of range is a 422. A
     * setting key the provider does not know is not rejected; it is stored as
     * sent and has no effect on the connection's tools. Renaming also updates
     * the connection name shown in the draft config of every agent that has it
     * attached; published versions keep the name they were published with. Works
     * on any of your team's connections, including Google Calendar ones
     * connected in the dashboard.
     */
    update(
        connectionId: string,
        request: types.IntegrationConnectionUpdate = {},
        options?: RequestOptions,
    ): ResponsePromise<types.IntegrationConnection> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/integration-connections/{connection_id}",
                pathParams: { connection_id: connectionId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Delete a connection. It is refused with 409 while any agent's draft config
     * still has it attached; detach it from those agents first (the 409 names
     * them). A connection that only a published version still uses can be
     * deleted, but calls on that version can no longer use its tools, and
     * rolling back to it is refused with 409. The provider token is not revoked
     * for connections created with a pasted token; revoke it at the provider.
     * Deleting is permanent.
     */
    delete(connectionId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/integration-connections/{connection_id}",
                pathParams: { connection_id: connectionId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /**
     * Attach a connection to an agent, or change the settings of an attachment
     * the agent already has. The agent must be in the connection's workspace,
     * otherwise it is a 404 "Agent not found".
     *
     * A new attachment starts from defaults for the fields you leave out: the
     * provider's default tools enabled, `confirm_before_write` true and
     * `pre_tool_speech` `{"mode": "auto"}`. For an existing attachment only the
     * fields you send change; `settings` is merged into the stored settings.
     * Send `{}` to attach with all defaults. A null value is rejected (omit the
     * field to keep it), and so are unknown tool names and
     * `pre_tool_speech.mode: "static"`.
     *
     * This writes the agent's draft, like the config PATCH: calls use the
     * attachment after you publish the agent. The draft's `config_hash` changes,
     * so a publish that still sends the earlier `expected_config_hash` gets a
     * 409. Read what an agent has attached from `tools.integrations` in its
     * config.
     */
    attach(
        connectionId: string,
        agentId: string,
        request: types.IntegrationAttachPayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentIntegrationAttachment> {
        return this._client.request(
            {
                method: "PUT",
                path: "/v1/agent/integration-connections/{connection_id}/agents/{agent_id}",
                pathParams: { connection_id: connectionId, agent_id: agentId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Remove a connection from an agent's draft. It is a 404 when the agent does
     * not have the connection attached ("Integration is not attached to this
     * agent"), or when the agent is not in the connection's workspace.
     *
     * This writes the agent's draft: published versions keep the attachment until
     * you publish again. The draft's `config_hash` changes, so a publish that
     * still sends the earlier `expected_config_hash` gets a 409.
     */
    detach(connectionId: string, agentId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/integration-connections/{connection_id}/agents/{agent_id}",
                pathParams: { connection_id: connectionId, agent_id: agentId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /**
     * Swap the token of a Cal.com or Calendly connection in place. The
     * connection keeps its id and stays attached to its agents. Fish checks the
     * new token with the provider first, read-only: it must belong to the same
     * provider account, otherwise the call returns 422 with reason
     * `account_mismatch` and the old token stays. A Google Calendar connection
     * has no token to replace: it returns 422 with reason `oauth_connection`;
     * reconnect it in the dashboard. A connection of another team returns 404.
     *
     * Each team can make 30 of these calls per minute; the 31st within the same
     * minute returns 429 and the count starts again the next minute.
     */
    updateCredentials(
        connectionId: string,
        request: types.IntegrationCredentialReplacePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.IntegrationConnection> {
        return this._client.request(
            {
                method: "PUT",
                path: "/v1/agent/integration-connections/{connection_id}/credentials",
                pathParams: { connection_id: connectionId },
                body: request,
                retry: "never",
            },
            options,
        );
    }
}

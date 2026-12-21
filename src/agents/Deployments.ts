// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class Deployments {
    constructor(private readonly _client: HttpClient) {}

    /**
     * Every change of the agent's live version, newest first: each publish that
     * created a version and each rollback. Use it to see what was live when,
     * and who or what moved it (`source`: `console`, `api`, or `unknown` for
     * changes from before deployments were recorded).
     *
     * Paginate with `cursor` (from `next_cursor`) or `page`; the two are mutually
     * exclusive.
     */
    list(
        agentId: string,
        request: types.DeploymentsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.AgentDeployment> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/deployments",
                pathParams: { agent_id: agentId },
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["cursor", "page", "include_total", "page_size"].includes(name))),
                retry: "read",
            },
            "deployments",
            options,
        );
    }
}

// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class TestsTools {
    constructor(private readonly _client: HttpClient) {}

    /**
     * The tools a test can reference for this agent, exactly what a
     * conversation on its draft offers. Use these ids in a test's tool mocks,
     * assertions and `referenced_tool`, including integration tools such as
     * `google_calendar:create_event` and the system tools the agent has turned
     * on, such as `_end_call`. A system tool can be checked but never mocked.
     */
    list(agentId: string, options?: RetryableRequestOptions): PagePromise<types.AgentTestTool> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/test-tools",
                pathParams: { agent_id: agentId },
                retry: "read",
            },
            "tools",
            options,
        );
    }
}

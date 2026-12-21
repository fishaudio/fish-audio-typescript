// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import { TestsBatches } from "./custom/TestsBatches.js";
import { TestsFolders } from "./TestsFolders.js";
import { TestsRuns } from "./TestsRuns.js";
import { TestsSettings } from "./TestsSettings.js";
import { TestsTools } from "./TestsTools.js";
import type * as types from "./types.js";

export class Tests {
    readonly settings: TestsSettings;
    readonly folders: TestsFolders;
    readonly batches: TestsBatches;
    readonly tools: TestsTools;
    readonly runs: TestsRuns;

    constructor(private readonly _client: HttpClient) {
        this.settings = new TestsSettings(_client);
        this.folders = new TestsFolders(_client);
        this.batches = new TestsBatches(_client);
        this.tools = new TestsTools(_client);
        this.runs = new TestsRuns(_client);
    }

    /**
     * List your team's tests, newest first. Filter with `agent_id` to see the
     * tests attached to one agent, and with `folder_id` to see the tests in one
     * test folder. Tests outside any folder have a null `folder_id`. Paginate
     * with `cursor` (follow `next_cursor` while `has_more` is true) or with
     * `page` for offset pagination with a `total` count. The two are mutually
     * exclusive.
     */
    list(
        request: types.TestsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.AgentTestSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/tests",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["search", "agent_id", "folder_id", "test_type", "cursor", "page", "include_total", "page_size"].includes(name))),
                retry: "read",
            },
            "tests",
            options,
        );
    }

    /**
     * Create a test: `next_reply` judges the agent's next reply against an
     * expectation, `tool` checks the tool the agent calls next, and `simulation`
     * lets a simulated user hold a whole conversation that is scored against
     * success conditions. Pass `agent_ids` to attach the test right away.
     * `channel` sets the channel a `next_reply` or `tool` test plays.
     *
     * The body of `GET /v1/agent/tests/{test_id}` posts back as is, so tests can
     * be exported and imported. Tool references use your workspace's tool ids
     * (list them with `GET /v1/agent/agents/{agent_id}/test-tools`), so an export
     * imports cleanly within the same team and needs its tool ids remapped
     * elsewhere. System tools go by their tool name, the same in every team.
     * `folder_id` puts the test in a test folder of the workspace it is created
     * in. An id that is no folder there, as in an export from another team, is
     * ignored and the test is created outside any folder.
     */
    create(
        request: types.AgentTestCreatePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTest> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/tests",
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Fetch one test's full definition. The body is also the export format: post
     * it to `POST /v1/agent/tests` to create a copy.
     */
    get(testId: string, options?: RetryableRequestOptions): ResponsePromise<types.AgentTest> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/tests/{test_id}",
                pathParams: { test_id: testId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Patch test fields. Omitted fields keep their value and null is rejected,
     * except `referenced_tool: null`, which turns a `tool` test into a check that
     * the agent calls no tool at all, and `folder_id: null`, which takes the
     * test out of its folder. A request that only sends `folder_id` moves the
     * test and leaves its `updated_at`. Attach and detach agents with
     * `PUT` and `DELETE /v1/agent/agents/{agent_id}/tests/{test_id}`.
     */
    update(
        testId: string,
        request: types.AgentTestUpdatePayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTest> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/tests/{test_id}",
                pathParams: { test_id: testId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /** Delete a test and detach it from every agent. Its past runs stay readable. */
    delete(testId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/tests/{test_id}",
                pathParams: { test_id: testId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /**
     * Attach a test to an agent so the agent's test runs include it. Attaching
     * an attached test does nothing. The agent and the test must be in the same
     * workspace.
     */
    attach(agentId: string, testId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "PUT",
                path: "/v1/agent/agents/{agent_id}/tests/{test_id}",
                pathParams: { agent_id: agentId, test_id: testId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /**
     * Detach a test from an agent. The test itself stays in your library.
     * Detaching a test that is not attached does nothing.
     */
    detach(agentId: string, testId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/agents/{agent_id}/tests/{test_id}",
                pathParams: { agent_id: agentId, test_id: testId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

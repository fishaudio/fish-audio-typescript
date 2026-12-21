// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class TestsRuns {
    constructor(private readonly _client: HttpClient) {}

    /**
     * Your team's test runs, newest first, filtered by agent, test, batch,
     * status or test type. `status` takes one value, so `status=error` lists
     * the runs that ended in an error and leaves out the `cancelled` ones. Items
     * leave out the conversation and the judge's output. Fetch one run with `GET /v1/agent/test-runs/{run_id}` for those.
     * Paginate with `cursor` (follow `next_cursor` while `has_more` is true) or
     * with `page` for offset pagination with a `total` count. The two are
     * mutually exclusive.
     */
    list(
        request: types.TestsRunsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.AgentTestRunSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/test-runs",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["agent_id", "test_id", "batch_id", "status", "test_type", "cursor", "page", "include_total", "page_size"].includes(name))),
                retry: "read",
            },
            "runs",
            options,
        );
    }

    /**
     * Fetch one test run. Runs start `queued` and end `passed`, `failed`,
     * `error` or `cancelled`. A simulation run takes minutes, so poll until it
     * finishes. A `cancelled` run never started because its batch was cancelled
     * first. It has no `started_at`, its `finished_at` is the time of the
     * cancel, and it is not billed.
     */
    get(runId: string, options?: RetryableRequestOptions): ResponsePromise<types.AgentTestRun> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/test-runs/{run_id}",
                pathParams: { run_id: runId },
                retry: "read",
            },
            options,
        );
    }
}

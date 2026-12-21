// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class TestsBatches {
    constructor(private readonly _client: HttpClient) {}

    /**
     * The agent's test batches, newest first, with their counts by run status.
     * Batches are ordered by their newest run. Two batches whose runs were
     * created at the same time can come in either order of their `created_at`,
     * which is the time of a batch's first run. Paginate with `cursor`,
     * following `next_cursor` while `has_more` is true.
     */
    list(
        agentId: string,
        request: types.TestsBatchesListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.AgentTestBatchSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/test-batches",
                pathParams: { agent_id: agentId },
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["cursor", "page_size"].includes(name))),
                retry: "read",
            },
            "batches",
            options,
        );
    }

    /**
     * Start a batch that runs the agent's attached tests against its current
     * draft, one run per test and repeat. Say which tests with one of `all`,
     * `test_ids` and `folder_id`. `all` set to `true` runs every attached test,
     * `test_ids` runs the listed tests, and `folder_id` runs the attached tests
     * of one test folder. A request that names none of the three still runs
     * every attached test. That form is deprecated, send `all` set to `true`
     * instead. Which tests run is settled when the batch starts. A simulation
     * test repeats
     * `simulation.repeat_count` times, and a `repeat_count` in the body repeats
     * every selected test that many times instead. A batch starts at most 1000
     * runs. Runs are queued and finish in the background, simulations take
     * minutes. Poll
     * `GET /v1/agent/agents/{agent_id}/test-batches/{batch_id}?include_runs=false`
     * until `completed` is true, then gate on the batch's counts. To require
     * every run to pass, compare `passed` with `run_count`, or require `failed`,
     * `errors` and `cancelled` all to be 0. A gate on `pass_rate`, which leaves
     * out runs without a verdict, should also require `cancelled` to be 0. Stop
     * a batch with
     * `POST /v1/agent/agents/{agent_id}/test-batches/{batch_id}/cancel`.
     * A `name` in the body names the batch in the run history, and
     * `PATCH /v1/agent/agents/{agent_id}/test-batches/{batch_id}` changes it
     * later.
     *
     * Each run that ends `passed` or `failed` is billed a platform fee per
     * agent reply plus the LLM tokens it used. A `next_reply` or `tool` run is
     * one reply, with the tokens of the agent and, on `next_reply`, of the
     * judge. A simulation run bills every agent reply, with the tokens of the
     * agent, the simulated user and the judge. `error` and `cancelled` runs are
     * not billed. A batch returns 402 when the team has no available Agent
     * credit and does not have an active, unsuspended contract or an Agent
     * overdraft exemption. A `folder_id` that is not a folder, or that holds no
     * test attached to the agent, is a 400.
     */
    create(
        agentId: string,
        request: types.TestsBatchesCreateParams = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTestBatch> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/agents/{agent_id}/tests/run",
                pathParams: { agent_id: agentId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * One batch with its counts by run status and, unless `include_runs=false`,
     * its runs in full. `status` is `running` until every run has finished, then
     * `completed`. `run_count - queued - running` runs have finished so far.
     * Once it is completed, list the runs that did not pass with
     * `GET /v1/agent/test-runs?batch_id=<batch_id>` and `status=failed`,
     * `status=error` or `status=cancelled`.
     */
    get(
        agentId: string,
        batchId: string,
        request: types.TestsBatchesGetParams = {},
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.AgentTestBatch> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/test-batches/{batch_id}",
                pathParams: { agent_id: agentId, batch_id: batchId },
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["include_runs"].includes(name))),
                retry: "read",
            },
            options,
        );
    }

    /**
     * Name a batch, rename it, or remove its name with `name` set to null. The
     * name is what the run history shows for the batch. Two batches can have the
     * same name. A batch can be renamed while it runs and after it has
     * completed, and a rename changes no run, no count and no charge. The answer
     * is the batch with its current counts and an empty `runs`.
     */
    update(
        agentId: string,
        batchId: string,
        request: types.AgentTestBatchUpdatePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTestBatch> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/agents/{agent_id}/test-batches/{batch_id}",
                pathParams: { agent_id: agentId, batch_id: batchId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Cancel the runs of a batch that have not started. Send no body. Runs in
     * status `queued` end as `cancelled`, with the time of the cancel as their
     * `finished_at`, and are not billed. Runs in progress are not interrupted.
     * They finish with their result and are billed, and the batch turns
     * `completed` once they have. The answer is the batch with its counts after
     * the cancel and an empty `runs`. Cancelling a batch that has completed, or
     * that has no queued run left, changes nothing and answers 200.
     *
     * Cancelled runs are counted in the batch's `cancelled`, not in `errors`,
     * so a gate on a batch's counts has to look at `cancelled` as well. A
     * batch that was cancelled before anything failed has `failed` and
     * `errors` both 0.
     */
    cancel(
        agentId: string,
        batchId: string,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTestBatch> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/agents/{agent_id}/test-batches/{batch_id}/cancel",
                pathParams: { agent_id: agentId, batch_id: batchId },
                retry: "never",
            },
            options,
        );
    }
}

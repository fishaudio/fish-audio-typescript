import { FishAudioError } from "../../errors/FishAudioError.js";
import { FishAudioTimeoutError } from "../../errors/FishAudioTimeoutError.js";
import { sleep } from "../../http/HttpClient.js";
import type { RetryableRequestOptions } from "../../http/types.js";
import { TestsBatches as GeneratedTestsBatches } from "../TestsBatches.js";
import type { AgentTestBatch } from "../types.js";

const POLL_MS = 3000;
const DEFAULT_WAIT_SECONDS = 1800;

export class TestsBatches extends GeneratedTestsBatches {
    /**
     * Waits until every run of a batch has finished, and returns the batch with
     * its runs. A failed test does not throw: check `failed`, `errors` and
     * `cancelled`.
     *
     * @param options - `timeoutInSeconds` is for the whole wait here, 1800 by
     *     default. When it passes, the call throws a `FishAudioTimeoutError` and
     *     the batch goes on running. A request under way is not cut short.
     *
     * @example
     *     const { batch_id } = await client.agents.tests.batches.create(agentId, { all: true });
     *     const batch = await client.agents.tests.batches.wait(agentId, batch_id);
     *     console.log(`${batch.passed} of ${batch.run_count} passed`);
     */
    async wait(agentId: string, batchId: string, options: RetryableRequestOptions = {}): Promise<AgentTestBatch> {
        const seconds = options.timeoutInSeconds ?? DEFAULT_WAIT_SECONDS;
        if (Number.isNaN(seconds)) {
            throw new FishAudioError({ message: "timeoutInSeconds is NaN, which is not a time limit." });
        }
        const deadline = Date.now() + seconds * 1000;
        const requestOptions = { ...options, timeoutInSeconds: undefined };
        while (true) {
            const { completed } = await this.get(agentId, batchId, { include_runs: false }, requestOptions);
            if (completed) {
                const batch = await this.get(agentId, batchId, {}, requestOptions);
                // The second read can be older than the first.
                if (batch.completed) {
                    return batch;
                }
            }
            const remaining = deadline - Date.now();
            if (remaining <= 0) {
                throw new FishAudioTimeoutError(
                    `Test batch ${batchId} did not finish within ${seconds} s. It goes on running; call wait() again to keep waiting.`,
                );
            }
            await sleep(Math.min(POLL_MS, remaining), options.abortSignal);
        }
    }
}

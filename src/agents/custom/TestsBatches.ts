import { FishAudioTimeoutError } from "../../errors/FishAudioTimeoutError.js";
import { sleep } from "../../http/HttpClient.js";
import type { RetryableRequestOptions } from "../../http/types.js";
import { TestsBatches as GeneratedTestsBatches } from "../TestsBatches.js";
import type { AgentTestBatch } from "../types.js";

const POLL_SECONDS = 3;
const DEFAULT_WAIT_SECONDS = 1800;
const REQUEST_SECONDS = 240;

export class TestsBatches extends GeneratedTestsBatches {
    /**
     * Waits until every run of a batch has finished, and returns the batch with
     * its runs. A failed test does not throw: check `failed`, `errors` and
     * `cancelled`.
     *
     * @param options - `timeoutInSeconds` is for the whole wait here, 1800 by
     *     default. When it passes, the call throws a `FishAudioTimeoutError` and
     *     the batch goes on running.
     *
     * @example
     *     const { batch_id } = await client.agents.tests.batches.create(agentId, { all: true });
     *     const batch = await client.agents.tests.batches.wait(agentId, batch_id);
     *     console.log(`${batch.passed} of ${batch.run_count} passed`);
     */
    async wait(agentId: string, batchId: string, options: RetryableRequestOptions = {}): Promise<AgentTestBatch> {
        const seconds = options.timeoutInSeconds ?? DEFAULT_WAIT_SECONDS;
        const deadline = Date.now() + seconds * 1000;
        while (true) {
            const remaining = (deadline - Date.now()) / 1000;
            const poll = { ...options, timeoutInSeconds: Math.min(remaining, REQUEST_SECONDS) };
            const { completed } = await this.get(agentId, batchId, { include_runs: false }, poll);
            if (completed) {
                return this.get(agentId, batchId, {}, { ...options, timeoutInSeconds: REQUEST_SECONDS });
            }
            if (Date.now() + POLL_SECONDS * 1000 >= deadline) {
                throw new FishAudioTimeoutError(
                    `Test batch ${batchId} did not finish within ${seconds} s. It goes on running; call wait() again to keep waiting.`,
                );
            }
            await sleep(POLL_SECONDS * 1000, options.abortSignal);
        }
    }
}

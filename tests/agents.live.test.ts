/// <reference types="node" />
// Agent data retention and a web page knowledge source against the real API,
// run only with FISH_LIVE_TESTS=1 and FISH_API_KEY set. Each test deletes what
// it made, also when an assertion fails. Not billed.
import { describe, expect, it } from "vitest";
import { BadRequestError, FishAudioClient, UnprocessableEntityError } from "../src/index.js";

const live = process.env.FISH_LIVE_TESTS === "1" && !!process.env.FISH_API_KEY;

describe.skipIf(!live)("agents live", () => {
    it("reads and sets an agent's data retention", { timeout: 30_000 }, async () => {
        const client = new FishAudioClient({ apiKey: process.env.FISH_API_KEY });
        const { agent_id } = await client.agents.create({ name: "sdk live test: data retention" });
        try {
            const retention = await client.agents.dataRetention.get(agent_id);
            expect(retention.agent_id).toBe(agent_id);
            expect(retention.hours).toBeNull();
            const { min_hours, max_hours } = retention.policy;

            // A new agent has no sessions, so nothing is shortened.
            const updated = await client.agents.dataRetention.update(agent_id, { hours: min_hours });
            expect(updated.hours).toBe(min_hours);
            expect(updated.rescheduled_sessions).toBe(0);

            await expect(client.agents.dataRetention.update(agent_id, { hours: max_hours + 1 })).rejects.toBeInstanceOf(
                UnprocessableEntityError,
            );
            expect((await client.agents.dataRetention.update(agent_id, { hours: null })).hours).toBeNull();
        } finally {
            await client.agents.delete(agent_id);
        }
    });

    it("imports a web page and reads it again", { timeout: 30_000 }, async () => {
        const client = new FishAudioClient({ apiKey: process.env.FISH_API_KEY });
        const sources = client.agents.knowledge.sources;
        const source = await sources.createFromUrl({ url: "https://example.com" });
        try {
            expect(source.source_url).toBe("https://example.com");
            expect(source.refresh_frequency).toBe("off");
            const refreshed = await sources.refresh(source.knowledge_source_id);
            expect(refreshed.last_fetched_at).toBeTruthy();
            expect(refreshed.last_fetched_at).not.toBe(source.last_fetched_at);
        } finally {
            await sources.delete(source.knowledge_source_id);
        }

        const file = await sources.create({ source: new File(["Open 9-5"], "hours.md") });
        try {
            await expect(sources.refresh(file.knowledge_source_id)).rejects.toBeInstanceOf(BadRequestError);
        } finally {
            await sources.delete(file.knowledge_source_id);
        }
    });
});

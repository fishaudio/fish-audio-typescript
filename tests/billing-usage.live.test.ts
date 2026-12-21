/// <reference types="node" />
// One week of the test team's billing usage from the real API (a read, no cost), run
// only with FISH_LIVE_TESTS=1 and FISH_API_KEY, a key with billing:read, set.
import { describe, expect, it } from "vitest";
import { FishAudioClient } from "../src/index.js";

const live = process.env.FISH_LIVE_TESTS === "1" && !!process.env.FISH_API_KEY;

describe.skipIf(!live)("billing usage live", () => {
    it("reads a week rolled up per product", { timeout: 30_000 }, async () => {
        const client = new FishAudioClient({ apiKey: process.env.FISH_API_KEY });
        const usage = await client.user.getBillingUsage({ from: "2026-12-10", to: "2026-12-16", group_by: "product" });
        expect([usage.from, usage.to, usage.currency]).toEqual(["2026-12-10", "2026-12-16", "USD"]);
        expect(usage.days.map((day) => day.date)[0]).toBe("2026-12-10");
        expect(usage.days).toHaveLength(7);
        for (const item of usage.days.flatMap((day) => day.items)) {
            expect(item.sku).toBeNull();
            expect(typeof item.cost_usd).toBe("string");
        }
    });
});

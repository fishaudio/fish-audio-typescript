/// <reference types="node" />
// One week of the test team's billing usage from the real API (a read, no cost), run
// only with FISH_LIVE_TESTS=1 and FISH_API_KEY, a key with billing:read, set.
import { describe, expect, it } from "vitest";
import { FishAudioClient } from "../src/index.js";

const live = process.env.FISH_LIVE_TESTS === "1" && !!process.env.FISH_API_KEY;

describe.skipIf(!live)("billing usage live", () => {
    it("reads a week rolled up per product", { timeout: 30_000 }, async () => {
        const client = new FishAudioClient({ apiKey: process.env.FISH_API_KEY });
        // The last 7 completed UTC days: the API reads at most 730 days back.
        const now = Date.now(); // once, so the two dates cannot straddle midnight
        const day = (back: number): string => new Date(now - back * 86_400_000).toISOString().slice(0, 10);
        const [from, to] = [day(7), day(1)];
        const usage = await client.user.getBillingUsage({ from, to, group_by: "product" });
        expect([usage.from, usage.to, usage.currency]).toEqual([from, to, "USD"]);
        expect(usage.days?.map((d) => d.date)[0]).toBe(from);
        expect(usage.days).toHaveLength(7);
        for (const item of (usage.days ?? []).flatMap((d) => d.items ?? [])) {
            expect(item.sku ?? null).toBeNull();
            expect(typeof item.cost_usd).toBe("string");
        }
    });
});

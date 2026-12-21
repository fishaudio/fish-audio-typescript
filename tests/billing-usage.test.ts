/// <reference types="node" />
import { afterEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, ForbiddenError, ServerError, type BillingUsage } from "../src/index.js";

// The shape of a live response (2026-12-20): an unavailable day, a legacy day with
// no funding breakdown, and a ledger day with a product roll-up item.
const report: BillingUsage = {
    schema_version: "1",
    team_id: "team_1",
    from: "2026-12-14",
    to: "2026-12-16",
    timezone: "UTC",
    invoice_timezone: "UTC",
    currency: "USD",
    amount_unit: "dollars",
    pricing_basis: { discounts: "after_discounts", credits: "broken_out", invoice_authoritative: true, description: "d" },
    as_of: "2026-12-16T23:10:00Z",
    summary: { cost_usd: "12.038940266667", covered_by_credits_usd: null, paid_from_balance_usd: null, overage_usd: null, net_of_credits_usd: null },
    days: [
        {
            date: "2026-12-14", available: false, source: null, is_partial: false, last_changed_at: null,
            cost_usd: null, covered_by_credits_usd: null, paid_from_balance_usd: null, overage_usd: null, net_of_credits_usd: null, items: [],
        },
        {
            date: "2026-12-15", available: true, source: "legacy_stats", is_partial: false, last_changed_at: "2026-12-16T00:31:04Z",
            cost_usd: "0.0144", covered_by_credits_usd: null, paid_from_balance_usd: null, overage_usd: null, net_of_credits_usd: null,
            items: [{
                product: "asr", model: "transcribe-1", category: null, sku: "asr:transcribe-1", unit: "seconds", pricing: "metered",
                quantity: "144", cost_usd: "0.0144", covered_by_credits_usd: null, paid_from_balance_usd: null, overage_usd: null, net_of_credits_usd: null,
            }],
        },
        {
            date: "2026-12-16", available: true, source: "ledger", is_partial: true, last_changed_at: "2026-12-16T23:10:00Z",
            cost_usd: "12.024540266667", covered_by_credits_usd: "0.58822475", paid_from_balance_usd: "11.436315516667", overage_usd: "0", net_of_credits_usd: "11.436315516667",
            items: [{
                product: "tts", model: null, category: null, sku: null, unit: "bytes", pricing: "included_free",
                quantity: "1518", cost_usd: "0", covered_by_credits_usd: "0", paid_from_balance_usd: "0", overage_usd: "0", net_of_credits_usd: "0",
            }, {
                product: "tts", model: null, category: null, sku: null, unit: "bytes", pricing: "metered",
                quantity: "80166935.123456789012345678", cost_usd: "12.024540266667", covered_by_credits_usd: "0.58822475", paid_from_balance_usd: "11.436315516667",
                overage_usd: "0", net_of_credits_usd: "11.436315516667",
            }],
        },
    ],
};

const fetchMock = vi.fn<typeof fetch>();
const client = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.test" });

function stub(body: unknown = report): void {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
}

const sentUrl = (): URL => new URL(String(fetchMock.mock.calls[0]![0]));

afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

describe("user.getBillingUsage", () => {
    it("sends a GET with no query by default", async () => {
        stub();
        await client.user.getBillingUsage();
        const url = sentUrl();
        expect(fetchMock.mock.calls[0]![1]?.method).toBe("GET");
        expect(url.pathname).toBe("/v1/billing/usage");
        expect(url.search).toBe("");
    });

    it("sends every parameter by its wire name", async () => {
        stub();
        await client.user.getBillingUsage({
            from: "2026-12-01",
            to: "2026-12-16",
            group_by: "product",
            product: "tts,asr",
            model: "s3-pro,s2-pro",
            include_empty_days: false,
            team_id: "team_1",
        });
        expect(Object.fromEntries(sentUrl().searchParams)).toEqual({
            from: "2026-12-01",
            to: "2026-12-16",
            group_by: "product",
            product: "tts,asr",
            model: "s3-pro,s2-pro",
            include_empty_days: "false",
            team_id: "team_1",
        });
    });

    it.each([
        [{ group_by: "sku", include_empty_days: true } as const, "?group_by=sku&include_empty_days=true"],
        [{ group_by: "sku", include_empty_days: false } as const, "?group_by=sku&include_empty_days=false"],
        [{ product: "tts" }, "?product=tts"],
        [{ model: "s3-pro" }, "?model=s3-pro"],
        [{ to: "2026-11-03" }, "?to=2026-11-03"],
        [{ group_by: "product" } as const, "?group_by=product"],
        [{ include_empty_days: true }, "?include_empty_days=true"],
        [{ include_empty_days: false }, "?include_empty_days=false"],
        [{ team_id: "team_1" }, "?team_id=team_1"],
    ])("sends %o as %s", async (params, search) => {
        stub();
        await client.user.getBillingUsage(params);
        expect(sentUrl().search).toBe(search);
    });

    it("sends only the documented fields in the URL", async () => {
        stub();
        const params = { from: "2026-12-16", apiKey: "not-a-query", maxRetries: 0 };
        await client.user.getBillingUsage(params);
        expect(sentUrl().search).toBe("?from=2026-12-16");
    });

    it("passes request options on", async () => {
        stub();
        await client.user.getBillingUsage({}, { headers: { "X-Test": "1" }, queryParams: { team_id: "team_1" } });
        expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get("X-Test")).toBe("1");
        expect(sentUrl().searchParams.get("team_id")).toBe("team_1");
    });

    it("returns the report as the API sent it", async () => {
        stub();
        expect(await client.user.getBillingUsage()).toEqual(report);
    });

    it("returns the amounts as exact strings and keeps nulls", async () => {
        stub();
        const usage = await client.user.getBillingUsage();
        expect(usage.days![2]!.items![1]!.quantity).toBe("80166935.123456789012345678");
        expect(usage.summary.cost_usd).toBe("12.038940266667");
        expect(usage.summary.covered_by_credits_usd).toBeNull();
        const [unavailable, legacy, ledger] = usage.days!;
        expect(unavailable!.available).toBe(false);
        expect(unavailable!.cost_usd).toBeNull();
        expect(legacy!.source).toBe("legacy_stats");
        expect(legacy!.items![0]!.paid_from_balance_usd).toBeNull();
        expect(ledger!.is_partial).toBe(true);
        expect(ledger!.items![0]).toMatchObject({ pricing: "included_free", model: null, sku: null, cost_usd: "0" });
    });

    it("leaves out what the API leaves out and keeps values this version does not know", async () => {
        // Amounts finer than a double, so a Number on the way fails.
        const sparse = {
            team_id: "team_1", from: "2026-12-16", to: "2026-12-17", as_of: "2026-12-16T23:10:00Z",
            summary: {
                cost_usd: "123456.789012345678000003", covered_by_credits_usd: "1.000000000000000001",
                paid_from_balance_usd: "123455.539012345678000001", overage_usd: "0.250000000000000001", net_of_credits_usd: "123455.789012345678000002",
            },
            days: [
                {
                    date: "2026-12-16", available: true, source: "future_source", is_partial: false,
                    items: [{ product: "tts", pricing: "future_pricing", cost_usd: "123456.789012345678000003" }],
                },
                { date: "2026-12-17", available: false, is_partial: false },
            ],
        };
        stub(sparse);
        const usage = await client.user.getBillingUsage();
        expect(usage).toEqual(sparse);
        expect(usage.currency).toBeUndefined();
        expect(usage.pricing_basis).toBeUndefined();
        expect(usage.days![0]!.source).toBe("future_source");
        expect(usage.days![0]!.items![0]!.pricing).toBe("future_pricing");
        expect(usage.summary.cost_usd).toBe("123456.789012345678000003");
        expect("items" in usage.days![1]!).toBe(false);

        const { days: _days, ...noDays } = sparse;
        stub(noDays);
        expect("days" in (await client.user.getBillingUsage())).toBe(false);
    });

    it("returns values that differ from the defaults exactly", async () => {
        // Day amounts finer than a double, a non-UTC invoice timezone, a mixed-unit item.
        const other = {
            ...report,
            invoice_timezone: "Asia/Tokyo",
            summary: {
                cost_usd: "123456.789012345678000003", covered_by_credits_usd: "1.000000000000000001",
                paid_from_balance_usd: "123455.539012345678000001", overage_usd: "0.250000000000000001", net_of_credits_usd: "123455.789012345678000002",
            },
            days: [{
                date: "2026-12-16", available: true, source: "ledger", is_partial: false, last_changed_at: "2026-12-16T23:00:00Z",
                cost_usd: "123456.789012345678000003", covered_by_credits_usd: "1.000000000000000001",
                paid_from_balance_usd: "123455.539012345678000001", overage_usd: "0.250000000000000001", net_of_credits_usd: "123455.789012345678000002",
                items: [{
                    product: "agent", model: "agent-1", category: null, sku: "agent:agent-1", unit: null, pricing: "metered", quantity: null,
                    cost_usd: "123456.789012345678000003", covered_by_credits_usd: "1.000000000000000001",
                    paid_from_balance_usd: "123455.539012345678000001", overage_usd: "0.250000000000000001", net_of_credits_usd: "123455.789012345678000002",
                }],
            }],
        };
        stub(other);
        const usage = await client.user.getBillingUsage();
        expect(usage).toEqual(other);
        expect(usage.invoice_timezone).toBe("Asia/Tokyo");
        expect(usage.days![0]!.paid_from_balance_usd).toBe("123455.539012345678000001");
        expect(usage.days![0]!.items![0]).toMatchObject({ unit: null, quantity: null });
    });

    it("keeps an all-null summary null", async () => {
        const empty = {
            ...report,
            summary: { cost_usd: null, covered_by_credits_usd: null, paid_from_balance_usd: null, overage_usd: null, net_of_credits_usd: null },
            days: [report.days![0]!],
        };
        stub(empty);
        expect((await client.user.getBillingUsage()).summary).toEqual(empty.summary);
    });

    it("throws ForbiddenError for a key without billing:read", async () => {
        vi.stubGlobal("fetch", fetchMock);
        fetchMock.mockImplementation(async () => new Response(
            JSON.stringify({ code: "api_key_scope_forbidden", required_scope: "billing:read", message: "This API key is missing required scope: billing:read." }),
            { status: 403, headers: { "content-type": "application/json" } },
        ));
        const error = await client.user.getBillingUsage().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ForbiddenError);
        expect((error as ForbiddenError).statusCode).toBe(403);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("is sent again after a connection error", async () => {
        vi.stubGlobal("fetch", fetchMock);
        fetchMock.mockImplementationOnce(async () => { throw new TypeError("fetch failed"); });
        fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(report), { status: 200, headers: { "content-type": "application/json" } }));
        expect((await client.user.getBillingUsage()).team_id).toBe("team_1");
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("is sent again after a 503, at most maxRetries times", async () => {
        vi.stubGlobal("fetch", fetchMock);
        const unavailable = (): Response => new Response("{}", { status: 503, headers: { "content-type": "application/json", "retry-after": "0" } });
        fetchMock.mockImplementationOnce(async () => unavailable());
        fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(report), { status: 200, headers: { "content-type": "application/json" } }));
        const usage = await client.user.getBillingUsage();
        expect(usage.team_id).toBe("team_1");
        expect(fetchMock).toHaveBeenCalledTimes(2);

        fetchMock.mockReset();
        fetchMock.mockImplementation(async () => unavailable());
        await expect(client.user.getBillingUsage({}, { maxRetries: 0 })).rejects.toBeInstanceOf(ServerError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

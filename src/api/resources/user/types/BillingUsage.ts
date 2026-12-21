import type { OpenEnum } from "../../../../http/types.js";

/**
 * Daily billing usage of the whole team, across all API keys. Amounts are exact decimal strings in USD
 * dollars; `null` means no data. Invoices are authoritative.
 */
export interface BillingUsage {
    schema_version?: string;
    team_id: string;
    /** First UTC date of the report, `YYYY-MM-DD`. */
    from: string;
    /** Last UTC date of the report, `YYYY-MM-DD`. */
    to: string;
    /** Day boundary timezone, `UTC`. */
    timezone?: string;
    /** Timezone of the team's contract invoices. */
    invoice_timezone?: string;
    currency?: string;
    amount_unit?: string;
    pricing_basis?: BillingUsagePricingBasis;
    /** When the report was made, ISO 8601. */
    as_of: string;
    summary: BillingUsageSummary;
    /** One entry per UTC day of the range, in date order; with `include_empty_days: false`, days with no usage are left out. */
    days?: BillingUsageDay[];
}

/** How the amounts of a report are valued. */
export interface BillingUsagePricingBasis {
    /** `after_discounts`: amounts are after refunds and rate discounts. */
    discounts?: string;
    /** `broken_out`: credit packages are shown in their own fields. */
    credits?: string;
    /** Always `true`: the invoice is authoritative. */
    invoice_authoritative?: boolean;
    /** The rules above in words. */
    description?: string;
}

/**
 * Totals over the requested days. A field is `null` when no requested day has data; the four funding fields
 * are also `null` when an available day in the range has no funding breakdown (`source: "legacy_stats"`).
 */
export interface BillingUsageSummary {
    /** Metered usage cost after discounts, before credits or balance. */
    cost_usd: string | null;
    /** Part of `cost_usd` covered by credit packages. */
    covered_by_credits_usd: string | null;
    /** Part of `cost_usd` debited from prepaid balance. */
    paid_from_balance_usd: string | null;
    /** Usage beyond credit packages and prepaid balance. */
    overage_usd: string | null;
    /** `paid_from_balance_usd + overage_usd`. */
    net_of_credits_usd: string | null;
}

/** Billing usage of one UTC day. */
export interface BillingUsageDay {
    /** UTC date, `YYYY-MM-DD`. */
    date: string;
    /** Whether data exists for the day; when `false` the amounts are `null`. */
    available: boolean;
    /** `ledger`, or `legacy_stats` (no funding breakdown); `null` when unavailable. */
    source?: OpenEnum<"ledger" | "legacy_stats"> | null;
    /** `true` only for the current UTC day. */
    is_partial: boolean;
    /** When the day last changed; compare it to detect restatements. */
    last_changed_at?: string | null;
    cost_usd?: string | null;
    covered_by_credits_usd?: string | null;
    paid_from_balance_usd?: string | null;
    overage_usd?: string | null;
    net_of_credits_usd?: string | null;
    /** Breakdown by SKU or product; empty on a day with no usage. */
    items?: BillingUsageItem[];
}

/** One product, model or SKU of one day. */
export interface BillingUsageItem {
    /** Product, such as `tts` or `asr`. */
    product: string;
    /** Canonical model, such as `s3-pro`; `null` with `group_by: "product"`. */
    model?: string | null;
    /** `null` when the SKU has none. */
    category?: string | null;
    /** SKU, such as `tts:s3-pro`; `null` with `group_by: "product"`. */
    sku?: string | null;
    /** Unit of `quantity`, such as `bytes` or `seconds`. */
    unit?: string | null;
    pricing: OpenEnum<"metered" | "included_free" | "deferred_to_invoice">;
    /** Refund-adjusted quantity in `unit`, an exact decimal string; null when unavailable or mixed across units. */
    quantity?: string | null;
    cost_usd: string;
    covered_by_credits_usd?: string | null;
    paid_from_balance_usd?: string | null;
    overage_usd?: string | null;
    net_of_credits_usd?: string | null;
}

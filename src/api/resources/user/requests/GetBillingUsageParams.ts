/** Breakdown of each day of a billing usage report. */
export type BillingUsageGroupBy = "sku" | "product";

/** Parameters of `user.getBillingUsage()`. Every field is optional; one left out is not sent. */
export interface GetBillingUsageParams {
    /** First UTC date, `YYYY-MM-DD`. The API's default is 29 days before `to`. */
    from?: string | undefined;
    /** Last UTC date, `YYYY-MM-DD`. The API's default is today. At most 90 days in all, and 730 days back. */
    to?: string | undefined;
    /** `sku` (the API's default) breaks a day down by product, model and SKU; `product` rolls it up per product and pricing mode. */
    group_by?: BillingUsageGroupBy | undefined;
    /** Comma-separated product filter, such as `"tts,asr"`. */
    product?: string | undefined;
    /** Comma-separated model filter, such as `"s3-pro,s2-pro"`. */
    model?: string | undefined;
    /** Whether a day with no usage is returned as a zero-cost day. The API's default is `true`. */
    include_empty_days?: boolean | undefined;
    /** Optional team assertion. An API key always reads its own team; passing a different `team_id` returns `403 team_mismatch`. */
    team_id?: string | undefined;
}

// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { IdempotentRequestOptions, RequestOptions, RetryableRequestOptions } from "../http/types.js";
import { CampaignsContacts } from "./CampaignsContacts.js";
import type * as types from "./types.js";

export class Campaigns {
    readonly contacts: CampaignsContacts;

    constructor(private readonly _client: HttpClient) {
        this.contacts = new CampaignsContacts(_client);
    }

    /** Your team's campaigns with their counts, newest first. */
    list(
        request: types.CampaignsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.Campaign> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/campaigns",
                query: request,
                queryFields: ["workspace_id", "agent_id", "phone_number_id", "status", "page_size", "cursor"],
                retry: "read",
            },
            "campaigns",
            options,
        );
    }

    /**
     * Create an outbound campaign as a draft. It calls nobody until it is
     * started. The campaign belongs to the workspace of its phone number,
     * and its agent has to be in that workspace.
     */
    create(
        request: types.CampaignCreatePayload,
        options?: IdempotentRequestOptions,
    ): ResponsePromise<types.Campaign> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/campaigns",
                body: request,
                retry: "idempotency",
            },
            options,
        );
    }

    /** One campaign with its counts. */
    get(campaignId: string, options?: RetryableRequestOptions): ResponsePromise<types.Campaign> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/campaigns/{campaign_id}",
                pathParams: { campaign_id: campaignId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Change the fields sent. A draft takes any of them. A scheduled,
     * running or completed campaign takes `name`, `max_concurrency`,
     * `voicemail_message_on` and `calling_hours.excluded_dates`. A paused
     * one also takes `agent_id`, `phone_number_ids`, `calling_hours` and
     * `default_dynamic_variables`. `outcomes` and `contact_fields` can change
     * in every status.
     */
    update(
        campaignId: string,
        request: types.CampaignUpdatePayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.Campaign> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/campaigns/{campaign_id}",
                pathParams: { campaign_id: campaignId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Delete a draft, completed or stopped campaign and its contacts. The
     * sessions of its calls stay.
     */
    delete(campaignId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/campaigns/{campaign_id}",
                pathParams: { campaign_id: campaignId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /**
     * Start a draft. It runs at once, or is scheduled when `start_at`
     * is still ahead. Calling it again changes nothing.
     */
    start(campaignId: string, options?: RequestOptions): ResponsePromise<types.Campaign> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/campaigns/{campaign_id}/start",
                pathParams: { campaign_id: campaignId },
                retry: "never",
            },
            options,
        );
    }

    /** Place no new calls. Calls in progress finish. */
    pause(campaignId: string, options?: RequestOptions): ResponsePromise<types.Campaign> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/campaigns/{campaign_id}/pause",
                pathParams: { campaign_id: campaignId },
                retry: "never",
            },
            options,
        );
    }

    /**
     * Dial again. A campaign the platform paused is checked first and
     * stays paused, with its reason, while the cause still holds.
     */
    resume(campaignId: string, options?: RequestOptions): ResponsePromise<types.Campaign> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/campaigns/{campaign_id}/resume",
                pathParams: { campaign_id: campaignId },
                retry: "never",
            },
            options,
        );
    }

    /**
     * End the campaign for good: contacts still waiting are canceled, and
     * calls in progress finish. A stopped campaign cannot be resumed.
     */
    stop(campaignId: string, options?: RequestOptions): ResponsePromise<types.Campaign> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/campaigns/{campaign_id}/stop",
                pathParams: { campaign_id: campaignId },
                retry: "never",
            },
            options,
        );
    }

    /**
     * A CSV row per contact, every contact or the ones `status`, `outcome`
     * and `funnel_step` narrow it to: its number, status, calls, next call
     * and outcome, its own variables as `var.` columns, and the post-call
     * analysis of its last call a person answered (else of its last
     * answered call).
     */
    export(
        campaignId: string,
        request?: types.CampaignsExportParams,
        options?: RetryableRequestOptions,
    ): ResponsePromise<string>;
    /**
     * A CSV row per contact, every contact or the ones `status`, `outcome`
     * and `funnel_step` narrow it to: its number, status, calls, next call
     * and outcome, its own variables as `var.` columns, and the post-call
     * analysis of its last call a person answered (else of its last
     * answered call).
     */
    export(
        campaignId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<string>;
    export(
        campaignId: string,
        request: types.CampaignsExportParams | RetryableRequestOptions = {},
        options?: RetryableRequestOptions,
    ): ResponsePromise<string> {
        if (options === undefined && !(request && ("status" in request || "outcome" in request || "funnel_step" in request))) {
            options = request as RetryableRequestOptions;
            request = {};
        }
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/campaigns/{campaign_id}/export",
                pathParams: { campaign_id: campaignId },
                query: request,
                queryFields: ["status", "outcome", "funnel_step"],
                retry: "read",
                text: true,
            },
            options,
        );
    }

    /**
     * What a campaign's calls reached (by result, by which call to the
     * contact it was, by the hour it started) and what came of its
     * contacts: the ones a person answered by the outcome their last such
     * call was sorted into, the others by whether they were called and by
     * status.
     */
    getReport(
        campaignId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.CampaignReport> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/campaigns/{campaign_id}/report",
                pathParams: { campaign_id: campaignId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Sort the campaign's earlier calls again under its outcomes as they are now,
     * and charge for each of them. These are the calls that kept their outcome
     * when the campaign's outcomes changed: `outcomes.outdated` of
     * agents.campaigns.getReport has their number and price beforehand.
     *
     * Returns how many calls it sorts again in `calls` and what was charged for them
     * in `amount_usd`. With no such call, `calls` is 0 and nothing is charged. The
     * calls are sorted after the answer: the campaign's `outcomes_judging` is true
     * until that is done. Asked again for the same outcomes, it charges nothing
     * more. 402 `insufficient_credit` when the balance does not cover it, 409
     * `outcomes_changed` when the outcomes changed while it ran, 503
     * `billing_maintenance` while billing is under maintenance: nothing is charged
     * then.
     */
    rejudgeOutcomes(
        campaignId: string,
        options?: RequestOptions,
    ): ResponsePromise<types.CampaignOutcomesOutdated> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/campaigns/{campaign_id}/outcomes/rejudge",
                pathParams: { campaign_id: campaignId },
                retry: "never",
            },
            options,
        );
    }
}

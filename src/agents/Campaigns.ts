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
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["workspace_id", "agent_id", "phone_number_id", "status", "page_size", "cursor"].includes(name))),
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
     * `default_dynamic_variables`.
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
     * Every contact as a CSV row: its number, status, calls and next call,
     * its own variables as `var.` columns, and the post-call analysis of
     * its last answered call.
     */
    export(campaignId: string, options?: RetryableRequestOptions): ResponsePromise<string> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/campaigns/{campaign_id}/export",
                pathParams: { campaign_id: campaignId },
                retry: "read",
                text: true,
            },
            options,
        );
    }
}

// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class CampaignsContacts {
    constructor(private readonly _client: HttpClient) {}

    /**
     * A campaign's contacts in the order they were added, each with its
     * last call.
     */
    list(
        campaignId: string,
        request: types.CampaignsContactsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.CampaignContactSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/campaigns/{campaign_id}/contacts",
                pathParams: { campaign_id: campaignId },
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["status", "to_number", "page_size", "cursor"].includes(name))),
                retry: "read",
            },
            "contacts",
            options,
        );
    }

    /**
     * Add up to 10,000 contacts. A row that cannot be called is left out
     * and comes back in `rejected` with its reason, and the others are
     * added. A number already in the campaign is rejected as `duplicate`,
     * so sending the same rows again is safe.
     */
    add(
        campaignId: string,
        request: types.CampaignContactsAddPayload,
        options?: RequestOptions,
    ): ResponsePromise<types.CampaignContactsAddResult> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/campaigns/{campaign_id}/contacts",
                pathParams: { campaign_id: campaignId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /** One contact with every call placed to it. */
    get(
        campaignId: string,
        contactId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.CampaignContact> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/campaigns/{campaign_id}/contacts/{contact_id}",
                pathParams: { campaign_id: campaignId, contact_id: contactId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Place no more calls to a contact. A contact whose call is in
     * progress is removed when that call ends.
     */
    delete(campaignId: string, contactId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/campaigns/{campaign_id}/contacts/{contact_id}",
                pathParams: { campaign_id: campaignId, contact_id: contactId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /** Remove every contact of a draft campaign. */
    clear(campaignId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/campaigns/{campaign_id}/contacts",
                pathParams: { campaign_id: campaignId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

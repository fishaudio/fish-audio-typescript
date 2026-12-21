// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class PhoneNumbersAvailable {
    constructor(private readonly _client: HttpClient) {}

    /**
     * Search the purchasable number inventory. Buy an entry with
     * `POST /v1/agent/phone-numbers`; availability is not a reservation, so a listed
     * number can still be claimed by someone else first.
     */
    list(
        request: types.PhoneNumbersAvailableListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<Record<string, unknown>> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/available-phone-numbers",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["country_code", "area_code", "number_type", "provider"].includes(name))),
                retry: "read",
            },
            "available_phone_numbers",
            options,
        );
    }
}

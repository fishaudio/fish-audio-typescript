// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class DoNotCall {
    constructor(private readonly _client: HttpClient) {}

    /**
     * The numbers a workspace's outbound calls never dial, newest first. A
     * number gets on the list when the person asks not to be called again
     * during an outbound call, or when you add it.
     */
    list(
        request: types.DoNotCallListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.DoNotCallEntry> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/do-not-call",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["workspace_id", "phone_number", "page_size", "cursor"].includes(name))),
                retry: "read",
            },
            "entries",
            options,
        );
    }

    /**
     * Put up to 10,000 numbers on the list. Outbound calls from the workspace
     * to a listed number are refused with the reason `do_not_call`. Numbers
     * already on the list are left as they are, a number sent twice counts
     * once, and values that are not numbers in E.164 come back in `invalid`
     * while the rest are added.
     */
    add(
        request: types.DoNotCallAddParams,
        options?: RequestOptions,
    ): ResponsePromise<types.DoNotCallAddResult> {
        const { workspace_id, ...body } = request;
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/do-not-call",
                query: { workspace_id },
                body,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Take up to 10,000 numbers off the list by number. They can be called
     * again.
     */
    remove(
        request: types.DoNotCallRemoveParams,
        options?: RequestOptions,
    ): ResponsePromise<types.DoNotCallRemoveResult> {
        const { workspace_id, ...body } = request;
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/do-not-call/remove",
                query: { workspace_id },
                body,
                retry: "never",
            },
            options,
        );
    }

    /** Take one entry off the list. Its number can be called again. */
    delete(
        entryId: string,
        request: types.DoNotCallDeleteParams = {},
        options?: RequestOptions,
    ): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/do-not-call/{entry_id}",
                pathParams: { entry_id: entryId },
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["workspace_id"].includes(name))),
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

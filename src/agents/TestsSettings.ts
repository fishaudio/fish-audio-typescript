// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class TestsSettings {
    constructor(private readonly _client: HttpClient) {}

    /**
     * Get the Tests settings of a workspace, the defaults every test in it
     * uses unless the test sets its own. `judge` judges the Single Turn and
     * Simulation tests without a `judge` of their own.
     */
    get(
        request: types.TestsSettingsGetParams = {},
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.AgentTestSettings> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/test-settings",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["workspace_id"].includes(name))),
                retry: "read",
            },
            options,
        );
    }

    /**
     * Change the Tests settings of a workspace. Only the fields you send
     * change. A test run picks its judge when it starts, so runs already
     * started keep the judge they started with.
     */
    update(
        request: types.TestsSettingsUpdateParams = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentTestSettings> {
        const { workspace_id, ...body } = request;
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/test-settings",
                query: { workspace_id },
                body,
                retry: "never",
            },
            options,
        );
    }
}

// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class IntegrationsProviders {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List the third-party providers an agent can connect to (calendars today):
     * how each one authenticates, what the token form asks for, the tools it adds
     * to an agent and the options it offers. A provider with a `credential` takes
     * a pasted token; one without it connects through OAuth in the dashboard. The
     * catalogue is short, so it comes back in one page: `has_more` is always
     * false.
     */
    list(options?: RetryableRequestOptions): PagePromise<types.IntegrationProvider> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/integration-providers",
                retry: "read",
            },
            "providers",
            options,
        );
    }
}

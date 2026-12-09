// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class LlmModels {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List the LLMs your team can set as `llm.model` on an agent's config, each
     * with its token rates and a reference latency. The rates are set by the LLM
     * providers and change when a provider changes its pricing. The response
     * carries the rates in force now.
     */
    list(options?: RetryableRequestOptions): PagePromise<types.LLMModel> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/llm-models",
                retry: "read",
            },
            "llm_models",
            options,
        );
    }
}

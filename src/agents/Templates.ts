// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class Templates {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List the agent templates the platform has published, ordered by their
     * position in the console's gallery, then by key. Templates are the same for
     * every team. Each carries its name, description and tags in every UI
     * language it has, and the conversation languages it has content in. Read
     * one with `GET /v1/agent/templates/{key}` for the rest.
     *
     * Unlike the other lists, this one is not paginated: the templates are a
     * small set the platform maintains, and the response has no cursor. Every
     * published template is in `templates`.
     */
    list(options?: RetryableRequestOptions): PagePromise<types.AgentTemplateSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/templates",
                retry: "read",
            },
            "templates",
            options,
        );
    }

    /**
     * Read one published agent template in full: the fields to fill in, its text
     * in every UI language it has, and for each conversation language the agent
     * config and the simulation tests an agent made from it has. Nothing is
     * chosen for the caller, no language is asked for.
     *
     * Each `config` is in the shape of the body of
     * `PATCH /v1/agent/agents/{agent_id}/config` and holds only the settings the
     * template sets. Settings that request does not take are not in it. A key
     * that is not a template, or not published, is a 404.
     */
    get(key: string, options?: RetryableRequestOptions): ResponsePromise<types.AgentTemplate> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/templates/{key}",
                pathParams: { key: key },
                retry: "read",
                sensitive: [["content", "*", "config", "conversation", "transfer_destinations", "*", "headers", "*"], ["content", "*", "config", "conversation", "transfer_destinations", "*", "auth_password"], ["content", "*", "config", "webhooks", "conversation_init", "secret"], ["content", "*", "config", "webhooks", "post_call", "*", "secret"], ["content", "*", "config", "llm", "custom", "api_key"], ["content", "*", "config", "llm", "custom", "headers", "*"], ["content", "*", "config", "llm", "fallback", "models", "*", "custom", "api_key"], ["content", "*", "config", "llm", "fallback", "models", "*", "custom", "headers", "*"]],
            },
            options,
        );
    }
}

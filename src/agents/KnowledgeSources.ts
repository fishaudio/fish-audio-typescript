// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class KnowledgeSources {
    constructor(private readonly _client: HttpClient) {}

    /**
     * Upload a plain-text or Markdown file (UTF-8, up to 1 MB) as a knowledge
     * source. Send `multipart/form-data` with the file in `source`; `name`
     * defaults to the file name.
     *
     * Without `agent_id` it creates a shared knowledge source: send `folder_id`
     * to put it in a knowledge folder (otherwise it is created outside any
     * folder; `folder_id=root` says so explicitly), and attach it to agents via
     * the agent config's `knowledge_base.knowledge_source_ids`.
     *
     * With `agent_id` it creates a private knowledge source of that agent and
     * mounts it on the agent's draft, so there is nothing to attach afterwards;
     * publish the agent to put it live. It cannot be combined with a folder.
     */
    create(
        request: types.KnowledgeSourcesCreateParams,
        options?: RequestOptions,
    ): ResponsePromise<types.KnowledgeSource> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/knowledge-sources",
                form: request,
                retry: "never",
            },
            options,
        );
    }
}

// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions } from "../http/types.js";
import { Calls } from "./Calls.js";
import { Config } from "./Config.js";
import { Knowledge } from "./Knowledge.js";
import { Sessions } from "./Sessions.js";

export class Agents {
    readonly config: Config;
    readonly knowledge: Knowledge;
    readonly sessions: Sessions;
    readonly calls: Calls;

    constructor(private readonly _client: HttpClient) {
        this.config = new Config(_client);
        this.knowledge = new Knowledge(_client);
        this.sessions = new Sessions(_client);
        this.calls = new Calls(_client);
    }

    /**
     * Delete an agent together with its configuration and version history.
     * Existing session records are retained.
     */
    delete(agentId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/agents/{agent_id}",
                pathParams: { agent_id: agentId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

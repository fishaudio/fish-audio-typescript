// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import { BackgroundSounds } from "./BackgroundSounds.js";
import { Calls } from "./Calls.js";
import { Campaigns } from "./Campaigns.js";
import { Config } from "./Config.js";
import { DataRetention } from "./DataRetention.js";
import { Deployments } from "./Deployments.js";
import { DisclosureClips } from "./DisclosureClips.js";
import { DoNotCall } from "./DoNotCall.js";
import { Integrations } from "./Integrations.js";
import { Knowledge } from "./Knowledge.js";
import { LlmModels } from "./LlmModels.js";
import { PhoneNumbers } from "./PhoneNumbers.js";
import { Sessions } from "./Sessions.js";
import { Templates } from "./Templates.js";
import { Tests } from "./Tests.js";
import { Tools } from "./Tools.js";
import { Versions } from "./Versions.js";
import { WhatsappAccounts } from "./WhatsappAccounts.js";
import type * as types from "./types.js";

export class Agents {
    readonly config: Config;
    readonly dataRetention: DataRetention;
    readonly versions: Versions;
    readonly deployments: Deployments;
    readonly tools: Tools;
    readonly knowledge: Knowledge;
    readonly tests: Tests;
    readonly phoneNumbers: PhoneNumbers;
    readonly whatsappAccounts: WhatsappAccounts;
    readonly integrations: Integrations;
    readonly sessions: Sessions;
    readonly calls: Calls;
    readonly backgroundSounds: BackgroundSounds;
    readonly disclosureClips: DisclosureClips;
    readonly campaigns: Campaigns;
    readonly doNotCall: DoNotCall;
    readonly llmModels: LlmModels;
    readonly templates: Templates;

    constructor(private readonly _client: HttpClient) {
        this.config = new Config(_client);
        this.dataRetention = new DataRetention(_client);
        this.versions = new Versions(_client);
        this.deployments = new Deployments(_client);
        this.tools = new Tools(_client);
        this.knowledge = new Knowledge(_client);
        this.tests = new Tests(_client);
        this.phoneNumbers = new PhoneNumbers(_client);
        this.whatsappAccounts = new WhatsappAccounts(_client);
        this.integrations = new Integrations(_client);
        this.sessions = new Sessions(_client);
        this.calls = new Calls(_client);
        this.backgroundSounds = new BackgroundSounds(_client);
        this.disclosureClips = new DisclosureClips(_client);
        this.campaigns = new Campaigns(_client);
        this.doNotCall = new DoNotCall(_client);
        this.llmModels = new LlmModels(_client);
        this.templates = new Templates(_client);
    }

    /**
     * List your team's agents, newest first. Paginate with `cursor` (follow
     * `next_cursor` while `has_more` is true) or with `page` for offset
     * pagination with a `total` count — the two are mutually exclusive.
     */
    list(
        request: types.AgentsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.Agent> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/agents",
                query: request,
                queryFields: ["search", "include_archived", "publication_state", "cursor", "page", "include_total", "page_size"],
                retry: "read",
            },
            "agents",
            options,
        );
    }

    /**
     * Create an agent, optionally with its full initial configuration inline —
     * one call provisions a ready-to-publish agent. The agent starts as a draft:
     * publish it before creating sessions with it.
     *
     * Send `template` to start from a published template (see
     * `GET /v1/agent/templates`). The config is laid in this order, each layer
     * over the one before it, the way `PATCH /v1/agent/agents/{agent_id}/config`
     * applies a body: the platform defaults, the template's config in
     * `template.language` (`en` when omitted), then the `config` of this request.
     * A setting you send in `config` replaces the template's setting; a list
     * replaces the whole list; `variables.defaults` replaces the whole map; the
     * objects `llm.custom`, `llm.fallback` and `webhooks.conversation_init` are
     * replaced whole. The values in `template.fields` are then written into
     * `variables.defaults` one key at a time, over any default of the same name;
     * an optional field you leave out is written as an empty string, so its
     * `{{placeholder}}` renders as empty text instead of being read out as
     * written. The result goes through the same checks as a `config` sent
     * without a template, before anything is created. The agent records the
     * template's key and current version, which every read of the agent returns
     * as `template`.
     *
     * A create that fails leaves no agent behind. Errors: 422 when the template
     * does not exist or is not published, has no content in the language (the
     * message lists the languages it has), when `fields` has a key the template
     * does not declare or leaves a required field out or blank, and when the
     * laid config is not valid. 409 when `template.version` is sent and is not
     * the template's current version (the message has the current one); only the
     * latest version is supported for now, and earlier versions will be
     * supported later.
     *
     * The console adds a few rules of its own when it creates an agent from a
     * template: it sets `voice.speaking_language` and the summary language to
     * the conversation language, switches `voice.engine` to `fish_tts` for a
     * language Live 3 does not support, picks a voice for the language when the
     * template names none, sets `first_message_mode` to `fixed` when there is a
     * first message and no mode, and fills in `company_name`-like fields. This
     * endpoint does not: write what you want in `config`. For example, a
     * template used in `zh` without `voice.speaking_language` set in `config`
     * makes an agent that listens and speaks in the default `en`. The
     * template's test cases are not created either; take them from the template
     * and create them with `POST /v1/agent/tests`.
     */
    create(
        request: types.AgentCreatePayload,
        options?: RequestOptions,
    ): ResponsePromise<types.Agent> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/agents",
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Fetch one agent's profile fields. The draft configuration lives at
     * `GET /v1/agent/agents/{agent_id}/config`.
     */
    get(agentId: string, options?: RetryableRequestOptions): ResponsePromise<types.Agent> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}",
                pathParams: { agent_id: agentId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Update agent-level fields (name, description, status, public access and
     * session-override policy). Omitted fields keep their value. Conversation
     * behavior — voice, prompt, recording and the rest — is draft configuration:
     * use `PATCH /v1/agent/agents/{agent_id}/config`.
     */
    update(
        agentId: string,
        request: types.AgentUpdatePayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.Agent> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/agents/{agent_id}",
                pathParams: { agent_id: agentId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Delete an agent together with its configuration and version history.
     * Its private knowledge sources (scope `agent`) are deleted (archived) with
     * it and no longer appear in the knowledge source list. Existing session
     * records are retained.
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

    /**
     * Unauthenticated display configuration for the embeddable `<fish-agent>`
     * widget. Only agents published as public are reachable. When the agent
     * restricts origins, the request `Origin` must match its allowed origins,
     * the same gate as anonymous session creation. Attributes set on the embed tag override
     * every field returned here.
     */
    getWidget(
        agentId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.AgentWidget> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/widget",
                pathParams: { agent_id: agentId },
                retry: "read",
            },
            options,
        );
    }

    /**
     * Copy an agent into a new draft agent in the same workspace. The body is
     * optional: `name` (1 to 120 characters, like Create Agent) names the copy;
     * other fields are rejected with 422. Without a name the copy is named
     * `<name> copy`, with the source name cut to 115 characters so the name stays
     * within 120 and still ends in ` copy`; if that would be identical to the
     * source's own name, the copy is named `<name> copy 2` (cut the same way).
     * The copy keeps the source's
     * description. It takes the source's draft configuration (including
     * secrets, tools, integration connections and the data retention setting)
     * and any workspace knowledge sources. It starts unpublished: publish it
     * before creating sessions with it. Public access, allowed origins and
     * session overrides start at their defaults.
     *
     * Not copied: the version history, agent-private knowledge sources, phone
     * numbers and tests. An archived source agent is a 404. Rename the copy with
     * `PATCH /v1/agent/agents/{agent_id}`.
     */
    clone(
        agentId: string,
        request: types.AgentsCloneParams = {},
        options?: RequestOptions,
    ): ResponsePromise<types.Agent> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/agents/{agent_id}/clone",
                pathParams: { agent_id: agentId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Check that the agent's saved custom LLM works. Fish sends one streamed
     * chat-completions turn to the endpoint saved in the draft's `llm.custom`,
     * using its `base_url`, `model`, API key and headers, with the draft's
     * system prompt, a fixed user message and the draft's tools, and reports
     * what came back. There is no request body.
     *
     * The test reads the draft, so a change saved with
     * `PATCH /v1/agent/agents/{agent_id}/config` can be tested right away. Calls use the published version: publish once the
     * test passes. To test a different endpoint, save it to `llm.custom` first.
     * An agent with no custom LLM, or one saved without an API key, returns 422.
     * Any request body field also returns 422.
     *
     * Problems with your endpoint (unreachable or blocked host, timeout, a
     * non-2xx status, a reply that is not a server-sent-event stream) are not
     * HTTP errors: the call returns 200 and `error` says what went wrong. To
     * branch on the outcome, read `type` and `reason`: they use the same values
     * as `llm_endpoint_errors` in the session detail, so an error found here is
     * the one you would see on a call. `error` stays as a readable explanation.
     *
     * The test sends one turn and does not retry. Fish waits for the response
     * headers for the endpoint's `llm.custom.response_timeout_ms`,
     * 10 seconds when it is not set. The first content then has
     * up to 10 seconds more, and the test gives up at the sum of the two,
     * 20 seconds by default. The test does not apply `llm.fallback`: with mode
     * `manual` a call gives the endpoint `llm.fallback.primary.ttft_timeout_ms`
     * to produce its first token, which can be shorter than what passes here.
     * It reads at
     * most 256 KB of the response and does not follow redirects. The API key and
     * your custom headers are never written to logs or echoed back; where your
     * endpoint's reply quotes them, they are masked in `error`.
     *
     * Each team can make 30 of these calls per minute; the 31st within the same
     * minute returns 429 and the count starts again the next minute.
     */
    testCustomLlm(
        agentId: string,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentCustomLLMTestResult> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/agents/{agent_id}/llm/custom/test",
                pathParams: { agent_id: agentId },
                retry: "never",
            },
            options,
        );
    }

    /**
     * Freeze the current draft into an immutable version and make it the live
     * configuration for new sessions. Each new version gets the next
     * version_number. If the draft already matches the live version, no version
     * is created and the live version comes back with `created: false`. A publish
     * that creates a version is recorded, see List Deployments.
     *
     * The response describes what was published:
     * - `version_number` and `config_hash` identify the version.
     * - `config` is the configuration exactly as published. Check your
     *   read-back against it, not against the request you sent.
     * - `created` tells whether this call made a new version.
     *
     * Publishing copies the draft as it is stored. It does not change any field.
     * Writes do normalize some values, see Update Draft Config.
     *
     * The body is optional:
     * - `expected_config_hash` publishes only while the draft still has that
     *   config_hash. Take it from Get Draft Config or Update Draft Config. On a
     *   mismatch the call returns 409 with `reason: "draft_changed"` and the
     *   draft's current `config_hash`. Nothing is written.
     * - `config` applies draft changes first, in the same shape as Update Draft
     *   Config. The changes and the publish are one atomic step. If either fails,
     *   the draft stays as it was.
     * - With both, `expected_config_hash` is checked against the draft before
     *   `config` is applied.
     * - `version_title` and `version_description` label a new version.
     *
     * An agent whose `voice.engine` is `live3` with `voice.live3_fallback`
     * `none` is not published when live3 cannot run its draft: 422 with
     * `reason: "live3_setup_unsupported"` when the language is not one live3
     * speaks, one of live3's own voices meets a language other than English,
     * or the voice is no Voice Library voice or clone of the workspace.
     * `mismatches` lists each one as `{reason, detail, message}`. Nothing is
     * written.
     */
    publish(
        agentId: string,
        request: types.AgentsPublishParams = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentPublishResult> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/agents/{agent_id}/publish",
                pathParams: { agent_id: agentId },
                body: request,
                retry: "never",
                sensitive: [["config", "conversation", "transfer_destinations", "*", "headers", "*"], ["config", "llm", "custom", "headers", "*"], ["config", "llm", "fallback", "models", "*", "custom", "headers", "*"]],
            },
            options,
        );
    }
}

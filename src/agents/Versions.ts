// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class Versions {
    constructor(private readonly _client: HttpClient) {}

    /**
     * The publish history, newest first. The version with `is_live: true` is what
     * new sessions run; after a rollback it is not necessarily the highest
     * version_number. Compare a version's config_hash with the draft's to detect
     * unpublished changes. A version published before a change in how the hash
     * is computed keeps the hash it froze with; a publish that finds the draft
     * unchanged realigns the live version's hash instead of creating an
     * identical version. Superseded versions keep their frozen hash.
     */
    list(
        agentId: string,
        request: types.VersionsListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.AgentVersionSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/versions",
                pathParams: { agent_id: agentId },
                query: request,
                queryFields: ["cursor", "page", "include_total", "page_size"],
                retry: "read",
            },
            "versions",
            options,
        );
    }

    /**
     * One published version with its full frozen configuration snapshot —
     * including the current live version. Secrets inside the snapshot are
     * redacted the same way as the draft config. The snapshot equals the draft
     * it froze, except `config.updated_at`, which is the publish time.
     */
    get(
        agentId: string,
        versionNumber: number,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.AgentVersion> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/agents/{agent_id}/versions/{version_number}",
                pathParams: { agent_id: agentId, version_number: versionNumber },
                retry: "read",
                sensitive: [["config", "conversation", "transfer_destinations", "*", "headers", "*"], ["config", "llm", "custom", "headers", "*"], ["config", "llm", "fallback", "models", "*", "custom", "headers", "*"]],
            },
            options,
        );
    }

    /**
     * Change the title and description of a published version, including the
     * live one. Only the labels change: the frozen configuration and its
     * `config_hash` stay as they were. An explicit `null` clears a label, an
     * omitted field keeps its value, and `{}` changes nothing.
     */
    update(
        agentId: string,
        versionNumber: number,
        request: types.AgentVersionUpdatePayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentVersionSummary> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/agents/{agent_id}/versions/{version_number}",
                pathParams: { agent_id: agentId, version_number: versionNumber },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Make a published version the live one: the version new sessions run. The
     * target can be older or newer than the current live version, so the same
     * call switches back to the latest version after a rollback.
     *
     * Nothing is created and the draft is not touched: it keeps its current
     * content, including unpublished edits (`GET /config` shows a `config_hash`
     * different from the live version's if they differ). Sessions in progress
     * keep the version they started on; new sessions and incoming calls use the
     * target at once. Agent-level settings (name, description, public access,
     * allowed origins, overridable fields) and data retention are not part of a
     * version and do not move.
     *
     * Publishing after a rollback publishes the draft: if it differs from the
     * live version, a new version is created with the next version_number.
     *
     * The response is `version` (the live version, `is_live: true`),
     * `previous_version_number` and `changed`. If the target is already live,
     * nothing is written and `changed` is `false`. Every change is recorded: see
     * List Deployments.
     *
     * The body is optional:
     * - `expected_live_version` switches only while that is the live version
     *   number. Take it from List Agent Versions. Otherwise the call returns 409
     *   with `reason: "live_changed"` and `live_version_number`. Nothing is
     *   written.
     * - `reason` is stored on the deployment record.
     *
     * 409 with `reason: "missing_references"` means the target version uses
     * something that no longer exists: a knowledge source's pinned revision or
     * an integration connection (deleted). A deleted knowledge source does not
     * block the rollback: the version keeps using it until the next publish.
     * `missing` lists each as `{type, id}`. Restore it or choose another
     * version; the live version stays.
     *
     * 422 with `reason: "live3_setup_unsupported"` means the target version's
     * `voice.engine` is `live3` with `voice.live3_fallback` `none` and live3
     * cannot run it: a language live3 does not speak, one of live3's own
     * voices with a language other than English, or a voice that is no longer
     * a Voice Library voice or clone of the workspace. `mismatches` lists each
     * one as `{reason, detail, message}`. The live version stays.
     */
    rollback(
        agentId: string,
        versionNumber: number,
        request: types.VersionsRollbackParams = {},
        options?: RequestOptions,
    ): ResponsePromise<types.AgentRollbackResult> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/agents/{agent_id}/versions/{version_number}/rollback",
                pathParams: { agent_id: agentId, version_number: versionNumber },
                body: request,
                retry: "never",
            },
            options,
        );
    }
}

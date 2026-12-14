// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class DisclosureClips {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List your team's uploaded disclosure clips, newest first. Select one
     * with `prompt.disclosure.audio_asset_id` (mode `audio`) on an agent's
     * config.
     */
    list(options?: RetryableRequestOptions): PagePromise<types.AgentDisclosureClip> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/disclosure-clips",
                retry: "read",
            },
            "disclosure_clips",
            options,
        );
    }

    /**
     * Upload a recording of your disclosure as an mp3/wav/ogg/m4a clip, up to
     * 10 MB and 90 seconds. Send `multipart/form-data` with the file in
     * `file`. The returned id is what `prompt.disclosure.audio_asset_id`
     * names.
     */
    create(
        request: types.DisclosureClipsCreateParams,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentDisclosureClip> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/disclosure-clips",
                form: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Deletes the clip. An agent still naming it in
     * `prompt.disclosure.audio_asset_id` says the disclosure's `text` in its
     * own voice from its next session on, rather than failing the call.
     */
    delete(assetId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/disclosure-clips/{asset_id}",
                pathParams: { asset_id: assetId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

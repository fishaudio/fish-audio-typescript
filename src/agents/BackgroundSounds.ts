// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class BackgroundSounds {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List your team's uploaded background-ambience clips, newest first.
     * Select one with `voice.background_sound.custom_asset_id` (preset
     * `custom`) on an agent's config.
     */
    list(options?: RetryableRequestOptions): PagePromise<types.AgentBackgroundSound> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/background-sounds",
                retry: "read",
            },
            "background_sounds",
            options,
        );
    }

    /**
     * Upload an mp3/wav/ogg/m4a clip, up to 10 MB and 300 seconds. Send
     * `multipart/form-data` with the file in `file`. The returned id is what
     * `voice.background_sound.custom_asset_id` names.
     */
    create(
        request: types.BackgroundSoundsCreateParams,
        options?: RequestOptions,
    ): ResponsePromise<types.AgentBackgroundSound> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/background-sounds",
                form: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Soft-deletes the clip. An agent still naming it in
     * `voice.background_sound.custom_asset_id` falls back to silence for that
     * ambience at its next session rather than failing the call.
     */
    delete(assetId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/background-sounds/{asset_id}",
                pathParams: { asset_id: assetId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

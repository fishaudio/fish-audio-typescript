// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class KnowledgeFolders {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List your team's knowledge folders across all workspaces, newest first.
     * Folder names are unique per workspace, so two workspaces can each have a
     * "Support" folder: tell them apart by `workspace_id`. Paginate with
     * `cursor` (follow `next_cursor` while `has_more` is true) or with `page`
     * for offset pagination with a `total` count — the two are mutually
     * exclusive. To list the sources in a folder, call
     * `GET /v1/agent/knowledge-sources?folder_id=<folder_id>`; pass
     * `include_total=true` there for a count.
     */
    list(
        request: types.KnowledgeFoldersListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.KnowledgeFolder> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/knowledge-folders",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["cursor", "page", "include_total", "page_size"].includes(name))),
                retry: "read",
            },
            "folders",
            options,
        );
    }

    /**
     * Create a folder in the API key owner's default workspace. Returns 409 if
     * that workspace already has a folder with the same name (compared exactly,
     * case-sensitive). Put knowledge sources in it by passing `folder_id` when
     * you create or update them.
     */
    create(
        request: types.KnowledgeFolderPayload,
        options?: RequestOptions,
    ): ResponsePromise<types.KnowledgeFolder> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/knowledge-folders",
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Rename a folder. The name must be free within the folder's own workspace
     * (409 otherwise); renaming a folder to its current name succeeds.
     */
    update(
        folderId: string,
        request: types.KnowledgeFolderPayload,
        options?: RequestOptions,
    ): ResponsePromise<types.KnowledgeFolder> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/knowledge-folders/{folder_id}",
                pathParams: { folder_id: folderId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Delete a folder, empty or not. The knowledge sources inside it are not
     * deleted: they are taken out of the folder (`folder_id` becomes null).
     */
    delete(folderId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/knowledge-folders/{folder_id}",
                pathParams: { folder_id: folderId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class TestsFolders {
    constructor(private readonly _client: HttpClient) {}

    /**
     * List your team's test folders across all workspaces, newest first. A
     * folder holds tests, one level deep, and is shared by every agent of its
     * workspace. Folder names are unique per workspace, so two workspaces can
     * each have a "Billing" folder. Tell them apart by `workspace_id`. Paginate
     * with `cursor` (follow `next_cursor` while `has_more` is true) or with
     * `page` for offset pagination with a `total` count. The two are mutually
     * exclusive. To list the tests in a folder, call
     * `GET /v1/agent/tests?folder_id=<folder_id>`, and pass `include_total=true`
     * there for a count.
     */
    list(
        request: types.TestsFoldersListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.TestFolder> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/test-folders",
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
     * case-sensitive). Put tests in it by passing `folder_id` when you create
     * or update them. A test is in one folder at most.
     */
    create(
        request: types.TestFolderPayload,
        options?: RequestOptions,
    ): ResponsePromise<types.TestFolder> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/test-folders",
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Rename a folder. The name must be free within the folder's own workspace
     * (409 otherwise). Renaming a folder to its current name succeeds.
     */
    update(
        folderId: string,
        request: types.TestFolderPayload,
        options?: RequestOptions,
    ): ResponsePromise<types.TestFolder> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/test-folders/{folder_id}",
                pathParams: { folder_id: folderId },
                body: request,
                retry: "never",
            },
            options,
        );
    }

    /**
     * Delete a folder, empty or not. The tests inside it are not deleted. They
     * are taken out of the folder (`folder_id` becomes null) and stay attached
     * to their agents.
     */
    delete(folderId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/test-folders/{folder_id}",
                pathParams: { folder_id: folderId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

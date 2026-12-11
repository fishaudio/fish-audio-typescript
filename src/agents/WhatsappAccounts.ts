// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class WhatsappAccounts {
    constructor(private readonly _client: HttpClient) {}

    /**
     * The WhatsApp accounts of your team across all its workspaces, newest
     * first, each with its connected numbers. Disconnected accounts are not
     * listed. The list is not paginated. `webhook_callback_url` is repeated at
     * the top level and on every account.
     */
    list(
        options?: RetryableRequestOptions,
    ): PagePromise<types.WhatsAppAccount, { webhook_callback_url: string }> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/whatsapp-accounts",
                retry: "read",
                sensitive: [["accounts", "*", "webhook_verify_token"], ["accounts", "*", "phone_numbers", "*", "termination_headers", "*"]],
            },
            "accounts",
            options,
        );
    }

    /**
     * Connect one WhatsApp Business number through your own Meta app. The number
     * and its account are created in your default workspace, and any `agent_id`
     * you bind must live there too. Fish checks that the access token belongs to
     * your app and carries both WhatsApp permissions, reads the number from
     * Meta, subscribes your app to the WABA's webhooks and turns calling on. If
     * Meta refuses to turn calling on (for example before Business
     * Verification), the number is still connected with `calling_enabled: false`
     * and the reason in its `status_detail`. A second number of the same WABA
     * joins the existing account and replaces its stored credentials with the
     * ones you send.
     *
     * The response is the account with its numbers. To finish, enter its
     * `webhook_callback_url` and `webhook_verify_token` in your Meta app's
     * WhatsApp webhook settings; once Meta has verified them,
     * `webhook_verified_at` becomes non-null (poll
     * `GET /v1/agent/whatsapp-accounts/{account_id}`). `app_secret` and
     * `access_token` are write-only and never returned.
     *
     * Errors: 422 when the credentials are wrong (the app secret, a token that
     * belongs to another app, a missing WhatsApp permission or an expired token;
     * the message carries Meta's reason, never the token); 409 when the number is
     * already connected to the platform or the WABA is connected in another
     * workspace; 403 with `reason: phone_number_limit_reached` when your team
     * holds as many numbers as it may; 404 when `agent_id` is not an agent of
     * your default workspace; 502 when Meta cannot be reached, times out or
     * fails (also while it checks your credentials, so nothing is known about
     * them: retry later), or refuses a later step; 503 when this deployment
     * cannot store credentials. Nothing is stored on any of them.
     */
    create(
        request: types.WhatsAppAccountConnectPayload,
        options?: RequestOptions,
    ): ResponsePromise<types.WhatsAppAccount> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/whatsapp-accounts",
                body: request,
                retry: "never",
                sensitive: [["webhook_verify_token"], ["phone_numbers", "*", "termination_headers", "*"]],
            },
            options,
        );
    }

    /**
     * Fetch one WhatsApp account with its connected numbers. Poll it after
     * connecting to watch `webhook_verified_at`: it turns from `null` to a
     * timestamp once Meta has verified the callback URL and verify token you
     * entered in your Meta app's webhook settings. 404 for an account that does
     * not exist, belongs to another team, or was disconnected.
     */
    get(
        accountId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.WhatsAppAccount> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/whatsapp-accounts/{account_id}",
                pathParams: { account_id: accountId },
                retry: "read",
                sensitive: [["webhook_verify_token"], ["phone_numbers", "*", "termination_headers", "*"]],
            },
            options,
        );
    }

    /**
     * Disconnect a WhatsApp account: every number under it is released at once
     * and the account is revoked (its WABA subscription is cancelled and both
     * stored secrets are erased). This cannot be undone: to use the numbers
     * again, connect them anew. The account and its numbers disappear from this
     * API immediately. 404 for an account that does not exist, belongs to
     * another team, or was already disconnected.
     */
    delete(accountId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/whatsapp-accounts/{account_id}",
                pathParams: { account_id: accountId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }
}

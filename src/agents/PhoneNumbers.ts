// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { PagePromise } from "../http/page.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions, RetryableRequestOptions } from "../http/types.js";
import { PhoneNumbersAvailable } from "./PhoneNumbersAvailable.js";
import type * as types from "./types.js";

export class PhoneNumbers {
    readonly available: PhoneNumbersAvailable;

    constructor(private readonly _client: HttpClient) {
        this.available = new PhoneNumbersAvailable(_client);
    }

    /**
     * List your team's phone numbers, newest first. Released numbers are gone
     * for good and never appear. Look an id up by E.164 with `phone_number`, or
     * filter with `agent_id` to see one agent's numbers. Paginate with `cursor`
     * (follow `next_cursor` while `has_more` is true) or with `page` for offset
     * pagination with a `total` count — the two are mutually exclusive.
     */
    list(
        request: types.PhoneNumbersListParams = {},
        options?: RetryableRequestOptions,
    ): PagePromise<types.PhoneNumberSummary> {
        return this._client.list(
            {
                method: "GET",
                path: "/v1/agent/phone-numbers",
                query: Object.fromEntries(Object.entries(request ?? {}).filter(([name]) => ["phone_number", "agent_id", "cursor", "page", "include_total", "page_size"].includes(name))),
                retry: "read",
                sensitive: [["phone_numbers", "*", "termination_headers", "*"]],
            },
            "phone_numbers",
            options,
        );
    }

    /**
     * `provider` discriminates two variants. `twilio` buys a number from the
     * managed inventory: it lands in your default workspace, any `agent_id` you
     * bind must live there too, and its monthly fee is paid in advance. A whole
     * month is charged before anything is bought (402 costs you nothing). From
     * the next calendar month on the fee is charged on the 1st (UTC), the first
     * time only for the part of that month the purchase has not paid. `sip`
     * imports a number you already own at your carrier: point your trunk's
     * origination at our SIP host, provide inbound authentication (digest
     * and/or source CIDRs) and optionally a termination host so the number can
     * place calls; nothing is rented and there is no monthly fee. Either way,
     * 409 means the number is already on the platform, and 502 means the
     * provider or trunk provisioning refused. Nothing is charged and no number
     * is added, so pick another number or correct the trunk settings and try
     * again. If the provider did not answer, the number can stay in `error`
     * with `status_reason` `provisioning_failed`, and releasing it cleans up.
     * 403 with
     * `reason: phone_number_limit_reached` means your team already holds as
     * many numbers as it may. An account that has never added credit holds one.
     */
    create(
        request: types.PhoneNumbersCreateParams,
        options?: RequestOptions,
    ): ResponsePromise<types.PhoneNumber> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/phone-numbers",
                body: request,
                retry: "never",
                sensitive: [["termination_headers", "*"]],
            },
            options,
        );
    }

    /**
     * Fetch one phone number, including its current agent binding and
     * provisioning status.
     */
    get(
        phoneNumberId: string,
        options?: RetryableRequestOptions,
    ): ResponsePromise<types.PhoneNumber> {
        return this._client.request(
            {
                method: "GET",
                path: "/v1/agent/phone-numbers/{phone_number_id}",
                pathParams: { phone_number_id: phoneNumberId },
                retry: "read",
                sensitive: [["termination_headers", "*"]],
            },
            options,
        );
    }

    /**
     * Change the label and/or repoint the number at another agent — the
     * deployment-pipeline move (rebind from the staging agent to the production
     * one). Send `agent_id: null` to unbind; unbound numbers ring busy. The
     * agent must live in the number's workspace. Rebinding is a routing-table
     * update resolved on the next inbound call; nothing about the number itself
     * is reprovisioned.
     *
     * Managed `twilio` numbers also accept `transfer_caller_id`, which picks
     * the number a transfer target sees (cold and warm alike), and
     * `retry_caller_id_sync` to re-apply it after a failed synchronization. Read
     * `caller_id_sync_status` on the response. Imported `sip` numbers return 409
     * for either field because their carrier owns the setting.
     *
     * Every field here is a number setting, not agent config: changes apply
     * from the next call without publishing, and publishing or rolling back the
     * agent never changes them. Cold-transfer caller ID applies once
     * `caller_id_sync_status` is `synced`.
     *
     * `whatsapp` numbers also accept `whatsapp_settings`, a partial object of
     * the four switches: `calling_enabled`, `messaging_enabled`,
     * `audio_reply_enabled` and `typing_indicator_enabled`. A key you send
     * changes, a key you omit or send as `null` stays, and the field itself
     * cannot be `null`. Changing `calling_enabled` is also applied at Meta: 409
     * while the WhatsApp account is not `active`, 502 when Meta refuses or
     * cannot be reached. Other number types return 409 for `whatsapp_settings`,
     * and an unknown key returns 422. When one request carries the switches and
     * `label` or `agent_id`, everything is checked first and the switches are
     * applied before the label and binding, so a failure at Meta leaves all of
     * them unchanged.
     */
    update(
        phoneNumberId: string,
        request: types.PhoneNumberUpdatePayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.PhoneNumber> {
        return this._client.request(
            {
                method: "PATCH",
                path: "/v1/agent/phone-numbers/{phone_number_id}",
                pathParams: { phone_number_id: phoneNumberId },
                body: request,
                retry: "never",
                sensitive: [["termination_headers", "*"]],
            },
            options,
        );
    }

    /**
     * Release a number back to the provider's inventory and stop its monthly
     * fee. What was already paid is not refunded. This is irreversible: anyone — including other platforms — can
     * buy the number afterwards, so callers who saved it may reach a stranger.
     * The number disappears from this API immediately. 409 while a SIP config
     * update of an imported number is still running, retry shortly.
     */
    delete(phoneNumberId: string, options?: RequestOptions): ResponsePromise<void> {
        return this._client.request(
            {
                method: "DELETE",
                path: "/v1/agent/phone-numbers/{phone_number_id}",
                pathParams: { phone_number_id: phoneNumberId },
                retry: "never",
                noContent: true,
            },
            options,
        );
    }

    /**
     * Replace the trunk configuration of an imported `sip` number in place:
     * rotate digest credentials, change the allowed source addresses, or add,
     * update and remove the termination host and its custom SIP headers. Send
     * the complete desired configuration; an empty password beside a set
     * username keeps the stored one. Trunk ids are stable across updates, so calls in flight are not
     * affected. 409 for numbers that are not `sip` imports or not active.
     */
    updateSipConfig(
        phoneNumberId: string,
        request: types.SipNumberConfigPayload = {},
        options?: RequestOptions,
    ): ResponsePromise<types.PhoneNumber> {
        return this._client.request(
            {
                method: "PUT",
                path: "/v1/agent/phone-numbers/{phone_number_id}/sip-config",
                pathParams: { phone_number_id: phoneNumberId },
                body: request,
                retry: "never",
                sensitive: [["termination_headers", "*"]],
            },
            options,
        );
    }
}

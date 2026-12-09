// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise } from "../http/response.js";
import type { IdempotentRequestOptions } from "../http/types.js";
import type * as types from "./types.js";

export class Calls {
    constructor(private readonly _client: HttpClient) {}

    /**
     * Place an outbound call from one of your phone numbers. Platform numbers
     * dial US, Canada or Japan destinations, and a domestic trunk 0 after +81
     * (e.g. +81080...) is accepted and normalized to E.164 (+8180...).
     * Imported SIP numbers dial through their own termination and may attach
     * custom INVITE headers with `sip_headers`. Returns immediately with the
     * session queued for dialing. Subscribe to the `phone_call.dial_finished`
     * webhook or poll `GET /v1/agent/sessions/{session_id}` for the dial
     * outcome and the leg's `sip_call_id`. Ringing is never billed: metering
     * starts when the callee answers.
     *
     * Errors carry a machine-readable `reason` (e.g. `destination_not_allowed`,
     * `insufficient_credit`, `concurrency_limit_exceeded`).
     */
    create(
        request: types.PhoneCallCreatePayload,
        options?: IdempotentRequestOptions,
    ): ResponsePromise<types.PhoneCall> {
        return this._client.request(
            {
                method: "POST",
                path: "/v1/agent/phone-calls",
                body: request,
                retry: "idempotency",
            },
            options,
        );
    }
}

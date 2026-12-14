import type { FishAudioClient } from "../client/FishAudioClient.js";
import { HttpClient } from "../http/HttpClient.js";
import type { ResponsePromise } from "../http/response.js";
import type { RequestOptions } from "../http/types.js";
import { unlisted } from "../http/credentials.js";

/** What to mint: the fields of `POST /v1/auth/tokens`. */
export interface CreateEphemeralTokenParams {
    /** What the token may do: `tts:write`, `stt:write`, `voice_design:write`, `realtime:write` or `agents:session`. */
    scopes: readonly string[];
    /** Seconds the token can wait to be used, 30 to 900. The API's default is 900. */
    ttl_seconds?: number | undefined;
    /** Seconds a WebSocket session on the token can last, 60 to 14400. The API's default is 3600. */
    max_session_duration_seconds?: number | undefined;
    /**
     * Browser origins the token works from, such as `https://app.example.com`. Leave it
     * out for a client that sends no `Origin` header, such as a mobile app.
     */
    allowed_origins?: readonly string[] | null | undefined;
    /** Your identifier for the end user, for audit. */
    end_user_id?: string | null | undefined;
}

/** A one-time `ek-fish-` token, for a browser, mobile or desktop client to connect to Fish Audio directly. */
export interface EphemeralToken {
    /** The token (`ek-fish-...`). The API returns it once; it is hidden when the object is printed with `console.log`. */
    token: string;
    /** Identifier of the token (`etk_...`), not secret. */
    token_id: string;
    /** When the token can no longer be redeemed (UTC, ISO 8601). */
    expires_at: string;
    /** Seconds from minting until `expires_at`. */
    expires_in: number;
    /** The scopes the token carries. */
    scopes: string[];
    /** Whether the token is used up by its first request or connection. */
    single_use: boolean;
    /** How long a WebSocket session on the token can last, in seconds. */
    max_session_duration_seconds: number;
}

export class Tokens {
    private readonly _http: HttpClient;

    constructor(options: FishAudioClient.Options = {}) {
        this._http = new HttpClient(options);
        // Not listed, so loggers skip it; an ordinary field, so a Proxy around this works.
        unlisted(this, "_http");
    }

    /**
     * Mints a one-time `ek-fish-` token for a browser, mobile or desktop client, so it
     * connects to Fish Audio without your API key. Call it on your server, with a
     * Scoped API key that has `tokens:mint` and every scope in `scopes`; a Classic key
     * gets a `ForbiddenError` (403, `classic_key_cannot_mint`). Each token works for one
     * request or one WebSocket connection. The SDK never sends it again.
     * `.withRawResponse()` also gives the response headers.
     *
     * @example
     *     // On your server, with a Scoped key that has tokens:mint
     *     const { token } = await client.auth.tokens.create({
     *         scopes: ["stt:write"],
     *         ttl_seconds: 120,
     *         allowed_origins: ["https://app.example.com"],
     *     });
     *     // Hand `token` to the browser.
     */
    create(request: CreateEphemeralTokenParams, options?: RequestOptions): ResponsePromise<EphemeralToken> {
        return this._http.request(
            {
                method: "POST",
                path: "/v1/auth/tokens",
                body: request,
                retry: "never",
                sensitive: [["token"]],
                credential: "token",
                // A second mint makes a second token; one whose answer was lost cannot be listed to check.
                lost: { kind: "other" },
            },
            options,
        );
    }
}

/** `client.auth`: tokens for clients that must not hold an API key. */
export class Auth {
    readonly tokens: Tokens;

    constructor(options: FishAudioClient.Options = {}) {
        this.tokens = new Tokens(options);
    }
}

import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    FishAudioClient,
    APIError,
    FishAudioError,
    ForbiddenError,
    TooManyRequestsError,
    UnauthorizedError,
    UnprocessableEntityError,
} from "../src/index.js";

// client.auth.tokens.create through the real client and HTTP core, with fetch answering.

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const SECRET = "ek-fish-secretTokenValue";
const MINTED = {
    token: SECRET,
    token_id: "etk_4c9f8b2e",
    expires_at: "2026-12-04T04:02:00Z",
    expires_in: 120,
    scopes: ["stt:write"],
    single_use: true,
    max_session_duration_seconds: 1800,
};

const client = new FishAudioClient({ apiKey: "sk-fish-parent", baseUrl: "https://api.test" });

beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

describe("client.auth.tokens.create", () => {
    it("sends the fields given, and returns the token with the response headers", async () => {
        fetchMock.mockResolvedValueOnce(json(201, MINTED, { "x-fish-trace-id": "t-1" }));
        const { data, rawResponse } = await client.auth.tokens
            .create({
                scopes: ["stt:write"],
                ttl_seconds: 120,
                max_session_duration_seconds: 1800,
                allowed_origins: ["https://app.example.com"],
                end_user_id: "user_42",
            })
            .withRawResponse();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(String(url)).toBe("https://api.test/v1/auth/tokens");
        expect(init?.method).toBe("POST");
        const headers = new Headers(init?.headers);
        expect(headers.get("authorization")).toBe("Bearer sk-fish-parent");
        expect(headers.get("content-type")).toBe("application/json");
        expect(JSON.parse(String(init?.body))).toEqual({
            scopes: ["stt:write"],
            ttl_seconds: 120,
            max_session_duration_seconds: 1800,
            allowed_origins: ["https://app.example.com"],
            end_user_id: "user_42",
        });
        expect(data).toEqual(MINTED);
        expect(rawResponse.status).toBe(201);
        expect(rawResponse.headers.get("x-fish-trace-id")).toBe("t-1");
    });

    it("leaves out a field not given", async () => {
        fetchMock.mockResolvedValueOnce(json(201, MINTED));
        await client.auth.tokens.create({ scopes: ["tts:write"] });
        expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({ scopes: ["tts:write"] });
    });

    it.each([
        [401, { status: 401, message: "Invalid token" }, UnauthorizedError],
        // As the API answered a Classic key on 2026-12-14.
        [
            403,
            {
                code: "classic_key_cannot_mint",
                message: "Classic API keys cannot mint ephemeral tokens. Create a scoped API key with the 'tokens:mint' scope instead.",
            },
            ForbiddenError,
        ],
        [422, { status: 422, message: "ttl_seconds: too large" }, UnprocessableEntityError],
        [429, { code: "rate_limit_exceeded", message: "slow down" }, TooManyRequestsError],
    ])("%i is a %O, and is not sent again", async (status, body, errorClass) => {
        fetchMock.mockResolvedValue(json(status, body, { "retry-after": "1" }));
        const error = await client.auth.tokens.create({ scopes: ["stt:write"] }).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(errorClass);
        expect((error as ForbiddenError).statusCode).toBe(status);
        expect(String((error as Error).message)).toContain(body.message);
        expect((error as ForbiddenError).reason).toBe("code" in body ? body.code : undefined);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("hides the token when the result is printed, and keeps it for the caller", async () => {
        fetchMock.mockResolvedValueOnce(json(201, MINTED));
        const minted = await client.auth.tokens.create({ scopes: ["stt:write"] });
        expect(inspect(minted)).not.toContain(SECRET);
        expect(inspect(minted)).toContain("etk_4c9f8b2e");
        expect(minted.token).toBe(SECRET);
        expect(JSON.parse(JSON.stringify(minted)).token).toBe(SECRET);
        // Nor the client's API key, when the call's object is printed.
        expect(inspect(client.auth, { depth: 10, showHidden: true })).not.toContain("sk-fish-parent");
    });

    it("reads only own properties: a token or credential on Object.prototype changes nothing", async () => {
        const proto = Object.prototype as Record<string, unknown>;
        proto.token = SECRET;
        proto.credential = "token";
        try {
            fetchMock.mockResolvedValueOnce(json(201, {}));
            const error = await client.auth.tokens.create({ scopes: ["stt:write"] }).catch((e: unknown) => e);
            expect((error as FishAudioError).message).toBe('POST /v1/auth/tokens answered 201 with no "token".');
            // Another operation of the shared core, whose answer has no token.
            fetchMock.mockResolvedValueOnce(json(200, { session_id: "s" }));
            await expect(client.agents.sessions.get("s")).resolves.toMatchObject({ session_id: "s" });
        } finally {
            delete proto.token;
            delete proto.credential;
        }
    });

    it.each(["anyJson", "noContent"])("checks the token also with %s on Object.prototype", async (mode) => {
        const proto = Object.prototype as Record<string, unknown>;
        proto[mode] = true;
        try {
            fetchMock.mockResolvedValueOnce(json(201, {}));
            const error = await client.auth.tokens.create({ scopes: ["stt:write"] }).catch((e: unknown) => e);
            expect((error as FishAudioError).message).toBe('POST /v1/auth/tokens answered 201 with no "token".');
            fetchMock.mockResolvedValueOnce(json(201, MINTED));
            const minted = await client.auth.tokens.create({ scopes: ["stt:write"] });
            expect(minted.token).toBe(SECRET);
            expect(inspect(minted).includes(SECRET)).toBe(false);
        } finally {
            delete proto[mode];
        }
    });

    const { token: _omitted, ...withoutToken } = MINTED;
    it.each([
        ["a null token", () => json(201, { ...MINTED, token: null }), 'no "token"'],
        ["no token", () => json(201, withoutToken), 'no "token"'],
        ["an empty token", () => json(201, { ...MINTED, token: "" }), 'no "token"'],
        ["a number", () => json(201, { ...MINTED, token: 7 }), 'no "token"'],
        ["an object", () => json(201, { token: { value: SECRET } }), 'no "token"'],
        ["an array", () => json(201, [SECRET]), "a body that is not a JSON object"],
        ["a JSON string", () => json(201, SECRET), "a body that is not a JSON object"],
        ["text", () => new Response(`token=${SECRET}`, { status: 200 }), "a body that is not a JSON object"],
        ["a 304", () => new Response(null, { status: 304 }), "a body that is not a JSON object"],
    ] as const)("a success with %s throws, without the body", async (_name, answer, problem) => {
        const response = answer();
        fetchMock.mockResolvedValueOnce(response);
        const error = await client.auth.tokens.create({ scopes: ["stt:write"] }).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as FishAudioError).constructor).toBe(APIError);
        expect((error as FishAudioError).message).toBe(
            `POST /v1/auth/tokens answered ${response.status} with ${problem}.`,
        );
        expect((error as FishAudioError).body).toBeUndefined();
        expect(inspect(error, { depth: 10, showHidden: true })).not.toContain(SECRET);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

// Against the real API. Minting needs a Scoped key with tokens:mint and stt:write, in
// FISH_MINT_API_KEY; a Classic key is refused with 403. Without it the test is skipped.
describe.runIf(process.env.FISH_MINT_API_KEY)("client.auth.tokens.create against the API", () => {
    it("mints a token", async () => {
        vi.unstubAllGlobals();
        const live = new FishAudioClient({ apiKey: process.env.FISH_MINT_API_KEY });
        const minted = await live.auth.tokens.create({ scopes: ["stt:write"], ttl_seconds: 30 });
        expect(minted.token.startsWith("ek-fish-")).toBe(true);
        expect(minted.expires_in).toBe(30);
        expect(minted.scopes).toEqual(["stt:write"]);
        expect(minted.single_use).toBe(true);
        expect(minted.max_session_duration_seconds).toBe(3600);
        // A boolean: a failed toContain would print the token.
        expect(inspect(minted).includes(minted.token)).toBe(false);
    });
});

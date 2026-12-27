/// <reference types="node" />
/**
 * The errors a newcomer meets first say what to do: a refused API key (401), a key without the
 * scope an endpoint needs (403), and no key at all, also when FISH_API_KEY is set but blank.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    APIError,
    DuplexClient,
    FishAudioClient,
    FishAudioError,
    ForbiddenError,
    RealtimeEvents,
    SpeechToTextWebSocket,
    TextToSpeechWebSocket,
    UnauthorizedError,
} from "../src/index.js";
import { startRealtimeServer, type FakeServer } from "./realtimeServer.js";

const CHECK_KEY = "Check your API key: the SDK reads it from the apiKey option or the FISH_API_KEY environment variable.";
const CHECK_OPTION = "Check your API key: the SDK reads it from the apiKey option.";
const NO_KEY_IN_OPTION = "Please pass in your FishAudio API Key: the apiKey option is missing or empty.";
const NO_KEY = "Please pass in your FishAudio API Key or export FISH_API_KEY in your environment.";
const NO_SCOPE = "this API key or ephemeral token does not have the required scope for this endpoint";

const servers: Server[] = [];
const realtimeServers: FakeServer[] = [];

afterEach(async () => {
    vi.unstubAllEnvs();
    await Promise.all(realtimeServers.splice(0).map((server) => server.close()));
    for (const server of servers.splice(0)) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
});

type Answer = { status: number; body?: unknown; headers?: Record<string, string | string[]> };

const DUPLEX = { audio: { encoding: "mulaw", sample_rate: 8000 } } as const;

/** The Authorization header of each HTTP request. */
const sent: (string | undefined)[] = [];

async function overHttp({ status, body, headers }: Answer): Promise<APIError> {
    const client = new FishAudioClient({ apiKey: "key", baseUrl: await httpServer({ status, body, headers }) });
    return refusal(client.textToSpeech.convert({ text: "hi" }));
}

async function httpServer({ status, body, headers }: Answer): Promise<string> {
    const server = createServer((request, response) => {
        sent.push(request.headers.authorization);
        request.resume();
        request.on("end", () => {
            response.writeHead(status, { "Content-Type": "application/json", ...headers });
            response.end(body === undefined ? "" : JSON.stringify(body));
        });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function refusal(call: PromiseLike<unknown>): Promise<APIError> {
    return Promise.resolve(call).then(
        () => Promise.reject(new Error("the request did not fail")),
        (error: APIError) => error,
    );
}

async function refusingServer({ status, body, headers = {} }: Answer): Promise<string> {
    const server = await startRealtimeServer(() => {}, {
        refuse: { status, body: JSON.stringify(body), headers: Object.entries(headers).map(([name, value]) => `${name}: ${value}`) },
    });
    realtimeServers.push(server);
    return server.url;
}

type CallOptions = { headers?: Record<string, string | null> };

async function ttsError(client: TextToSpeechWebSocket, options?: CallOptions): Promise<Error> {
    const connection = await client.convertRealtime({ text: "" }, ["Hello."], "s3-pro", options);
    return new Promise((resolve) => connection.on(RealtimeEvents.ERROR, resolve));
}

async function ttsRefused(answer: Answer): Promise<Error> {
    return ttsError(new FishAudioClient({ apiKey: "key", baseUrl: await refusingServer(answer) }).textToSpeech);
}

async function firstError(events: AsyncIterable<unknown>): Promise<Error> {
    try {
        for await (const _event of events) {
            // No events are expected.
        }
    } catch (error) {
        return error as Error;
    }
    throw new Error("the session did not fail");
}

const sttRefused = async (answer: Answer): Promise<Error> =>
    firstError(
        new FishAudioClient({ apiKey: "key", baseUrl: await refusingServer(answer) }).speechToText.convertRealtime({}, [
            new Uint8Array(1280),
        ]),
    );

describe("a 401", () => {
    it.each([
        ["Invalid Token", { "x-fish-error-code": "invalid_api_key" }],
        ["this route requires an api-key or Authorization: Bearer <api key> header", { "x-fish-error-code": "missing_api_key" }],
        ["Invalid token", {}],
    ])("keeps the API's text %j and says where the key comes from", async (message, headers) => {
        const error = await overHttp({ status: 401, body: { status: 401, message }, headers });
        expect(error).toBeInstanceOf(UnauthorizedError);
        expect(error.message).toBe(`HTTP 401: ${message}. ${CHECK_KEY}`);
        expect(error.body).toEqual({ status: 401, message });
        // What Node prints for an error nobody catches.
        expect(inspect(error)).toContain(CHECK_KEY);
    });

    it("adds no second full stop", async () => {
        const body = { message: "This endpoint requires a Fish Audio API key.", code: "unauthorized" };
        expect((await overHttp({ status: 401, body })).message).toBe(`HTTP 401: ${body.message} ${CHECK_KEY}`);
    });

    it.each(["ephemeral_token_expired", "ephemeral_token_already_used", "invalid_ephemeral_token", "account_pending_closure"])(
        "that is not about the API key (%s) stays as the API says it",
        async (code) => {
            const error = await overHttp({ status: 401, body: { message: "m" }, headers: { "x-fish-error-code": code } });
            expect(error.message).toBe("HTTP 401: m");
        },
    );

    it.each([
        ["the header", undefined, { "x-fish-error-code": "invalid_api_key" }],
        ["the body", { reason: "missing_api_key" }, {}],
    ])("with only a code in %s says where the key comes from", async (_name, body, headers) => {
        expect((await overHttp({ status: 401, body, headers })).message).toBe(`HTTP 401: Unauthorized. ${CHECK_KEY}`);
    });

    it("a code in JSON labelled as text does not cost the message its endpoint", async () => {
        const answer = { status: 401, body: { code: "invalid_api_key" }, headers: { "Content-Type": "text/plain" } };
        expect((await overHttp(answer)).message).toBe("HTTP 401: Unauthorized on POST /v1/tts");
    });

    it("without a reason or code from the API, such as a proxy's, stays the status phrase", async () => {
        expect((await overHttp({ status: 401 })).message).toBe("HTTP 401: Unauthorized on POST /v1/tts");
    });

    it("an error built by hand, without a response, keeps its message", () => {
        expect(new UnauthorizedError({ message: "x" }).message).toBe("HTTP 401: x");
    });
});

describe("a 403", () => {
    const headers = { "x-fish-required-scope": "tts:write", "x-fish-error-code": "insufficient_scope" };

    it("names the scope the API says is missing", async () => {
        const error = await overHttp({ status: 403, body: { status: 403, message: NO_SCOPE }, headers });
        expect(error).toBeInstanceOf(ForbiddenError);
        expect(error.message).toBe(`HTTP 403: ${NO_SCOPE}. Missing scope: tts:write.`);
        expect(error.errorCode).toBe("insufficient_scope");
    });

    it("names it also when the body gives no reason", async () => {
        expect((await overHttp({ status: 403, headers })).message).toBe("HTTP 403: Forbidden. Missing scope: tts:write.");
    });

    it.each([
        ["no header", {}],
        ["an empty one", { "x-fish-required-scope": "" }],
        ["text that is not a scope", { "x-fish-required-scope": "see <https://example.com>" }],
        ["one sent twice", { "x-fish-required-scope": ["a", "b"] }],
    ])("stays as it was with %s", async (_name, sent) => {
        expect((await overHttp({ status: 403, body: { message: "m" }, headers: sent })).message).toBe("HTTP 403: m");
    });

    it("another status does not read the header", async () => {
        expect((await overHttp({ status: 400, body: { message: "m" }, headers })).message).toBe("HTTP 400: m");
    });
});

describe.each([
    ["text to speech", ttsRefused],
    ["speech to text", sttRefused],
])("a refused realtime %s connection says the same as HTTP", (_name, refused) => {
    it("for a wrong key", async () => {
        const error = await refused({ status: 401, body: { status: 401, message: "Invalid Token" } });
        expect(error).toBeInstanceOf(UnauthorizedError);
        expect(error.message).toBe(`HTTP 401: Invalid Token. ${CHECK_KEY}`);
    });

    it("for a missing scope", async () => {
        const error = await refused({ status: 403, body: { message: NO_SCOPE }, headers: { "x-fish-required-scope": "stt:write" } });
        expect(error).toBeInstanceOf(ForbiddenError);
        expect(error.message).toBe(`HTTP 403: ${NO_SCOPE}. Missing scope: stt:write.`);
    });
});

describe("no API key", () => {
    it.each([
        ["not set", undefined],
        ["empty", ""],
        ["blank", " \t"],
    ])("FISH_API_KEY %s: the client says how to pass one", (_name, value) => {
        vi.stubEnv("FISH_API_KEY", value);
        for (const options of [undefined, {}, { apiKey: undefined }]) {
            let thrown: unknown;
            try {
                new FishAudioClient(options);
            } catch (error) {
                thrown = error;
            }
            expect(thrown).toBeInstanceOf(FishAudioError);
            expect((thrown as Error).message).toBe(NO_KEY);
        }
    });

    it("an apiKey option is used whatever FISH_API_KEY is", () => {
        vi.stubEnv("FISH_API_KEY", "");
        expect(() => new FishAudioClient({ apiKey: "key" })).not.toThrow();
        expect(() => new FishAudioClient({ apiKey: async () => "key" })).not.toThrow();
    });

    it.each([
        ["an empty string", ""],
        ["a function that gives an empty string", async () => ""],
        ["a function that gives undefined", () => undefined],
    ])("realtime calls with %s as the apiKey option ask for it there, not for FISH_API_KEY, which they do not read", async (_name, apiKey) => {
        vi.stubEnv("FISH_API_KEY", "env-key");
        const client = new FishAudioClient({ apiKey });
        const tts = await client.textToSpeech.convertRealtime({ text: "" }, ["Hello."]).then(
            () => undefined,
            (error: Error) => error,
        );
        const stt = await firstError(client.speechToText.convertRealtime({}, [new Uint8Array(2)]));
        const duplex = await firstError(
            client.duplex.converse(DUPLEX, [new Uint8Array(160)]),
        );
        expect([tts?.message, stt.message, duplex.message]).toEqual([NO_KEY_IN_OPTION, NO_KEY_IN_OPTION, NO_KEY_IN_OPTION]);
        // The classes are the ones these calls have always thrown.
        expect([tts?.constructor, stt.constructor, duplex.constructor]).toEqual([Error, FishAudioError, FishAudioError]);
    });
});

it('an HTTP call with apiKey: "" is sent with that empty key, not the one of FISH_API_KEY', async () => {
    vi.stubEnv("FISH_API_KEY", "env-key");
    const message = "this route requires an api-key or Authorization: Bearer <api key> header";
    const answer = { status: 401, body: { message }, headers: { "x-fish-error-code": "missing_api_key" } };
    const client = new FishAudioClient({ apiKey: "", baseUrl: await httpServer(answer) });
    const error = await refusal(client.textToSpeech.convert({ text: "hi" }));
    // Node trims the space of "Bearer ".
    expect(sent.at(-1)?.trim()).toBe("Bearer");
    expect(error.message).toBe(`HTTP 401: ${message}. ${CHECK_KEY}`);
});

describe("a client made without FishAudioClient, which does not read FISH_API_KEY, does not name it", () => {
    const refused = { status: 401, body: { message: "Invalid Token" }, headers: { "x-fish-error-code": "invalid_api_key" } };
    beforeEach(() => void vi.stubEnv("FISH_API_KEY", "env-key"));

    it("in a 401 over HTTP", async () => {
        const client = new TextToSpeechWebSocket({ apiKey: "key", baseUrl: await httpServer(refused) });
        expect((await refusal(client.convert({ text: "hi" }))).message).toBe(`HTTP 401: Invalid Token. ${CHECK_OPTION}`);
    });

    it("in a refused realtime connection", async () => {
        const options = { apiKey: "key", baseUrl: await refusingServer(refused) };
        const errors = [
            await ttsError(new TextToSpeechWebSocket(options)),
            await firstError(new SpeechToTextWebSocket(options).convertRealtime({}, [new Uint8Array(2)])),
            await firstError(new DuplexClient(options).converse(DUPLEX, [new Uint8Array(160)])),
        ];
        expect(errors.map((error) => error.message)).toEqual(Array(3).fill(`HTTP 401: Invalid Token. ${CHECK_OPTION}`));
    });

    it("when there is no key", async () => {
        const errors = [
            await new TextToSpeechWebSocket({}).convertRealtime({ text: "" }, ["Hello."]).then(
                () => undefined,
                (error: Error) => error,
            ),
            await firstError(new SpeechToTextWebSocket({}).convertRealtime({}, [new Uint8Array(2)])),
            await firstError(new DuplexClient({}).converse(DUPLEX, [new Uint8Array(160)])),
        ];
        expect(errors.map((error) => error?.message)).toEqual(Array(3).fill(NO_KEY_IN_OPTION));
    });
});

describe("a 401 for a credential of the caller's own keeps the API's text alone", () => {
    const refused = { status: 401, body: { message: "Invalid Token" }, headers: { "x-fish-error-code": "invalid_api_key" } };
    const own: [string, Record<string, string | null>][] = [
        ["an Authorization header", { authorization: "Bearer mine" }],
        ["an Authorization header that has the same key", { Authorization: "Bearer key" }],
        ["Authorization removed", { Authorization: null }],
        ["an api-key header", { "Api-Key": "mine" }],
    ];

    it.each(own)("over HTTP, with %s on the call", async (_name, headers) => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl: await httpServer(refused) });
        expect((await refusal(client.voices.get("abc", { headers }))).message).toBe("HTTP 401: Invalid Token");
    });

    it.each(own)("in realtime, with %s on the call", async (_name, headers) => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl: await refusingServer(refused) });
        const errors = [
            await ttsError(client.textToSpeech, { headers }),
            await firstError(client.speechToText.convertRealtime({}, [new Uint8Array(2)], { headers })),
            await firstError(client.duplex.converse(DUPLEX, [new Uint8Array(160)], { headers })),
        ];
        expect(errors.map((error) => error.message)).toEqual(Array(3).fill("HTTP 401: Invalid Token"));
    });

    it("in realtime, reading the caller's headers no second time: a function there may change or revoke them", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl: await refusingServer(refused) });
        const revocable = (): { headers: Record<string, any> } => {
            const { proxy, revoke } = Proxy.revocable<Record<string, any>>(
                { Authorization: () => (revoke(), "Bearer mine") },
                {},
            );
            return { headers: proxy };
        };
        const errors = [
            await ttsError(client.textToSpeech, revocable()),
            await firstError(client.speechToText.convertRealtime({}, [new Uint8Array(2)], revocable())),
            await firstError(client.duplex.converse(DUPLEX, [new Uint8Array(160)], revocable())),
        ];
        expect(errors.map((error) => error.message)).toEqual(Array(3).fill("HTTP 401: Invalid Token"));
    });

    it("but a key with a line break at its end, which is sent without it, is the SDK's", async () => {
        const options = { apiKey: "key\n", baseUrl: await refusingServer(refused) };
        const client = new FishAudioClient(options);
        const errors = [
            await refusal(new FishAudioClient({ ...options, baseUrl: await httpServer(refused) }).voices.get("abc")),
            await ttsError(client.textToSpeech),
            await firstError(client.speechToText.convertRealtime({}, [new Uint8Array(2)])),
            await firstError(client.duplex.converse(DUPLEX, [new Uint8Array(160)])),
        ];
        expect(errors.map((error) => error.message)).toEqual(Array(4).fill(`HTTP 401: Invalid Token. ${CHECK_KEY}`));
    });

    it("but an api-key header of the client that the call empties, in any spelling, does not count", async () => {
        const options = { apiKey: "key", headers: { "Api-Key": "other" } };
        const headers = { "api-key": "" };
        const http = new FishAudioClient({ ...options, baseUrl: await httpServer(refused) });
        expect((await refusal(http.voices.get("abc", { headers }))).message).toBe(`HTTP 401: Invalid Token. ${CHECK_KEY}`);
        const realtime = new FishAudioClient({ ...options, baseUrl: await refusingServer(refused) });
        expect((await ttsError(realtime.textToSpeech, { headers })).message).toBe(`HTTP 401: Invalid Token. ${CHECK_KEY}`);
    });

    it("but an empty api-key header, which the API skips for the SDK's key, does not count", async () => {
        const headers = { "api-key": "" };
        const http = new FishAudioClient({ apiKey: "key", headers, baseUrl: await httpServer(refused) });
        expect((await refusal(http.voices.get("abc"))).message).toBe(`HTTP 401: Invalid Token. ${CHECK_KEY}`);
        const realtime = new FishAudioClient({ apiKey: "key", headers, baseUrl: await refusingServer(refused) });
        expect((await ttsError(realtime.textToSpeech)).message).toBe(`HTTP 401: Invalid Token. ${CHECK_KEY}`);
    });

    it("with an api-key header of the client", async () => {
        const headers = { "api-key": "mine" };
        const http = new FishAudioClient({ apiKey: "key", headers, baseUrl: await httpServer(refused) });
        expect((await refusal(http.voices.get("abc"))).message).toBe("HTTP 401: Invalid Token");
        const realtime = new FishAudioClient({ apiKey: "key", headers, baseUrl: await refusingServer(refused) });
        expect((await ttsError(realtime.textToSpeech)).message).toBe("HTTP 401: Invalid Token");
    });

    it("with the Authorization header of a client that has no apiKey", async () => {
        const options = { headers: { Authorization: "Bearer mine" }, baseUrl: await httpServer(refused) };
        expect((await refusal(new TextToSpeechWebSocket(options).convert({ text: "hi" }))).message).toBe("HTTP 401: Invalid Token");
    });

    it("but an Authorization header of a client with an apiKey, which the key replaces, does not count", async () => {
        const options = { apiKey: "key", headers: { Authorization: "Bearer mine" }, baseUrl: await httpServer(refused) };
        const error = await refusal(new FishAudioClient(options).voices.get("abc"));
        expect(sent.at(-1)).toBe("Bearer key");
        expect(error.message).toBe(`HTTP 401: Invalid Token. ${CHECK_KEY}`);
    });
});

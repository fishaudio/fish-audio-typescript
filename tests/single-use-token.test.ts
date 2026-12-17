/// <reference types="node" />
/**
 * A request made with a one-time `ek-fish-` token is sent once. The API spends the
 * token on its first request, before it checks limits or forwards it, so a second
 * attempt after a 408, 429, 5xx or a broken connection only gets 401
 * `ephemeral_token_already_used` and hides the first error. The rule is decided in
 * the shared core from what each attempt sends, wherever the token came from.
 * A real HTTP server stands in for the API.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FishAudioClient, FishAudioConnectionError, FishAudioError } from "../src/index.js";

const EK = "ek-fish-0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";
const SK = "sk-fish-long-lived";

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

let server: Server;
let baseUrl: string;
let seen: { url: string; headers: IncomingMessage["headers"] }[] = [];
let reply: Handler;

beforeAll(async () => {
    server = createServer((request, response) => {
        request.resume();
        request.on("end", () => {
            seen.push({ url: request.url!, headers: request.headers });
            reply(request, response);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const savedEnv = process.env.FISH_API_KEY;
beforeEach(() => {
    seen = [];
    reply = refused(503);
});
afterEach(() => {
    if (savedEnv === undefined) {
        delete process.env.FISH_API_KEY;
    } else {
        process.env.FISH_API_KEY = savedEnv;
    }
});

/** The gateway's answer: a status, its reason in the body and in `x-fish-error-code`, no wait. */
const refused =
    (status: number, code = "upstream_unavailable"): Handler =>
    (_q, r) => {
        r.writeHead(status, { "Content-Type": "application/json", "Retry-After": "0", "x-fish-error-code": code });
        r.end(JSON.stringify({ status, message: `refused with ${code}` }));
    };
const drop: Handler = (request) => request.socket.destroy();

const client = (options: FishAudioClient.Options = {}) => new FishAudioClient({ baseUrl, apiKey: EK, ...options });
const audio = () => new File([Uint8Array.of(1, 2)], "a.wav", { type: "audio/wav" });
const failure = (call: PromiseLike<unknown>) => Promise.resolve(call).then(() => expect.unreachable("resolved"), (e: unknown) => e);

/** What a caller reads from a status error. */
function seenByCaller(error: unknown) {
    const e = error as FishAudioError;
    return {
        class: e.constructor.name,
        statusCode: e.statusCode,
        message: e.message,
        body: e.body,
        reason: e.reason,
        code: e.rawResponse?.headers.get("x-fish-error-code"),
    };
}

const CALLS = [
    ["textToSpeech.convert()", (fish: FishAudioClient, o?: FishAudioClient.RequestOptions) => fish.textToSpeech.convert({ text: "hi" }, "s3-pro", o)],
    ["speechToText.convert()", (fish: FishAudioClient, o?: FishAudioClient.RequestOptions) => fish.speechToText.convert({ audio: audio(), model: "transcribe-2-pro" }, o)],
    ["voices.ivc.create()", (fish: FishAudioClient, o?: FishAudioClient.RequestOptions) => fish.voices.ivc.create({ title: "t", voices: [audio()] }, o)],
    ["voices.get()", (fish: FishAudioClient, o?: FishAudioClient.RequestOptions) => fish.voices.get("v1", o)],
    ["agents.sessions.get()", (fish: FishAudioClient, o?: FishAudioClient.RequestOptions) => fish.agents.sessions.get("s", o)],
    ["client.request() GET", (fish: FishAudioClient, o?: FishAudioClient.RequestOptions) => fish.request("GET", "/v1/x", {}, o)],
] as const;

describe("a request made with an ek-fish- token", () => {
    it.each([408, 429, 503])("is sent once on %i, and the caller gets the first error as it came", async (status) => {
        reply = refused(status, "concurrency_limit_exceeded");
        const once = await failure(CALLS[0][1](client()));
        expect(seen).toHaveLength(1);

        // The same answer to a key that may be sent again, with retries off: the same error.
        seen = [];
        const control = await failure(CALLS[0][1](client({ apiKey: SK, maxRetries: 0 })));
        expect(seen).toHaveLength(1);
        expect(seenByCaller(once)).toEqual(seenByCaller(control));
        expect(seenByCaller(once)).toMatchObject({ statusCode: status, code: "concurrency_limit_exceeded" });
    });

    it.each(CALLS)("%s is sent once on a 503, also with maxRetries: 5 on the call and on the client", async (_name, call) => {
        await failure(call(client({ maxRetries: 5 }), { maxRetries: 5 }));
        expect(seen).toHaveLength(1);
    });

    it("a read whose connection breaks is sent once, with the connection error; with another key it is sent again", async () => {
        reply = drop;
        expect(await failure(client().voices.get("v1"))).toBeInstanceOf(FishAudioConnectionError);
        expect(seen).toHaveLength(1);
        seen = [];
        expect(await failure(client({ apiKey: SK }).voices.get("v1"))).toBeInstanceOf(FishAudioConnectionError);
        expect(seen).toHaveLength(3);
    });

    it.each([
        ["FISH_API_KEY", () => ((process.env.FISH_API_KEY = EK), new FishAudioClient({ baseUrl })), undefined],
        ["the call's apiKey, on a client with another key", () => client({ apiKey: SK }), { apiKey: EK }],
        ["an apiKey function", () => client({ apiKey: async () => EK }), undefined],
        ["the call's Authorization header", () => client({ apiKey: SK }), { headers: { Authorization: `bearer  ${EK}` } }],
        ["an Authorization header with whitespace before it", () => client({ apiKey: SK }), { headers: { Authorization: `\t Bearer ${EK}` } }],
        ["the call's api-key header", () => client({ apiKey: SK }), { headers: { "Api-Key": EK } }],
        ["a token query parameter", () => client({ apiKey: SK }), { queryParams: { token: EK } }],
    ] as const)("is sent once when the token comes from %s", async (_name, make, options) => {
        await failure(make().textToSpeech.convert({ text: "hi" }, "s3-pro", options));
        expect(seen).toHaveLength(1);
        const { url, headers } = seen[0]!;
        expect(`${headers.authorization} ${headers["api-key"]} ${url}`).toContain(EK);
    });
});

describe("a request made with any other key is sent again as before", () => {
    it.each(CALLS)("%s: three times in all on a lasting 503", async (_name, call) => {
        await failure(call(client({ apiKey: SK })));
        expect(seen).toHaveLength(3);
    });

    it("an ek-fish- client whose call passes a long-lived key", async () => {
        await failure(client().textToSpeech.convert({ text: "hi" }, "s3-pro", { apiKey: SK }));
        expect(seen).toHaveLength(3);
        expect(seen.every(({ headers }) => headers.authorization === `Bearer ${SK}`)).toBe(true);
    });

    it("an ek-fish- bearer under a long-lived api-key header, which the API reads first", async () => {
        await failure(client().textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { "Api-Key": SK } }));
        expect(seen).toHaveLength(3);
    });

    it("a key function that changes to an ek-fish- token stops at the attempt that sent it", async () => {
        const keys = [SK, EK, SK];
        await failure(client({ apiKey: () => keys.shift() }).textToSpeech.convert({ text: "hi" }, "s3-pro"));
        expect(seen.map(({ headers }) => headers.authorization)).toEqual([`Bearer ${SK}`, `Bearer ${EK}`]);
    });
});

it("audio on a success is the stream it was: one request, the bytes as sent", async () => {
    reply = (_q, r) => {
        r.writeHead(200, { "Content-Type": "audio/mpeg" });
        r.end(Buffer.from("ID3-audio"));
    };
    const stream = await client().textToSpeech.convert({ text: "hi" }, "s3-pro");
    expect(Buffer.from(await new Response(stream).arrayBuffer()).toString()).toBe("ID3-audio");
    expect(seen).toHaveLength(1);
});

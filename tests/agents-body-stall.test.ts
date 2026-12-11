/// <reference types="node" />
/**
 * `timeoutInSeconds` in `client.agents` and `client.request()` runs until the
 * last byte of the response, not only until its status and headers. A server
 * that sends 200 and its headers and then stalls, with no body or half a body,
 * must not keep the call waiting.
 */
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FishAudioClient, FishAudioTimeoutError, ServerError } from "../src/index.js";

type Reply = (res: ServerResponse, attempt: number) => void;

let server: Server;
let baseUrl: string;
let reply: Reply;
let attempts: number;

beforeAll(async () => {
    server = createServer((_req, res) => {
        attempts += 1;
        reply(res, attempts);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
    attempts = 0;
});

/** 200 and its headers, then nothing more: the body never ends. */
const stallAfterHeaders =
    (part: string): Reply =>
    (res) => {
        res.writeHead(200, { "content-type": "application/json", "content-length": "1000" });
        // Without a write, Node holds the headers back; send them now.
        res.flushHeaders();
        if (part) {
            res.write(part);
        }
    };

const calls: Record<string, (client: FishAudioClient) => Promise<unknown>> = {
    "a JSON read (agents.sessions.list)": (client) => client.agents.sessions.list({ agent_id: "agent" }),
    "a no-content write (agents.delete)": (client) => client.agents.delete("agent"),
    "client.request()": (client) => client.request("GET", "/v1/anything"),
    "client.request().withRawResponse()": (client) => client.request("GET", "/v1/anything").withRawResponse(),
};

describe.each([
    ["no body", ""],
    ["half a JSON body", '{"items":[{"session_id":"s'],
])("headers, then %s", (_name, part) => {
    it.each(Object.entries(calls))("%s fails with the timeout, once", async (_call, call) => {
        reply = stallAfterHeaders(part);
        // Default maxRetries: a timeout is not retried, so one attempt.
        const client = new FishAudioClient({ apiKey: "key", baseUrl, timeoutInSeconds: 1 });
        const started = Date.now();
        const error = await call(client).catch((e: unknown) => e);
        const elapsed = Date.now() - started;
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect(elapsed).toBeGreaterThanOrEqual(900);
        expect(elapsed).toBeLessThan(5_000);
        expect(attempts).toBe(1);
    });
});

it("each attempt has its own timer", async () => {
    // The first attempt uses most of the 1 s before its 503; the retry then
    // stalls after its headers and gets a full second of its own.
    reply = (res, attempt) => {
        if (attempt === 1) {
            setTimeout(() => res.writeHead(503).end(), 700);
        } else {
            stallAfterHeaders("")(res, attempt);
        }
    };
    const client = new FishAudioClient({ apiKey: "key", baseUrl, timeoutInSeconds: 1 });
    const started = Date.now();
    const error = await client.agents.sessions.list({ agent_id: "agent" }).catch((e: unknown) => e);
    const elapsed = Date.now() - started;
    expect(error).toBeInstanceOf(FishAudioTimeoutError);
    expect(attempts).toBe(2);
    expect(elapsed).toBeGreaterThanOrEqual(1_600);
});

it("an error status whose body stalls is reported, with the timeout as cause, and not sent again", async () => {
    reply = (res) => {
        res.writeHead(503, { "content-type": "application/json", "content-length": "1000" });
        res.flushHeaders();
    };
    const client = new FishAudioClient({ apiKey: "key", baseUrl, timeoutInSeconds: 1 });
    const error = await client.agents.sessions.list({ agent_id: "agent" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect((error as ServerError).statusCode).toBe(503);
    expect((error as Error).cause).toBeInstanceOf(FishAudioTimeoutError);
    expect(attempts).toBe(1);
});

/** What a caller sees of an error: enough to compare with the release before. */
function shape(error: unknown): unknown {
    const e = error as Error & { cause?: unknown; statusCode?: number };
    return { class: e?.constructor?.name, name: e?.name, message: e?.message, statusCode: e?.statusCode, cause: (e?.cause as Error | undefined)?.message };
}

// The same errors as when the body was read with response.arrayBuffer() (main at 456e786).
describe("an abort or a broken connection while the body is read", () => {
    const read = (client: FishAudioClient, signal: AbortSignal) => client.agents.sessions.list({ agent_id: "agent" }, { abortSignal: signal });
    const raw = (client: FishAudioClient, signal: AbortSignal) => client.request("GET", "/v1/anything", {}, { abortSignal: signal }).withRawResponse();

    it.each([
        ["a JSON read", read],
        ["client.request().withRawResponse()", raw],
    ] as const)("%s: the caller's abort", async (_name, call) => {
        reply = stallAfterHeaders('{"items":[');
        const controller = new AbortController();
        const client = new FishAudioClient({ apiKey: "key", baseUrl, timeoutInSeconds: 10 });
        setTimeout(() => controller.abort(), 200);
        const error = await call(client, controller.signal).catch((e: unknown) => e);
        expect(shape(error)).toMatchSnapshot();
        expect(attempts).toBe(1);
    });

    it.each([
        ["a JSON read", read],
        ["client.request().withRawResponse()", raw],
    ] as const)("%s: the connection is cut in the body", async (_name, call) => {
        reply = (res) => {
            res.writeHead(200, { "content-type": "application/json", "content-length": "1000" });
            res.write('{"items":[');
            setTimeout(() => res.destroy(), 50);
        };
        const client = new FishAudioClient({ apiKey: "key", baseUrl, maxRetries: 0 });
        const error = await call(client, new AbortController().signal).catch((e: unknown) => e);
        expect(shape(error)).toMatchSnapshot();
    });

    it("an error status whose body is cut keeps the status", async () => {
        reply = (res) => {
            res.writeHead(503, { "content-type": "application/json", "content-length": "1000" });
            res.write('{"message":');
            setTimeout(() => res.destroy(), 50);
        };
        const client = new FishAudioClient({ apiKey: "key", baseUrl, maxRetries: 0 });
        const error = await read(client, new AbortController().signal).catch((e: unknown) => e);
        expect(shape(error)).toMatchSnapshot();
    });
});

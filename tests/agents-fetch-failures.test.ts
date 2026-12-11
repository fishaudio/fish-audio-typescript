/// <reference types="node" />
/**
 * How `client.agents` reports failures that come from Node's fetch itself,
 * against a real local server:
 * - Node's own limits (300 s without headers or without body data by default)
 *   end a call with `FishAudioTimeoutError`, which is not retried, as the SDK's
 *   own timeout. The test lowers them as a user would, through the global
 *   dispatcher that undici's `setGlobalDispatcher` sets.
 * - A write whose connection never opened says nothing about the API having
 *   processed it; a write that may have reached the API does.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FishAudioClient, FishAudioConnectionError, FishAudioTimeoutError, ServerError } from "../src/index.js";
import { NOTE } from "./lostNote.js";

const DIAL = { agent_id: "a", phone_number_id: "p", to_number: "+14155550123" };

let server: Server;
let baseUrl: string;
let attempts: number;
let handle: (res: import("node:http").ServerResponse) => void;

beforeAll(async () => {
    server = createServer((req, res) => {
        attempts += 1;
        req.resume();
        handle(res);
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

/** A port nothing listens on. */
async function closedPort(): Promise<number> {
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise((resolve) => probe.close(resolve));
    return port;
}

describe("a limit of Node's fetch", () => {
    const KEY = Symbol.for("undici.globalDispatcher.1");
    type Dispatcher = { close(): Promise<void>; constructor: new (options: object) => Dispatcher };
    const slots = globalThis as unknown as Record<symbol, Dispatcher | undefined>;
    let original: Dispatcher | undefined;

    beforeAll(async () => {
        await fetch("data:,start"); // Node creates its dispatcher on the first fetch.
        original = slots[KEY];
        // Node's own Agent, with limits of 0.5 s instead of 300 s.
        slots[KEY] = new original!.constructor({ headersTimeout: 500, bodyTimeout: 500 });
    });

    afterEach(() => {
        server.closeAllConnections();
    });

    afterAll(async () => {
        await slots[KEY]?.close();
        slots[KEY] = original;
    });

    it.each([
        ["no response headers", "sent no response headers", () => {}],
        [
            "no more of the body",
            "sent no more of its response",
            (res: import("node:http").ServerResponse) => {
                res.writeHead(200, { "content-type": "application/json", "content-length": "100" });
                res.write("{");
            },
        ],
    ])("%s is a timeout, not retried", async (_name, message, reply) => {
        handle = reply;
        // The SDK's own timeout is far longer, and reads are retried by default.
        const client = new FishAudioClient({ apiKey: "key", baseUrl, timeoutInSeconds: 60 });
        const error = await client.agents.sessions.list({ agent_id: "a" }).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect((error as Error).message).toContain(message);
        expect((error as Error).message).toContain("the limit of Node's fetch");
        expect(attempts).toBe(1);
    });
});

describe("the warning that the API may have processed a write", () => {
    it("is left out when the connection was refused", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl: `http://127.0.0.1:${await closedPort()}` });
        const write = await client.agents.delete("a").catch((e: unknown) => e);
        expect(write).toBeInstanceOf(FishAudioConnectionError);
        expect((write as Error).message).not.toMatch(NOTE);
        // Each of the dial's three attempts is refused: none reached the API.
        const dial = await client.agents.calls.create(DIAL).catch((e: unknown) => e);
        expect(dial).toBeInstanceOf(FishAudioConnectionError);
        expect((dial as Error).message).not.toMatch(NOTE);
    });

    it("is given when the connection broke after the request was sent", async () => {
        handle = (res) => res.socket?.destroy();
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        const write = await client.agents.delete("a").catch((e: unknown) => e);
        expect(write).toBeInstanceOf(FishAudioConnectionError);
        expect((write as Error).message).toMatch(/\. It may already be deleted; sending it again is safe, and returns 404 if it was\.$/);
        expect(attempts).toBe(1);
    });

    it("is given when an earlier attempt reached the API and the last one was refused", async () => {
        // A second server for this test alone: it answers the first dial with 503, then closes.
        const once = createServer((_req, res) => {
            res.writeHead(503, { connection: "close" }).end();
            once.close();
        });
        await new Promise<void>((resolve) => once.listen(0, "127.0.0.1", resolve));
        const client = new FishAudioClient({ apiKey: "key", baseUrl: `http://127.0.0.1:${(once.address() as AddressInfo).port}` });
        const dial = await client.agents.calls.create(DIAL, { maxRetries: 1 }).catch((e: unknown) => e);
        expect(dial).toBeInstanceOf(FishAudioConnectionError);
        expect(dial).not.toBeInstanceOf(ServerError);
        // The SDK made the key, so the note is not that of a key the caller can send again.
        expect((dial as Error).message).toMatch(/\. The API may have processed POST \/v1\/agent\/phone-calls: check before you send it again\.$/);
    });
});

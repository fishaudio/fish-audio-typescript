/// <reference types="node" />
/**
 * The caller's abort signal and `timeoutInSeconds` cover the header functions
 * (an API key function included) as well as the request: one budget per
 * attempt. A call stopped while a header function is pending fails as a call
 * stopped during the request does, and nothing is sent afterwards.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FishAudioClient, FishAudioError, FishAudioTimeoutError } from "../src/index.js";

let server: Server;
let baseUrl: string;
/** Requests that reached the server. Each is left unanswered, like a stalled API. */
let received = 0;

beforeAll(async () => {
    server = createServer((request) => {
        received++;
        request.resume();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);
beforeEach(() => {
    received = 0;
    unhandled.length = 0;
    process.on("unhandledRejection", onUnhandled);
});
afterEach(() => {
    process.off("unhandledRejection", onUnhandled);
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const never = () => new Promise<string>(() => {});

/** The call's error, or "pending" if it has not failed within `ms`. */
async function failureWithin(call: Promise<unknown>, ms: number): Promise<unknown> {
    return Promise.race([call.then(() => "resolved", (error: unknown) => error), sleep(ms).then(() => "pending")]);
}

// A key function, or an ordinary header function, that hangs.
const hanging: [string, (apiKey?: () => Promise<string>) => FishAudioClient][] = [
    ["an API key function", (apiKey = never) => new FishAudioClient({ baseUrl, apiKey })],
    ["a header function", (fn = never) => new FishAudioClient({ baseUrl, apiKey: "k", headers: { "X-Trace": fn } })],
];

describe("stopped during the request (the reference)", () => {
    it("an abort gives FishAudioError 'The user aborted a request'", async () => {
        const controller = new AbortController();
        const call = new FishAudioClient({ baseUrl, apiKey: "k" }).user.get_api_credit({ abortSignal: controller.signal });
        while (received === 0) await sleep(5);
        controller.abort();
        const error = await failureWithin(call, 1000);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error).not.toBeInstanceOf(FishAudioTimeoutError);
        expect((error as Error).message).toBe("The user aborted a request");
    });

    it("a timeout gives FishAudioTimeoutError", async () => {
        const call = new FishAudioClient({ baseUrl, apiKey: "k" }).user.get_api_credit({ timeoutInSeconds: 0.1 });
        const error = await failureWithin(call, 1000);
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect((error as Error).message).toBe(
            "GET /wallet/self/api-credit did not answer within 0.1 s. Pass a larger timeoutInSeconds to wait longer.",
        );
    });
});

describe.each(hanging)("stopped while %s is pending", (_name, client) => {
    it("an abort rejects at once, as during the request", async () => {
        const controller = new AbortController();
        const call = client().user.get_api_credit({ abortSignal: controller.signal });
        await sleep(20);
        controller.abort();
        const error = await failureWithin(call, 200);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error).not.toBeInstanceOf(FishAudioTimeoutError);
        expect((error as Error).message).toBe("The user aborted a request");
    });

    it("timeoutInSeconds rejects, as a slow request does", async () => {
        const call = client().user.get_api_credit({ timeoutInSeconds: 0.1 });
        const error = await failureWithin(call, 600);
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect((error as Error).message).toBe(
            "GET /wallet/self/api-credit did not answer within 0.1 s. Pass a larger timeoutInSeconds to wait longer.",
        );
    });

    it("one timeout covers the function and the request together", async () => {
        const call = client(() => sleep(250).then(() => "late")).user.get_api_credit({ timeoutInSeconds: 0.3 });
        const started = Date.now();
        const error = await failureWithin(call, 1000);
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect(Date.now() - started).toBeLessThan(450);
    });

    it("a function that settles after the abort sends nothing and leaves no unhandled rejection", async () => {
        const controller = new AbortController();
        const resolving = client(() => sleep(300).then(() => "late"));
        const rejecting = client(() => sleep(300).then(() => Promise.reject(new Error("late failure"))));
        const calls = [resolving, rejecting].map((c) => c.user.get_api_credit({ abortSignal: controller.signal }));
        await sleep(20);
        controller.abort();
        for (const call of calls) {
            expect(await failureWithin(call, 200)).toBeInstanceOf(FishAudioError);
        }
        await sleep(400);
        expect(received).toBe(0);
        expect(unhandled).toEqual([]);
    });
});

describe("a promise given as an API key or a header value", () => {
    const rejectsSoon = (message: string, ms: number) => sleep(ms).then(() => Promise.reject(new Error(message)));

    it("rejecting after a call that was aborted before it started leaves no unhandled rejection", async () => {
        const controller = new AbortController();
        controller.abort();
        const call = new FishAudioClient({ baseUrl, apiKey: "k" }).user.get_api_credit({
            abortSignal: controller.signal,
            headers: { "X-Trace": rejectsSoon("late header", 15) },
        });
        expect(await failureWithin(call, 200)).toBeInstanceOf(FishAudioError);
        await sleep(60);
        expect(unhandled).toEqual([]);
    });

    it("rejecting before the SDK awaits it leaves no unhandled rejection", async () => {
        const client = new FishAudioClient({ baseUrl: () => sleep(50).then(() => baseUrl), apiKey: rejectsSoon("vault down", 5) });
        const call = client.user.get_api_credit();
        await sleep(20);
        expect(unhandled).toEqual([]);
        await call.catch(() => {});
    });

    it("still fails the call that awaits it, with its error", async () => {
        const client = new FishAudioClient({ baseUrl: () => sleep(50).then(() => baseUrl), apiKey: rejectsSoon("vault down", 5) });
        await expect(client.user.get_api_credit()).rejects.toThrow("vault down");
        expect(received).toBe(0);
    });
});

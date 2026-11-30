/// <reference types="node" />
/**
 * Header names are case-insensitive. A header set in two places (client
 * options, the SDK, the call) under two spellings went out as one header with
 * both values joined, such as "Authorization: Bearer a, Bearer b", which the
 * Fish Audio API answers with 401. The later place now wins. Everything else
 * works as before: one spelling keeps its position, two spellings in the same
 * place are both sent, and null removes only its own spelling.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FishAudioClient } from "../src/index.js";
import { mergeHeaders } from "../src/core/headers.js";
import { SDK_USER_AGENT } from "../src/core/userAgent.js";

let server: Server;
let baseUrl: string;
const requests: IncomingMessage[] = [];

beforeAll(async () => {
    server = createServer((request, response) => {
        requests.push(request);
        request.resume();
        response.setHeader("Content-Type", "application/json");
        response.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const last = () => requests[requests.length - 1]!.headers;

describe("a header named in two places, in different case", () => {
    it.each(["authorization", "AUTHORIZATION", "Authorization"])(
        "a per-call %s replaces the API key's",
        async (name) => {
            const client = new FishAudioClient({ apiKey: "key", baseUrl });
            await client.user.get_api_credit({ headers: { [name]: "Bearer other" } });
            expect(last().authorization).toBe("Bearer other");
            await client.user.get_api_credit();
            expect(last().authorization).toBe("Bearer key");
        },
    );

    it("the SDK's authorization replaces a client header of another case", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { authorization: "Bearer other" } });
        await client.user.get_api_credit();
        expect(last().authorization).toBe("Bearer key");
    });

    it.each(["user-agent", "USER-AGENT"])("a client %s is appended to the SDK's, once", async (name) => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { [name]: "mine" } });
        await client.user.get_api_credit({ headers: { "User-Agent": "call/1" } });
        expect(last()["user-agent"]).toBe(`${SDK_USER_AGENT} call/1`);
        await client.user.get_api_credit();
        expect(last()["user-agent"]).toBe(`${SDK_USER_AGENT} mine`);
    });

    it("a per-call header replaces the client's", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { "X-Tenant": "a" } });
        await client.user.get_api_credit({ headers: { "x-tenant": "b" } });
        expect(last()["x-tenant"]).toBe("b");
    });

    it("a per-call content-type replaces the body's", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.textToSpeech.convert({ text: "hi" }, "s1", { headers: { "content-type": "application/x-test" } });
        expect(last()["content-type"]).toBe("application/x-test");
    });

    it("a per-call header of another case replaces the client's, also for a list header", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { Accept: "text/plain" } });
        await client.user.get_api_credit({ headers: { accept: "application/json" } });
        expect(last().accept).toBe("application/json");
    });

    it("the replaced supplier does not run", async () => {
        let ran = 0;
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: { "X-Tenant": () => `${++ran}` },
        });
        await client.user.get_api_credit({ headers: { "x-tenant": "b" } });
        expect(ran).toBe(0);
        expect(last()["x-tenant"]).toBe("b");
    });

    it("mergeHeaders keeps the spelling of the place that wins", () => {
        expect(mergeHeaders({ Authorization: "a", "X-One": "1" }, { authorization: "b" })).toEqual({
            "X-One": "1",
            authorization: "b",
        });
    });
});

describe("unchanged from before", () => {
    it("a header replaced under the same spelling keeps its position, so suppliers run in the same order", async () => {
        let token = "old";
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: { "X-Token": "old", "X-Copy": () => token },
        });
        await client.user.get_api_credit({
            headers: {
                "X-Token": () => {
                    token = "fresh";
                    return "fresh";
                },
            },
        });
        expect(last()["x-token"]).toBe("fresh");
        expect(last()["x-copy"]).toBe("fresh");
        expect(Object.keys(mergeHeaders({ A: "1", B: "2" }, { A: "3" }))).toEqual(["A", "B"]);
    });

    it("two spellings in the same place are both sent, joined", async () => {
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: { Accept: "text/plain", accept: "application/json" },
        });
        await client.user.get_api_credit();
        expect(last().accept).toBe("text/plain, application/json");
    });

    it("null removes a header of the same spelling only", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl, headers: { "X-Tenant": "a" } });
        await client.user.get_api_credit({ headers: { "X-Tenant": null } });
        expect(last()["x-tenant"]).toBeUndefined();
        await client.user.get_api_credit({ headers: { "x-tenant": null } });
        expect(last()["x-tenant"]).toBe("a");
    });

    it("a per-call content-type that resolves to null keeps the body's", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.textToSpeech.convert({ text: "hi" }, "s1", { headers: { "content-type": null } });
        expect(last()["content-type"]).toBe("application/msgpack");
    });
});

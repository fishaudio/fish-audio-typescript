/// <reference types="node" />
/**
 * The older calls that now go through the shared core (`src/http/HttpClient.ts`).
 * Each sends on the wire what it sent through the Fern fetcher before the move,
 * and now behaves as `client.agents` reads do: the client's `timeoutInSeconds`
 * and `maxRetries` apply, a redirect is refused, and a lost connection is a
 * `FishAudioConnectionError` that is sent again.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as environments from "../src/environments.js";
import { held } from "../src/http/credentials.js";
import * as core from "../src/core/index.js";
import { authorizationHeader, mergeHeaders, mergeOnlyDefinedHeaders } from "../src/core/headers.js";
import { jsonObject, toFishAudioError } from "../src/api/errors/toFishAudioError.js";
import { NOTE } from "./lostNote.js";
import {
    FishAudioClient,
    FishAudioConnectionError,
    FishAudioError,
    FishAudioTimeoutError,
} from "../src/index.js";

interface Seen {
    at?: number;
    method: string;
    url: string;
    headers: [string, string][];
    body: string;
}

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

let server: Server;
let baseUrl: string;
let seen: Seen[] = [];
let handlers: Handler[] = [];
const ok: Handler = (_request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.end('{"credit":"1"}');
};

beforeAll(async () => {
    server = createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", () => {
            const headers: [string, string][] = [];
            for (let i = 0; i < request.rawHeaders.length; i += 2) {
                headers.push([request.rawHeaders[i]!.toLowerCase(), request.rawHeaders[i + 1]!]);
            }
            seen.push({
                at: Date.now(),
                method: request.method!,
                url: request.url!,
                headers: headers.sort(),
                body: Buffer.concat(chunks).toString(),
            });
            (handlers.shift() ?? ok)(request, response);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
    seen = [];
    handlers = [];
});

/** `user.*` as it was on main before the move (1b305f9), to compare what each sends. */
async function before(
    options: FishAudioClient.Options,
    path: string,
    requestOptions?: FishAudioClient.RequestOptions,
    query: Record<string, unknown> = {},
    operation = `/${path}`,
): Promise<core.WithRawResponse<unknown>> {
    // What the client holds: the options the older calls read from it.
    const _options = held<FishAudioClient.Options>(new FishAudioClient(options));
    const _authHeader = authorizationHeader(requestOptions?.apiKey, _options?.apiKey);
    const _headers: core.Fetcher.Args["headers"] = mergeHeaders(
        _options?.headers,
        mergeOnlyDefinedHeaders({ Authorization: _authHeader }),
        requestOptions?.headers,
    );
    const _response = await core.fetcher({
        url: core.url.join(
            (await core.Supplier.get(_options.baseUrl)) ??
                (await core.Supplier.get(_options.environment)) ??
                environments.FishAudioEnvironment.Production,
            path,
        ),
        method: "GET",
        headers: _headers,
        queryParameters: { ...query, ...requestOptions?.queryParams },
        timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
        ...(requestOptions?.maxRetries != null ? { maxRetries: requestOptions.maxRetries } : {}),
        ...(requestOptions?.abortSignal != null ? { abortSignal: requestOptions.abortSignal } : {}),
    });
    if (_response.ok) {
        return { data: jsonObject(_response.body, _response.rawResponse, `GET ${operation}`), rawResponse: _response.rawResponse };
    }
    throw toFishAudioError(_response.error, _response.rawResponse, `GET ${operation}`);
}

type Options = FishAudioClient.RequestOptions | undefined;
const SEARCH = { title: "a b", tag: ["x", "y"], self: true, page_size: 5, language: ["en", "zh"] };

/** Name, path on the wire, path in messages, the call, and the query the call adds. */
const MOVED: [string, string, string, (c: FishAudioClient, o?: Options) => core.HttpResponsePromise<unknown>, Record<string, unknown>][] = [
    ["user.get_api_credit", "wallet/self/api-credit", "/wallet/self/api-credit", (c, o) => c.user.get_api_credit(o), {}],
    ["user.get_package", "wallet/self/package", "/wallet/self/package", (c, o) => c.user.get_package(o), {}],
    ["voices.get", "model/v%201%2Fx", "/model/{voice_id}", (c, o) => c.voices.get("v 1/x", o), {}],
    ["voices.search", "model", "/model", (c, o) => c.voices.search(SEARCH, o), SEARCH],
];

const CASES: [string, FishAudioClient.Options, FishAudioClient.RequestOptions | undefined][] = [
    ["plain", {}, undefined],
    ["client headers", { headers: { "X-Client": "c", Accept: "application/json" } }, undefined],
    ["key function", { apiKey: async () => "rotated" }, undefined],
    [
        "call options",
        {},
        {
            apiKey: "other",
            headers: { "X-Call": "1", "X-Fn": async () => "f" },
            queryParams: { a: "1", list: ["x", "y"], nested: { k: "v", n: 2 }, b: true },
            timeoutInSeconds: 30,
            maxRetries: 1,
        },
    ],
];

describe.each(MOVED)("%s after the move", (_name, path, operation, call, query) => {
    it.each(CASES)("sends what it sent before: %s", async (_case, options, requestOptions) => {
        const clientOptions = { apiKey: "key", baseUrl, ...options };
        const old = await before(clientOptions, path, requestOptions, query, operation);
        const moved = await call(new FishAudioClient(clientOptions), requestOptions).withRawResponse();
        expect(seen).toHaveLength(2);
        expect({ ...seen[1], at: 0 }).toEqual({ ...seen[0], at: 0 });
        expect(moved.data).toEqual(old.data);
        expect(Object.keys(moved).sort()).toEqual(["data", "rawResponse"]);
        expect(moved.rawResponse.status).toBe(old.rawResponse.status);
        expect(moved.rawResponse.headers.get("content-type")).toBe(old.rawResponse.headers.get("content-type"));
    });

    it.each([
        ["an abort", 499],
        ["a timeout", 499],
        ["a lost connection", 0],
    ] as const)("keeps the stand-in rawResponse of %s, as before (and as elevenlabs-js on an abort)", async (kind, status) => {
        const drop: Handler = (request) => request.socket.destroy();
        const errors: unknown[] = [];
        for (const run of [
            (o: FishAudioClient.RequestOptions) => before({ apiKey: "key", baseUrl }, path, o, query, operation),
            (o: FishAudioClient.RequestOptions) => call(new FishAudioClient({ apiKey: "key", baseUrl }), o),
        ]) {
            const controller = new AbortController();
            if (kind === "an abort") controller.abort();
            handlers = kind === "a lost connection" ? [drop, drop, drop] : [() => {}];
            const options = { maxRetries: 0, abortSignal: controller.signal, timeoutInSeconds: 0.1 };
            errors.push(await run(options).then(() => undefined, (e: unknown) => e));
        }
        for (const error of errors) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as FishAudioError).rawResponse?.status).toBe(status);
        }
    });

    it("returns an HttpResponsePromise, as before", () => {
        const promise = call(new FishAudioClient({ apiKey: "key", baseUrl }));
        expect(promise).toBeInstanceOf(core.HttpResponsePromise);
        return promise;
    });

    it("takes the client's maxRetries (decision D2)", async () => {
        handlers = [(_q, r) => r.writeHead(503).end(), (_q, r) => r.writeHead(503).end()];
        const client = new FishAudioClient({ apiKey: "key", baseUrl, maxRetries: 0 });
        await expect(call(client)).rejects.toMatchObject({ statusCode: 503 });
        expect(seen).toHaveLength(1);
        handlers = [(_q, r) => r.writeHead(503, { "Retry-After": "0" }).end()];
        await call(client, { maxRetries: 1 });
        expect(seen).toHaveLength(3);
    });

    it("takes the client's timeoutInSeconds (decision D2)", async () => {
        handlers = [() => {}];
        const client = new FishAudioClient({ apiKey: "key", baseUrl, timeoutInSeconds: 0.1, maxRetries: 0 });
        const error = await call(client).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect((error as Error).message).toBe(
            `GET ${operation} did not answer within 0.1 s. Pass a larger timeoutInSeconds to wait longer.`,
        );
    });

    it("refuses a redirect and names where it points (decision D3)", async () => {
        handlers = [(_q, r) => r.writeHead(302, { Location: "https://elsewhere.test/v1/x?token=secret" }).end()];
        const error = await call(new FishAudioClient({ apiKey: "key", baseUrl })).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error).toMatchObject({ statusCode: 302 });
        expect((error as Error).message).toBe(
            `HTTP 302: GET ${operation} is redirected to https://elsewhere.test/v1/x, which the SDK does not follow. Check baseUrl.`,
        );
        expect(seen).toHaveLength(1);
    });

    it("sends again after a lost connection, and reports one as FishAudioConnectionError", async () => {
        const drop: Handler = (request) => request.socket.destroy();
        handlers = [drop];
        await call(new FishAudioClient({ apiKey: "key", baseUrl }));
        expect(seen).toHaveLength(2);
        seen = [];
        handlers = [drop, drop, drop];
        const error = await call(new FishAudioClient({ apiKey: "key", baseUrl })).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(FishAudioConnectionError);
        expect((error as Error).message).not.toMatch(NOTE);
        expect(seen).toHaveLength(3);
    });

    it("fails at once when the API asks for a wait of more than 60 s", async () => {
        handlers = [(_q, r) => r.writeHead(429, { "Retry-After": "61" }).end()];
        await expect(call(new FishAudioClient({ apiKey: "key", baseUrl }))).rejects.toMatchObject({
            statusCode: 429,
            retryAfter: 61,
        });
        expect(seen).toHaveLength(1);
    });

    it("waits for X-RateLimit-Reset, as before, up to 60 s", async () => {
        const reset = (seconds: number) => String(Math.ceil(Date.now() / 1000) + seconds);
        let at = 0;
        handlers = [
            (_q, r) => {
                const value = reset(2);
                at = Number(value) * 1000;
                r.writeHead(429, { "X-RateLimit-Reset": value }).end();
            },
        ];
        await call(new FishAudioClient({ apiKey: "key", baseUrl }));
        expect(seen).toHaveLength(2);
        expect(seen[1]!.at).toBeGreaterThanOrEqual(at - 20);
        seen = [];
        handlers = [(_q, r) => r.writeHead(429, { "X-RateLimit-Reset": reset(120) }).end()];
        const error = (await call(new FishAudioClient({ apiKey: "key", baseUrl })).catch((e: unknown) => e)) as FishAudioError;
        expect(error.statusCode).toBe(429);
        // The wait is on the error, as for a Retry-After over 60 s.
        expect(error.retryAfter).toBeGreaterThanOrEqual(118);
        expect(error.retryAfter).toBeLessThanOrEqual(121);
        expect(seen).toHaveLength(1);
    });

    it("keeps the stand-in rawResponse (status 0) of a header the SDK refuses before sending, as before", async () => {
        const options = { headers: { "X-Bad": "line\nbreak" } };
        const old = await before({ apiKey: "key", baseUrl }, path, options).catch((e: unknown) => e);
        const moved = await call(new FishAudioClient({ apiKey: "key", baseUrl }), options).catch((e: unknown) => e);
        for (const error of [old, moved]) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as FishAudioError).rawResponse?.status).toBe(0);
        }
        expect(seen).toHaveLength(0);
    });

    it("resolves a 304 to a conditional request with no data, as before", async () => {
        const options = { headers: { "If-None-Match": '"v1"' } };
        const results = [];
        for (const run of [
            () => before({ apiKey: "key", baseUrl }, path, options),
            () => call(new FishAudioClient({ apiKey: "key", baseUrl }), options).withRawResponse(),
        ]) {
            handlers = [(_q, r) => r.writeHead(304, { ETag: '"v1"' }).end()];
            results.push(await run());
        }
        for (const { data, rawResponse } of results) {
            expect(data).toBeUndefined();
            expect(rawResponse.status).toBe(304);
        }
        expect(seen.map((s) => s.headers.find(([name]) => name === "if-none-match")?.[1])).toEqual(['"v1"', '"v1"']);
    });
});

describe("the shared core, as the older calls did it", () => {
    it("voices.search sends the search as it was when called, as before", async () => {
        const search: { title: string } = { title: "one" };
        const pending = new FishAudioClient({ apiKey: "key", baseUrl }).voices.search(search);
        search.title = "two";
        await pending;
        expect(seen[0]!.url).toBe("/model?title=one");
    });

    it("an error of an API key function keeps its own message, as before", async () => {
        const apiKey = () => {
            throw new Error("refresh failed", { cause: new Error("inner detail") });
        };
        for (const run of [
            () => before({ apiKey, baseUrl }, "model/v"),
            () => new FishAudioClient({ apiKey, baseUrl }).voices.get("v"),
        ]) {
            const error = await run().catch((e: unknown) => e);
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as Error).message).toBe("refresh failed");
        }
    });

    it("keeps a query of baseUrl and adds the path to its path", async () => {
        const options = { apiKey: "key", baseUrl: `${baseUrl}/api?tenant=a` };
        await before(options, "wallet/self/package");
        await new FishAudioClient(options).user.get_package();
        expect(seen.map((s) => s.url)).toEqual(["/api/wallet/self/package?tenant=a", "/api/wallet/self/package?tenant=a"]);
    });

    it("runs header functions one after another, in order", async () => {
        let token = "stale";
        const client = new FishAudioClient({
            apiKey: "key",
            baseUrl,
            headers: {
                "X-Token": async () => {
                    await new Promise((done) => setTimeout(done, 20));
                    token = "fresh";
                    return token;
                },
            },
        });
        await client.user.get_package({ headers: { "X-Copy": () => token } });
        expect(seen[0]!.headers).toContainEqual(["x-copy", "fresh"]);
    });
});

describe("query values on the shared core", () => {
    it("are encoded as the older fetcher encodes them (a space is %20); null is left out", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.user.get_package({ queryParams: { s: "a b+c&d", gone: null } });
        expect(seen[0]!.url).toBe("/wallet/self/package?s=a%20b%2Bc%26d");
    });

    it("a plain object is sent as name[key], as the older calls send it; null and undefined are left out", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl });
        await client.request("GET", "/v1/x", { query: { filter: { a: "1", b: [2, 3] }, gone: null, skip: undefined } });
        expect(decodeURIComponent(seen[0]!.url)).toBe("/v1/x?filter[a]=1&filter[b]=2&filter[b]=3");
    });
});

/// <reference types="node" />
/**
 * `textToSpeech.convert()` on the shared core (`src/http/HttpClient.ts`), block E
 * stage 5. It sends on the wire what it sent through the Fern fetcher in release
 * 0.13.x, returns the audio as a stream at the response headers as before, and is
 * sent again on 408, 429 and 5xx as before (decision D1), but never after a lost
 * connection or a timeout, as 0.13.x did not either. As the other moved calls:
 * the client's `timeoutInSeconds` and `maxRetries` apply (D2), and a redirect is
 * refused (D3). The audio is the response body itself, as before, so an error
 * while it is read is the runtime's own, as before.
 *
 * `mainConvert` below is the method as it is on main (889a019), unchanged but for
 * `this`; it still runs on the Fern fetcher, which this stage does not touch.
 * With the method of main in place of the moved one, every parity test here
 * passes as well, but for the errors before the headers that the moved call now
 * reports as `FishAudioConnectionError` or with a new timeout message.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { getEventListeners } from "node:events";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as environments from "../src/environments.js";
import * as core from "../src/core/index.js";
import { authorizationHeader, handleRejectionsLater, mergeHeaders, mergeOnlyDefinedHeaders } from "../src/core/headers.js";
import { toFishAudioError } from "../src/api/errors/toFishAudioError.js";
import { checkingModel } from "../src/api/resources/deprecatedModels.js";
import { checkBodyFieldOptions } from "../src/http/extraFields.js";
import { serializeTtsRequest } from "../src/api/resources/textToSpeech/serialize.js";
import type { TTSRequest } from "../src/api/resources/textToSpeech/requests/TTSRequest.js";
import { FishAudioClient, FishAudioConnectionError, FishAudioError, FishAudioTimeoutError, ServerError } from "../src/index.js";
import { NOTE } from "./lostNote.js";

interface Seen {
    at: number;
    method: string;
    url: string;
    headers: [string, string][];
    body: Buffer;
}

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

let server: Server;
let baseUrl: string;
let seen: Seen[] = [];
let handlers: Handler[] = [];
let reply: Handler;
const open = new Set<ServerResponse>();

beforeAll(async () => {
    server = createServer((request, response) => {
        open.add(response);
        response.on("close", () => open.delete(response));
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", () => {
            const headers: [string, string][] = [];
            for (let i = 0; i < request.rawHeaders.length; i += 2) {
                headers.push([request.rawHeaders[i]!.toLowerCase(), request.rawHeaders[i + 1]!]);
            }
            seen.push({ at: Date.now(), method: request.method!, url: request.url!, headers: headers.sort(), body: Buffer.concat(chunks) });
            (handlers.shift() ?? reply)(request, response);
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
    for (const response of open) {
        response.destroy();
    }
    seen = [];
    handlers = [];
    reply = audio();
});

const CHUNKS = [Buffer.from("ID3-first-chunk"), Buffer.alloc(3000, 7), Buffer.from("last")];

/** Audio in chunks, each written on its own after `gap` ms. */
const audio =
    (chunks: Buffer[] = CHUNKS, gap = 5, headers: Record<string, string> = {}): Handler =>
    (_q, r) => {
        r.writeHead(200, { "Content-Type": "audio/mpeg", "X-Request-Id": "req-1", ...headers });
        r.flushHeaders();
        let i = 0;
        const next = () => {
            if (i === chunks.length) {
                r.end();
                return;
            }
            r.write(chunks[i++]);
            setTimeout(next, gap);
        };
        next();
    };
const json =
    (body: unknown, status = 200, headers: Record<string, string> = {}): Handler =>
    (_q, r) => {
        r.writeHead(status, { "Content-Type": "application/json", ...headers });
        r.end(JSON.stringify(body));
    };
const empty =
    (status: number, headers: Record<string, string> = {}): Handler =>
    (_q, r) =>
        r.writeHead(status, headers).end();
const drop: Handler = (request) => request.socket.destroy();
/** Headers and the first chunk, then the connection breaks. */
const breaks: Handler = (_q, r) => {
    r.writeHead(200, { "Content-Type": "audio/mpeg" });
    r.write(CHUNKS[0]);
    setTimeout(() => r.socket?.destroy(), 30);
};
/** Headers and the first chunk, then nothing. */
const stalls: Handler = (_q, r) => {
    r.writeHead(200, { "Content-Type": "audio/mpeg" });
    r.write(CHUNKS[0]);
};

// ---------------------------------------------------------------- Release 0.13.x

type Options = FishAudioClient.RequestOptions & { additionalBodyParameters?: Record<string, unknown> };
type Raw = core.WithRawResponse<ReadableStream<Uint8Array>>;

function mainOptions(clientOptions: FishAudioClient.Options): FishAudioClient.Options {
    return (new FishAudioClient(clientOptions) as unknown as { _options: FishAudioClient.Options })._options;
}

/** `textToSpeech.convert()` of release 0.13.x (main 889a019). */
async function mainConvert(
    clientOptions: FishAudioClient.Options,
    request: TTSRequest,
    backend: string = "s3-pro",
    requestOptions?: Options,
): Promise<Raw> {
    const _options = mainOptions(clientOptions);
    handleRejectionsLater(requestOptions?.headers);
    checkBodyFieldOptions(requestOptions);
    const _authHeader = authorizationHeader(requestOptions?.apiKey, _options?.apiKey);
    let _headers: core.Fetcher.Args["headers"] = mergeHeaders(
        _options?.headers,
        mergeOnlyDefinedHeaders({ Authorization: _authHeader, model: backend }),
        requestOptions?.headers,
    );
    _headers = checkingModel("tts", _headers);
    const body = await serializeTtsRequest(request, requestOptions?.additionalBodyParameters);
    const _response = await core.fetcher<ReadableStream<Uint8Array>>({
        url: core.url.join(
            (await core.Supplier.get(_options.baseUrl)) ??
                (await core.Supplier.get(_options.environment)) ??
                environments.FishAudioEnvironment.Production,
            `v1/tts`,
        ),
        method: "POST",
        headers: _headers,
        contentType: "application/msgpack",
        queryParameters: { ...requestOptions?.queryParams },
        requestType: "bytes",
        body: body,
        responseType: "streaming",
        timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
        ...(requestOptions?.maxRetries != null ? { maxRetries: requestOptions.maxRetries } : {}),
        ...(requestOptions?.abortSignal != null ? { abortSignal: requestOptions.abortSignal } : {}),
    });
    if (_response.ok) {
        return { data: _response.body, rawResponse: _response.rawResponse };
    }
    throw toFishAudioError(_response.error, _response.rawResponse, "POST /v1/tts");
}

// ---------------------------------------------------------------- Inputs

const bytes = (seed: number, length = 5) => Uint8Array.from({ length }, (_, i) => (seed * 31 + i * 7) % 256);
const reference = (seed: number) => ({ audio: new File([bytes(seed, 40)], `r${seed}.wav`, { type: "audio/wav" }), text: `ref ${seed}` });

const REQUESTS: [string, () => TTSRequest, string | undefined][] = [
    ["the text only, the default model", () => ({ text: "Hello" }), undefined],
    [
        "every field, two references, s2-pro",
        () => ({
            text: "Every field, with ünïcode and 中文",
            temperature: 0.7,
            top_p: 0.9,
            references: [reference(1), reference(2)],
            reference_id: ["a", "b"],
            prosody: { speed: 1.1, volume: -2, normalize_loudness: true },
            chunk_length: 200,
            normalize: false,
            language: "en",
            format: "opus",
            sample_rate: 48000,
            mp3_bitrate: 192,
            opus_bitrate: -1000,
            latency: "balanced",
            max_new_tokens: 1024,
            repetition_penalty: 1.2,
            min_chunk_length: 50,
            condition_on_previous_chunks: true,
            early_stop_threshold: 0.5,
            features: ["x", "y"],
        }),
        "s2-pro",
    ],
    ["references per speaker, language null, s1", () => ({ text: "t", references: [[reference(3)], [reference(4), reference(5)]], language: null }), "s1"],
    ["fields set to undefined, a model this SDK does not know", () => ({ text: "t", format: undefined, reference_id: "one" }), "my-model-x"],
];

/** The option sets of tests/moved-writes.test.ts. */
const CASES: [string, FishAudioClient.Options, Options | undefined][] = [
    ["plain", {}, undefined],
    ["client headers", { headers: { "X-Client": "c", Accept: "application/json" } }, undefined],
    ["key function", { apiKey: async () => "rotated" }, undefined],
    [
        "call options",
        {},
        {
            apiKey: "other",
            headers: { "X-Call": "1", "X-Fn": async () => "f" },
            queryParams: { a: "1 2", list: ["x", "y"], nested: { k: "v", n: 2 }, b: true },
            timeoutInSeconds: 30,
            maxRetries: 1,
        },
    ],
    [
        "additionalBodyParameters",
        {},
        { additionalBodyParameters: { tags: "replaced", new_field: 1, flag: false, gone: null, notes: new File(["n"], "notes.md"), text: "replaced text" } },
    ],
];

/** The two sides, run one after the other on the same server. */
function sides(options: FishAudioClient.Options) {
    // The server's address is known only once the tests run.
    const clientOptions = () => ({ apiKey: "key", baseUrl, ...options });
    return {
        old: (request: TTSRequest, backend: string | undefined, o?: Options) => mainConvert(clientOptions(), request, backend, o),
        moved: (request: TTSRequest, backend: string | undefined, o?: Options) =>
            new FishAudioClient(clientOptions()).textToSpeech.convert(request, backend, o).withRawResponse(),
    };
}

/** Reads a stream to its end or its error. */
async function drain(stream: ReadableStream<Uint8Array> | undefined): Promise<{ bytes: Buffer; error?: unknown }> {
    if (stream == null) {
        return { bytes: Buffer.alloc(0) };
    }
    const chunks: Buffer[] = [];
    const reader = stream.getReader();
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) {
                return { bytes: Buffer.concat(chunks) };
            }
            chunks.push(Buffer.from(value));
        }
    } catch (error) {
        return { bytes: Buffer.concat(chunks), error };
    }
}

function normalised(s: Seen) {
    return { method: s.method, url: s.url, headers: s.headers, body: s.body.toString("hex") };
}

const settled = <T>(promise: Promise<T>) =>
    promise.then(
        (value) => ({ value, error: undefined as unknown }),
        (error: unknown) => ({ value: undefined, error }),
    );

// ---------------------------------------------------------------- Parity: the request and the audio

describe.each(REQUESTS)("textToSpeech.convert: %s, after the move", (_name, request, backend) => {
    it.each(CASES)("sends what release 0.13.x sent, and gives the same audio: %s", async (_case, options, requestOptions) => {
        const { old, moved } = sides(options);
        const before = await old(request(), backend, requestOptions);
        const oldAudio = await drain(before.data);
        const after = await moved(request(), backend, requestOptions);
        const movedAudio = await drain(after.data);
        expect(seen).toHaveLength(2);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        expect(oldAudio).toEqual({ bytes: Buffer.concat(CHUNKS) });
        expect(movedAudio).toEqual(oldAudio);
        expect(Object.keys(after).sort()).toEqual(["data", "rawResponse"]);
        expect(after.rawResponse.status).toBe(before.rawResponse.status);
        const names = (raw: core.RawResponse) => [...raw.headers.keys()].sort();
        expect(names(after.rawResponse)).toEqual(names(before.rawResponse));
        for (const name of ["content-type", "x-request-id", "transfer-encoding"]) {
            expect(after.rawResponse.headers.get(name)).toBe(before.rawResponse.headers.get(name));
        }
    });
});

describe("the model header, as release 0.13.x sent it", () => {
    it.each([
        ["a client-level Model, replaced by the backend", { headers: { Model: "client-model" } }, undefined, "s2-pro"],
        ["a per-call model, which wins over the backend", {}, { headers: { MODEL: "call-model" } }, "s2-pro"],
        ["a per-call model function", {}, { headers: { model: async () => "fn-model" } }, "s2-pro"],
        ["a per-call model: null, which sends none", { headers: { model: "client-model" } }, { headers: { model: null } }, "s2-pro"],
        ["a client-level model with no backend argument", { headers: { model: "client-model" } }, undefined, undefined],
    ] as [string, FishAudioClient.Options, Options | undefined, string | undefined][])("%s", async (_name, options, requestOptions, backend) => {
        const { old, moved } = sides(options);
        await drain((await old({ text: "hi" }, backend, requestOptions)).data);
        await drain((await moved({ text: "hi" }, backend, requestOptions)).data);
        const models = seen.map((s) => s.headers.filter(([name]) => name === "model"));
        expect(models[1]).toEqual(models[0]);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
    });
});

// ---------------------------------------------------------------- Parity: errors

describe.each(CASES)("errors, against release 0.13.x: %s", (_case, options, requestOptions) => {
    const { old, moved } = sides(options);
    const tts = (side: typeof old, extra: Options = {}) => side({ text: "hi" }, "s3-pro", { ...requestOptions, ...extra });

    it.each([400, 401, 402, 403, 404, 409, 422])("a %i before the body: sent once, the same error", async (status) => {
        const errors: unknown[] = [];
        for (const side of [old, moved]) {
            handlers = [json({ detail: [{ loc: ["body", "text"], msg: "required" }], message: "bad" }, status, { "X-Request-Id": "r" })];
            errors.push((await settled(tts(side))).error);
        }
        expect(seen).toHaveLength(2);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        const [before, after] = errors as FishAudioError[];
        expect(after!.constructor).toBe(before!.constructor);
        // A 401 also says where the SDK reads the key from.
        const added = status === 401 ? ". Check your API key: the SDK reads it from the apiKey option or the FISH_API_KEY environment variable." : "";
        expect(after!.message).toBe(`${before!.message}${added}`);
        expect(after!.statusCode).toBe(before!.statusCode);
        expect(after!.body).toEqual(before!.body);
        expect(after!.requestId).toBe(before!.requestId);
        expect(after!.rawResponse?.status).toBe(before!.rawResponse?.status);
    });

    it("a 503, then audio: sent again after the Retry-After, the same bytes, the same audio", async () => {
        const results: Buffer[] = [];
        for (const side of [old, moved]) {
            handlers = [empty(503, { "Retry-After": "1" }), audio()];
            results.push((await drain((await tts(side)).data)).bytes);
        }
        expect(seen).toHaveLength(4);
        for (const s of seen.slice(1)) {
            expect(normalised(s)).toEqual(normalised(seen[0]!));
        }
        expect(seen[1]!.at - seen[0]!.at).toBeGreaterThanOrEqual(990);
        expect(seen[3]!.at - seen[2]!.at).toBeGreaterThanOrEqual(990);
        expect(results[1]).toEqual(results[0]);
        expect(results[0]).toEqual(Buffer.concat(CHUNKS));
    }, 15_000);

    it("a lost connection before the response: sent once, as before", async () => {
        const errors: unknown[] = [];
        for (const side of [old, moved]) {
            handlers = [drop, drop, drop];
            errors.push((await settled(tts(side))).error);
        }
        expect(seen).toHaveLength(2);
        expect(errors[0]).toBeInstanceOf(FishAudioError);
        expect(errors[1]).toBeInstanceOf(FishAudioConnectionError);
        expect((errors[1] as FishAudioError).rawResponse?.status).toBe((errors[0] as FishAudioError).rawResponse?.status);
    });

    it("a body that breaks off: the same bytes first, then the same runtime error, as before", async () => {
        const outcomes: Awaited<ReturnType<typeof drain>>[] = [];
        for (const side of [old, moved]) {
            handlers = [breaks];
            outcomes.push(await drain((await tts(side)).data));
        }
        expect(seen).toHaveLength(2);
        const [before, after] = outcomes;
        expect(after!.bytes).toEqual(before!.bytes);
        expect(before!.bytes).toEqual(CHUNKS[0]);
        expect(before!.error).toBeInstanceOf(TypeError);
        expect(after!.error).not.toBeInstanceOf(FishAudioError);
        expect(describeError(after!.error as Error)).toBe(describeError(before!.error as Error));
        expect((after!.error as Error).constructor).toBe((before!.error as Error).constructor);
    });

    it("an abort before the call: nothing sent, the same error", async () => {
        const controller = new AbortController();
        controller.abort();
        const errors: unknown[] = [];
        for (const side of [old, moved]) {
            errors.push((await settled(tts(side, { abortSignal: controller.signal }))).error);
        }
        expect(seen).toHaveLength(0);
        for (const error of errors) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as Error).message).toBe("The user aborted a request");
            expect((error as FishAudioError).rawResponse?.status).toBe(499);
        }
    });

    it("an abort mid-stream: the same bytes first, then the same AbortError, as before", async () => {
        const outcomes: Awaited<ReturnType<typeof drain>>[] = [];
        for (const side of [old, moved]) {
            handlers = [stalls];
            const controller = new AbortController();
            const { data } = await tts(side, { abortSignal: controller.signal });
            const reader = data.getReader();
            const first = await reader.read();
            controller.abort();
            const rest = await reader.read().then(
                () => undefined,
                (error: unknown) => error,
            );
            outcomes.push({ bytes: Buffer.from(first.value!), error: rest });
        }
        const [before, after] = outcomes;
        expect(after!.bytes).toEqual(before!.bytes);
        expect((before!.error as Error).name).toBe("AbortError");
        expect((after!.error as Error).name).toBe("AbortError");
        expect((after!.error as Error).constructor).toBe((before!.error as Error).constructor);
        expect(seen).toHaveLength(2);
    });

    it("a timeout before the headers: sent once, FishAudioTimeoutError, the stand-in status 499", async () => {
        const errors: unknown[] = [];
        for (const side of [old, moved]) {
            handlers = [() => {}];
            errors.push((await settled(tts(side, { timeoutInSeconds: 0.2 }))).error);
        }
        expect(seen).toHaveLength(2);
        const [before, after] = errors as FishAudioError[];
        expect(before).toBeInstanceOf(FishAudioTimeoutError);
        expect(after).toBeInstanceOf(FishAudioTimeoutError);
        expect(before!.message).toBe("Timeout exceeded when calling POST /v1/tts.");
        expect(after!.message).toBe(
            "POST /v1/tts did not answer within 0.2 s. Pass a larger timeoutInSeconds to wait longer. The API may have generated the audio; sending it again is safe, but may bill it twice.",
        );
        expect(after!.rawResponse?.status).toBe(499);
        expect(before!.rawResponse?.status).toBe(499);
    });

    it.each([
        ["JSON", json({ detail: "not audio" }, 200)],
        ["text, 201", (_q: IncomingMessage, r: ServerResponse) => r.writeHead(201, { "Content-Type": "text/plain" }).end("plain text")],
        ["no body, 204", empty(204)],
    ])("a 2xx that is not audio (%s) is handed over as it came", async (_kind, handler) => {
        const results: [number, string | null, Awaited<ReturnType<typeof drain>>, boolean][] = [];
        for (const side of [old, moved]) {
            handlers = [handler];
            const { data, rawResponse } = await tts(side);
            results.push([rawResponse.status, rawResponse.headers.get("content-type"), await drain(data), data === undefined]);
        }
        expect(results[1]).toEqual(results[0]);
        expect(seen).toHaveLength(2);
    });

    it("a body that stalls after the headers: the call resolves, the timeout does not cut it, as before", async () => {
        const outcomes: [Buffer, string, unknown][] = [];
        for (const side of [old, moved]) {
            handlers = [stalls];
            const controller = new AbortController();
            const { data } = await tts(side, { timeoutInSeconds: 0.2, abortSignal: controller.signal });
            const reader = data.getReader();
            const first = await reader.read();
            const second = reader.read().then(
                () => "data",
                (error: unknown) => error,
            );
            const state = await Promise.race([second, new Promise((done) => setTimeout(() => done("still waiting"), 600))]);
            controller.abort();
            outcomes.push([Buffer.from(first.value!), state as string, await second]);
        }
        const [before, after] = outcomes;
        expect(before![1]).toBe("still waiting");
        expect(after![1]).toBe("still waiting");
        expect(after![0]).toEqual(before![0]);
        expect((before![2] as Error).name).toBe("AbortError");
        expect((after![2] as Error).name).toBe("AbortError");
    });
});

/** As the core describes a runtime error in a message. */
function describeError(error: Error): string {
    const inner = error.cause instanceof Error ? error.cause.message || (error.cause as { code?: string }).code : undefined;
    return inner ? `${error.message} (${inner})` : error.message;
}

// ---------------------------------------------------------------- Behaviour on the shared core

describe("textToSpeech.convert on the shared core", () => {
    const client = (options: FishAudioClient.Options = {}) => new FishAudioClient({ apiKey: "key", baseUrl, ...options });
    const tts = (fish: FishAudioClient, options?: Options) => fish.textToSpeech.convert({ text: "hi" }, "s3-pro", options);

    it.each([408, 429, 500, 502, 503, 504])("is sent again on %i, the same bytes every time, as before (D1)", async (status) => {
        handlers = [empty(status, { "Retry-After": "0" }), empty(status, { "Retry-After": "0" })];
        expect((await drain(await tts(client()))).bytes).toEqual(Buffer.concat(CHUNKS));
        expect(seen).toHaveLength(3);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        expect(normalised(seen[2]!)).toEqual(normalised(seen[0]!));
    });

    it("is sent three times in all on a lasting 503, as before", async () => {
        for (const run of [() => mainConvert({ apiKey: "key", baseUrl }, { text: "hi" }), () => tts(client())]) {
            handlers = [0, 1, 2].map(() => empty(503, { "Retry-After": "1" }));
            await expect(run()).rejects.toBeInstanceOf(ServerError);
        }
        expect(seen).toHaveLength(6);
    }, 15_000);

    it("is not sent again after a lost connection, and says the API may have processed it", async () => {
        handlers = [drop, drop, drop];
        const error = await tts(client()).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioConnectionError);
        expect((error as Error).message).toMatch(
            /^Connection failed on POST \/v1\/tts: .*\. The API may have generated the audio; sending it again is safe, but may bill it twice\.$/,
        );
        expect((error as FishAudioError).rawResponse?.status).toBe(0);
        expect(seen).toHaveLength(1);
    });

    it("a connect timeout is a lost connection, not a timeout: FishAudioConnectionError, sent once, without the note", async () => {
        const connect = Object.assign(new Error("Connect Timeout Error"), { code: "UND_ERR_CONNECT_TIMEOUT" });
        const fetchMock = vi.fn(async () => Promise.reject(new TypeError("fetch failed", { cause: connect })));
        vi.stubGlobal("fetch", fetchMock);
        try {
            const error = await tts(client()).catch((e: unknown) => e);
            expect(error).toBeInstanceOf(FishAudioConnectionError);
            expect(error).not.toBeInstanceOf(FishAudioTimeoutError);
            expect((error as Error).message).toBe("Connection failed on POST /v1/tts: fetch failed (Connect Timeout Error).");
            expect(fetchMock).toHaveBeenCalledTimes(1);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it.each(["close", "garbage"] as const)(
        "a TLS handshake that fails (the server does %s) gives no note that the API may have processed it",
        async (end) => {
            const server = await failingHandshake(end);
            try {
                const error = await tts(client({ baseUrl: server.url })).catch((e: unknown) => e);
                expect(error).toBeInstanceOf(FishAudioConnectionError);
                expect((error as Error).message.startsWith("Connection failed on POST /v1/tts: fetch failed (")).toBe(true);
                expect((error as Error).message).not.toMatch(NOTE);
            } finally {
                await server.close();
            }
        },
    );

    it.each([
        ["ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE", false],
        ["ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION", false],
        ["ERR_SSL_DECRYPTION_FAILED_OR_BAD_RECORD_MAC", true],
        ["ERR_SSL_SSLV3_ALERT_BAD_RECORD_MAC", true],
        ["ERR_TLS_INVALID_STATE", true],
    ] as const)("an SSL error %s: the note that the API may have processed it is given: %s", async (code, noted) => {
        const tls = Object.assign(new Error("ssl error"), { code });
        vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed", { cause: tls }))));
        try {
            const error = await tts(client({ baseUrl: "https://api.example" })).catch((e: unknown) => e);
            expect(error).toBeInstanceOf(FishAudioConnectionError);
            expect(NOTE.test((error as Error).message)).toBe(noted);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("a connection that never opened (refused) gives no note that the API may have processed it", async () => {
        const closed = createServer();
        await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
        const port = (closed.address() as AddressInfo).port;
        await new Promise<void>((resolve) => closed.close(() => resolve()));
        const error = await tts(client({ baseUrl: `http://127.0.0.1:${port}` })).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioConnectionError);
        expect((error as Error).message).toMatch(/^Connection failed on POST \/v1\/tts: fetch failed \(.*ECONNREFUSED.*\)\.$/);
        expect((error as Error).message).not.toMatch(NOTE);
    });

    it("takes the client's maxRetries and timeoutInSeconds (D2)", async () => {
        handlers = [empty(503)];
        await expect(tts(client({ maxRetries: 0 }))).rejects.toMatchObject({ statusCode: 503 });
        expect(seen).toHaveLength(1);
        handlers = [() => {}];
        await expect(tts(client({ timeoutInSeconds: 0.1, maxRetries: 0 }))).rejects.toBeInstanceOf(FishAudioTimeoutError);
        handlers = [empty(503, { "Retry-After": "0" })];
        await drain(await tts(client({ maxRetries: 0 }), { maxRetries: 1 }));
        expect(seen).toHaveLength(4);
    });

    it("refuses a redirect (D3) and sends nothing to where it points; release 0.13.x sent the POST again there", async () => {
        const redirect: Handler = (_q, r) => r.writeHead(307, { Location: `${baseUrl}/elsewhere?token=secret` }).end();
        handlers = [redirect];
        const old = await mainConvert({ apiKey: "key", baseUrl }, { text: "hi" }).then(
            async ({ data }) => (await drain(data)).error,
            (error: unknown) => error,
        );
        // Release 0.13.x left the redirect to fetch. Node 24's fetch sends the POST
        // again to the new address; the fetch of Node 20 and 22 fails instead, with
        // "fetch failed", and sends nothing there.
        if (Number(process.versions.node.split(".")[0]) >= 24) {
            expect(old).toBeUndefined();
            expect(seen.map((s) => [s.method, s.url])).toEqual([
                ["POST", "/v1/tts"],
                ["POST", "/elsewhere?token=secret"],
            ]);
        } else {
            expect(old).toBeInstanceOf(FishAudioError);
            expect((old as Error).message).toBe("fetch failed");
            expect(seen.map((s) => [s.method, s.url])).toEqual([["POST", "/v1/tts"]]);
        }
        seen = [];
        handlers = [redirect];
        const error = await tts(client()).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as Error).message).toBe(
            `HTTP 307: POST /v1/tts is redirected to ${baseUrl}/elsewhere, which the SDK does not follow. Check baseUrl.`,
        );
        expect(seen).toHaveLength(1);
    });

    it("a 3xx without a Location: release 0.13.x returned its body as the audio; now it throws its status error", async () => {
        const handler: Handler = (_q, r) => r.writeHead(300, { "Content-Type": "text/plain" }).end("choose");
        handlers = [handler];
        const old = await mainConvert({ apiKey: "key", baseUrl }, { text: "hi" });
        expect(old.rawResponse.status).toBe(300);
        expect((await drain(old.data)).bytes.toString()).toBe("choose");
        handlers = [handler];
        const error = await tts(client()).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error).toMatchObject({ statusCode: 300, body: "choose" });
        expect(seen).toHaveLength(2);
    });

    it("fails at once when the API asks for a wait of more than 60 s", async () => {
        handlers = [empty(429, { "Retry-After": "61" })];
        await expect(tts(client())).rejects.toMatchObject({ statusCode: 429, retryAfter: 61 });
        expect(seen).toHaveLength(1);
    });

    it("waits only as the headers say: a retry_after of 90 in the body does not stop a resend, as the JSDoc of ServerError says", async () => {
        const busy = json({ code: "busy", message: "Busy", retry_after: 90 }, 503);
        handlers = [busy, busy, busy];
        const error = await tts(client()).catch((e: unknown) => e);
        expect(error).toMatchObject({ statusCode: 503, retryAfter: 90 });
        expect(seen).toHaveLength(3);
    });

    it("returns an HttpResponsePromise, as before", async () => {
        const promise = tts(client());
        expect(promise).toBeInstanceOf(core.HttpResponsePromise);
        await drain(await promise);
    });

    it("hands on the first chunk before the server sends the second: nothing is buffered", async () => {
        let sendSecond!: () => void;
        const second = new Promise<void>((resolve) => (sendSecond = resolve));
        let secondSentAt = 0;
        handlers = [
            (_q, r) => {
                r.writeHead(200, { "Content-Type": "audio/mpeg" });
                r.write(CHUNKS[0]);
                void second.then(() => {
                    secondSentAt = Date.now();
                    r.end(CHUNKS[2]);
                });
            },
        ];
        const reader = (await tts(client())).getReader();
        const first = await reader.read();
        const firstAt = Date.now();
        expect(Buffer.from(first.value!)).toEqual(CHUNKS[0]);
        expect(secondSentAt).toBe(0);
        sendSecond();
        const next = await reader.read();
        expect(Buffer.from(next.value!)).toEqual(CHUNKS[2]);
        expect(secondSentAt).toBeGreaterThanOrEqual(firstAt);
        expect((await reader.read()).done).toBe(true);
    });

    it("resolves at the response headers, before any audio has been sent", async () => {
        let respond!: ServerResponse;
        handlers = [
            (_q, r) => {
                r.writeHead(200, { "Content-Type": "audio/mpeg" });
                r.flushHeaders();
                respond = r;
            },
        ];
        const stream = await tts(client());
        expect(stream).toBeInstanceOf(ReadableStream);
        respond.end(CHUNKS[1]);
        expect((await drain(stream)).bytes).toEqual(CHUNKS[1]);
    });

    it("is a byte stream, as the response body was: a BYOB reader works, before and now", async () => {
        for (const run of [async () => (await mainConvert({ apiKey: "key", baseUrl }, { text: "hi" })).data, () => tts(client())]) {
            const reader = (await run()).getReader({ mode: "byob" });
            const parts: Buffer[] = [];
            for (;;) {
                const { done, value } = await reader.read(new Uint8Array(1000));
                if (done) break;
                parts.push(Buffer.from(value));
            }
            expect(Buffer.concat(parts)).toEqual(Buffer.concat(CHUNKS));
        }
    });

    it("cancelling the stream closes the connection", async () => {
        let closed!: () => void;
        const isClosed = new Promise<void>((resolve) => (closed = resolve));
        handlers = [
            (_q, r) => {
                stalls(_q, r);
                r.on("close", closed);
            },
        ];
        const stream = await tts(client());
        const reader = stream.getReader();
        await reader.read();
        await reader.cancel();
        await isClosed;
    });

    it("returns the response body itself", async () => {
        let body!: ReadableStream<Uint8Array>;
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => {
                const response = new Response(Uint8Array.of(1, 2), { status: 200 });
                body = response.body!;
                return response;
            }),
        );
        try {
            expect(await tts(client())).toBe(body);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("leaves no timer of the SDK once it resolves, and the abortSignal's one listener, as 0.13.x did", async () => {
        handlers = [stalls];
        const controller = new AbortController();
        /** The SDK's timers still set; the runtime's own (undici's) are not counted. */
        const timers = new Set<unknown>();
        const realSet = globalThis.setTimeout;
        const realClear = globalThis.clearTimeout;
        vi.stubGlobal("setTimeout", ((...args: Parameters<typeof setTimeout>) => {
            const id = realSet(...args);
            if (/[\\/]src[\\/]/.test(new Error().stack ?? "")) {
                timers.add(id);
            }
            return id;
        }) as typeof setTimeout);
        vi.stubGlobal("clearTimeout", ((id: Parameters<typeof clearTimeout>[0]) => {
            timers.delete(id);
            realClear(id);
        }) as typeof clearTimeout);
        let stream: ReadableStream<Uint8Array>;
        try {
            stream = await tts(client(), { abortSignal: controller.signal, timeoutInSeconds: 30 });
        } finally {
            vi.unstubAllGlobals();
        }
        expect(getEventListeners(controller.signal, "abort")).toHaveLength(1);
        expect(timers.size).toBe(0);
        // The abortSignal still aborts the body, as the native fetch does.
        const reader = stream.getReader();
        await reader.read();
        controller.abort();
        await expect(reader.read()).rejects.toMatchObject({ name: "AbortError" });
    });

    it("gives the trace id with the headers, before the stream is read: .withRawResponse()", async () => {
        handlers = [
            (_q, r) => {
                r.writeHead(200, { "Content-Type": "audio/mpeg", "X-Fish-Trace-Id": "trace-42" });
                r.write(CHUNKS[0]);
                setTimeout(() => r.socket?.destroy(), 30);
            },
        ];
        const { data, rawResponse } = await client().textToSpeech.convert({ text: "hi" }).withRawResponse();
        const traceId = rawResponse.headers.get("x-fish-trace-id");
        const { error } = await drain(data);
        expect(traceId).toBe("trace-42");
        expect(error).toBeInstanceOf(TypeError);
    });

    it("bodyParams, which this call does not take, is ignored, as before", async () => {
        const options = { bodyParams: { injected: "x" } } as Options;
        await drain((await mainConvert({ apiKey: "key", baseUrl }, { text: "hi" }, "s3-pro", options)).data);
        await drain(await tts(client(), options));
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        expect(seen[1]!.body.toString("latin1")).not.toContain("injected");
    });

    it("both body option names in one call reject with the TypeError of release 0.13.x, before anything is sent", async () => {
        const options = { bodyParams: { a: 1 }, additionalBodyParameters: { b: 2 } } as Options;
        const errors = [
            await mainConvert({ apiKey: "key", baseUrl }, { text: "hi" }, "s3-pro", options).catch((e: unknown) => e),
            await tts(client(), options).catch((e: unknown) => e),
        ];
        for (const error of errors) {
            expect(error).toBeInstanceOf(TypeError);
            expect((error as Error).message).toBe((errors[0] as Error).message);
        }
        expect(seen).toHaveLength(0);
    });
});

// ---------------------------------------------------------------- The returned stream, against release 0.13.x

describe("the returned audio stream behaves the same as in release 0.13.x", () => {
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    type Side = (options?: Options) => Promise<ReadableStream<Uint8Array>>;
    const old: Side = async (options) => (await mainConvert({ apiKey: "key", baseUrl }, { text: "hi" }, "s3-pro", options)).data;
    const moved: Side = (options) => new FishAudioClient({ apiKey: "key", baseUrl }).textToSpeech.convert({ text: "hi" }, "s3-pro", options);
    const sides = [old, moved];
    /** Runs `probe` on both builds and expects the same outcome. */
    async function same<T>(probe: (side: Side) => Promise<T>): Promise<T> {
        const outcomes: T[] = [];
        for (const side of sides) {
            for (const response of open) {
                response.destroy();
            }
            outcomes.push(await probe(side));
        }
        expect(outcomes[1]).toEqual(outcomes[0]);
        return outcomes[0]!;
    }
    const kind = (error: unknown) => (error instanceof Error ? `${error.constructor.name} ${error.name}: ${error.message}` : String(error));
    const gc = () => {
        setFlagsFromString("--expose-gc");
        (runInNewContext("gc") as () => void)();
    };
    /** `fetch` answers 200 with this body, for both builds. */
    const answering = (body: () => ReadableStream<Uint8Array>) =>
        vi.stubGlobal("fetch", vi.fn(async () => new Response(body(), { status: 200 })));

    it("dropped unread: the connection is closed once it is collected", async () => {
        expect(
            await same(async (side) => {
                let closed = false;
                handlers = [
                    (_q, r) => {
                        stalls(_q, r);
                        r.on("close", () => (closed = true));
                    },
                ];
                await (async () => {
                    await side();
                })();
                for (let i = 0; i < 30 && !closed; i++) {
                    gc();
                    await sleep(50);
                }
                return closed;
            }),
        ).toBe(true);
    });

    it("collected before the first read, with a reader held: the audio still arrives", async () => {
        expect(
            await same(async (side) => {
                handlers = [
                    (_q, r) => {
                        r.writeHead(200, { "Content-Type": "audio/mpeg" });
                        r.write(CHUNKS[0]);
                        setTimeout(() => r.end(CHUNKS[2]), 300);
                    },
                ];
                const reader = (await side()).getReader();
                for (let i = 0; i < 5; i++) {
                    gc();
                    await sleep(20);
                }
                const parts: Buffer[] = [];
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    parts.push(Buffer.from(value));
                }
                return Buffer.concat(parts).toString("latin1");
            }),
        ).toBe(Buffer.concat([CHUNKS[0], CHUNKS[2]]).toString("latin1"));
    });

    it("a BYOB reader reads the audio", async () => {
        await same(async (side) => {
            const reader = (await side()).getReader({ mode: "byob" });
            const parts: Buffer[] = [];
            for (;;) {
                const { done, value } = await reader.read(new Uint8Array(1000));
                if (done) break;
                parts.push(Buffer.from(value));
            }
            return Buffer.concat(parts).toString("latin1");
        });
    });

    it("an unaligned BYOB read: the same error, and no unhandled rejection", async () => {
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);
        process.on("unhandledRejection", onUnhandled);
        try {
            await same(async (side) => {
                handlers = [(_q, r) => r.writeHead(200, { "Content-Type": "audio/mpeg" }).end(Buffer.from([1]))];
                const reader = (await side()).getReader({ mode: "byob" });
                const outcome = await reader.read(new Uint16Array(1)).then(
                    ({ done, value }) => `done ${done}, ${value?.length}`,
                    (error: unknown) => kind(error),
                );
                await sleep(50);
                return outcome;
            });
        } finally {
            process.off("unhandledRejection", onUnhandled);
        }
        expect(unhandled).toEqual([]);
    });

    it("a paused reader, after the body has failed: the same reads", async () => {
        await same(async (side) => {
            handlers = [
                (_q, r) => {
                    r.writeHead(200, { "Content-Type": "audio/mpeg" });
                    r.write(CHUNKS[0]);
                    setTimeout(() => r.write(CHUNKS[2]), 30);
                    setTimeout(() => r.socket?.destroy(), 60);
                },
            ];
            const reader = (await side()).getReader();
            const results: string[] = [Buffer.from((await reader.read()).value!).toString("latin1")];
            await sleep(150);
            for (let i = 0; i < 3; i++) {
                results.push(
                    await reader.read().then(
                        ({ done, value }) => (done ? "done" : Buffer.from(value).toString("latin1")),
                        (error: unknown) => kind(error),
                    ),
                );
            }
            return results;
        });
    });

    it("a long-lived abortSignal does not keep a dropped stream: the connection is closed once it is collected", async () => {
        const controller = new AbortController();
        expect(
            await same(async (side) => {
                let closed = false;
                handlers = [
                    (_q, r) => {
                        stalls(_q, r);
                        r.on("close", () => (closed = true));
                    },
                ];
                await (async () => {
                    await side({ abortSignal: controller.signal });
                })();
                for (let i = 0; i < 30 && !closed; i++) {
                    gc();
                    await sleep(50);
                }
                return closed;
            }),
        ).toBe(true);
        expect(controller.signal.aborted).toBe(false);
    });

    it("an AbortSignal.timeout given inline and not kept still fires after the headers, through forced GC", async () => {
        const outcome = await same(async (side) => {
            let closed = false;
            handlers = [
                (_q, r) => {
                    stalls(_q, r);
                    r.on("close", () => (closed = true));
                },
            ];
            const reader = (await side({ abortSignal: AbortSignal.timeout(350) })).getReader();
            await reader.read();
            let state = "pending";
            void reader.read().then(
                () => (state = "data"),
                (error: unknown) => (state = kind(error).split(":")[0]!),
            );
            for (let i = 0; i < 40 && state === "pending"; i++) {
                gc();
                await sleep(25);
            }
            await sleep(50);
            return [state, closed];
        });
        expect(outcome).toEqual(["DOMException TimeoutError", true]);
    });

    it("one abortSignal over four calls: the same listener counts, before and after the abort", async () => {
        const counts = await same(async (side) => {
            const controller = new AbortController();
            const seen: number[] = [];
            for (let i = 0; i < 4; i++) {
                const stream = await side({ abortSignal: controller.signal });
                seen.push(getEventListeners(controller.signal, "abort").length);
                await drain(stream);
            }
            seen.push(getEventListeners(controller.signal, "abort").length);
            controller.abort();
            seen.push(getEventListeners(controller.signal, "abort").length);
            return seen;
        });
        expect(counts).toEqual([1, 2, 3, 4, 4, 0]);
    });

    it("a caller's listener that stops propagation before the call keeps the body from being aborted, as before", async () => {
        const outcome = await same(async (side) => {
            handlers = [stalls];
            const controller = new AbortController();
            controller.signal.addEventListener("abort", (event) => event.stopImmediatePropagation());
            const reader = (await side({ abortSignal: controller.signal })).getReader();
            await reader.read();
            const next = reader.read().then(
                () => "data",
                (error: unknown) => kind(error).split(":")[0]!,
            );
            controller.abort();
            const state = await Promise.race([next, sleep(200).then(() => "pending")]);
            await reader.cancel();
            return state;
        });
        expect(outcome).toBe("pending");
    });

    it("a synthetic abort event on the caller's signal aborts the signal fetch was given, as before", async () => {
        let given: AbortSignal | undefined;
        vi.stubGlobal(
            "fetch",
            vi.fn(async (_url: unknown, init?: RequestInit) => {
                given = init?.signal ?? undefined;
                return new Response(new ReadableStream({ start: (c) => c.enqueue(Uint8Array.of(1)) }), { status: 200 });
            }),
        );
        try {
            expect(
                await same(async (side) => {
                    const controller = new AbortController();
                    await side({ abortSignal: controller.signal });
                    controller.signal.dispatchEvent(new Event("abort"));
                    return [controller.signal.aborted, given?.aborted];
                }),
            ).toEqual([false, true]);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("an abort that races a last chunk: the read rejects with the abort's reason, as before", async () => {
        const reason = new Error("stop");
        vi.stubGlobal(
            "fetch",
            vi.fn(async (_url: unknown, init?: RequestInit) => {
                let source!: ReadableStreamDefaultController<Uint8Array>;
                const body = new ReadableStream<Uint8Array>({ start: (c) => void (source = c) }, { highWaterMark: 0 });
                init?.signal?.addEventListener("abort", () => source.error(init.signal!.reason));
                (globalThis as { lastSource?: unknown }).lastSource = source;
                return new Response(body, { status: 200 });
            }),
        );
        try {
            expect(
                await same(async (side) => {
                    const controller = new AbortController();
                    const reader = (await side({ abortSignal: controller.signal })).getReader();
                    const source = (globalThis as { lastSource?: ReadableStreamDefaultController<Uint8Array> }).lastSource!;
                    controller.signal.addEventListener("abort", () => {
                        try {
                            source.enqueue(Uint8Array.of(9));
                        } catch {
                            // already errored
                        }
                    });
                    const next = reader.read().then(
                        ({ value }) => `data ${value?.[0]}`,
                        (error: unknown) => (error === reason ? "the abort's reason" : kind(error)),
                    );
                    controller.abort(reason);
                    return next;
                }),
            ).toBe("the abort's reason");
        } finally {
            vi.unstubAllGlobals();
            delete (globalThis as { lastSource?: unknown }).lastSource;
        }
    });

    it("works with a caller signal where AbortSignal.any does not exist (Node 20.0 to 20.2)", async () => {
        const any = AbortSignal.any;
        // Stands in for Node 20.0.0, whose AbortSignal has no `any`.
        (AbortSignal as { any?: unknown }).any = undefined;
        try {
            expect(
                await same(async (side) => (await drain(await side({ abortSignal: new AbortController().signal }))).bytes.toString("latin1")),
            ).toBe(Buffer.concat(CHUNKS).toString("latin1"));
        } finally {
            AbortSignal.any = any;
        }
    });

    it("pooled Node Buffer chunks from a custom fetch read as they are", async () => {
        answering(
            () =>
                new ReadableStream({
                    start(c) {
                        c.enqueue(Buffer.from("abc"));
                        c.enqueue(Buffer.from("def"));
                        c.close();
                    },
                }),
        );
        try {
            expect(await same(async (side) => (await drain(await side())).bytes.toString())).toBe("abcdef");
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("an abort mid-stream: the same bytes, then the same AbortError", async () => {
        const outcome = await same(async (side) => {
            handlers = [stalls];
            const controller = new AbortController();
            const reader = (await side({ abortSignal: controller.signal })).getReader();
            const first = Buffer.from((await reader.read()).value!).toString("latin1");
            controller.abort();
            return [first, await reader.read().then(() => "data", (error: unknown) => kind(error))];
        });
        expect(outcome[1]).toMatch(/^DOMException AbortError/);
    });

    it("an abort mid-stream with a reason of the caller's own: the read rejects with that very reason", async () => {
        const reason = new Error("the listener hung up");
        const outcome = await same(async (side) => {
            handlers = [stalls];
            const controller = new AbortController();
            const reader = (await side({ abortSignal: controller.signal })).getReader();
            await reader.read();
            controller.abort(reason);
            return reader.read().then(() => "data", (error: unknown) => (error === reason ? "the abort's reason" : kind(error)));
        });
        expect(outcome).toBe("the abort's reason");
    });
});

// ---------------------------------------------------------------- Options and headers

describe("textToSpeech.convert reads its options and headers as main did", () => {
    const client = () => new FishAudioClient({ apiKey: "client-key", baseUrl });
    const extra = { extra_field: 1 };

    class GetterOptions {
        get apiKey() {
            return "call-key";
        }
        get headers() {
            return { model: "s1", "X-Call": "yes" };
        }
        get queryParams() {
            return { q: "1" };
        }
        get additionalBodyParameters() {
            return extra;
        }
    }

    it.each([
        ["getters of a class instance", () => new GetterOptions()],
        ["a prototype", () => Object.create({ apiKey: "call-key", headers: { model: "s1", "X-Call": "yes" }, queryParams: { q: "1" }, additionalBodyParameters: extra })],
    ])("options given through %s reach the wire, as on main", async (_how, make) => {
        await drain((await mainConvert({ apiKey: "client-key", baseUrl }, { text: "hi" }, "s3-pro", make() as Options)).data);
        await drain(await client().textToSpeech.convert({ text: "hi" }, "s3-pro", make() as Options));
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        const sent = Object.fromEntries(seen[1]!.headers);
        expect(sent.authorization).toBe("Bearer call-key");
        expect(sent.model).toBe("s1");
        expect(sent["x-call"]).toBe("yes");
        expect(seen[1]!.url).toBe("/v1/tts?q=1");
        expect(seen[1]!.body.toString("latin1")).toContain("extra_field");
    });

    it("maxRetries given through a prototype applies", async () => {
        handlers = [empty(503, { "Retry-After": "0" })];
        const options = Object.create({ maxRetries: 0 }) as Options;
        await expect(client().textToSpeech.convert({ text: "hi" }, "s3-pro", options)).rejects.toBeInstanceOf(ServerError);
        expect(seen).toHaveLength(1);
    });

    it("a timeout and maxRetries given through getters apply", async () => {
        class Limits {
            get timeoutInSeconds() {
                return 0.1;
            }
            get maxRetries() {
                return 0;
            }
        }
        handlers = [() => {}];
        await expect(client().textToSpeech.convert({ text: "hi" }, "s3-pro", new Limits() as Options)).rejects.toBeInstanceOf(
            FishAudioTimeoutError,
        );
        expect(seen).toHaveLength(1);
        seen = [];
        handlers = [empty(503, { "Retry-After": "0" })];
        await expect(client().textToSpeech.convert({ text: "hi" }, "s3-pro", new Limits() as Options)).rejects.toBeInstanceOf(
            ServerError,
        );
        expect(seen).toHaveLength(1);
    });

    it.each([null, undefined, () => undefined, () => null])(
        "a Content-Type of %s leaves application/msgpack in place, as on main",
        async (value) => {
            const options = { headers: { "Content-Type": value } } as unknown as Options;
            await drain((await mainConvert({ apiKey: "client-key", baseUrl }, { text: "hi" }, "s3-pro", options)).data);
            await drain(await client().textToSpeech.convert({ text: "hi" }, "s3-pro", options));
            expect(Object.fromEntries(seen[1]!.headers)["content-type"]).toBe("application/msgpack");
        },
    );

    it("a Content-Type the caller gives still replaces it", async () => {
        await drain(await client().textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { "Content-Type": () => "application/x-test" } }));
        expect(Object.fromEntries(seen[0]!.headers)["content-type"]).toBe("application/x-test");
    });
});

/** A TCP server that reads the TLS ClientHello and then does `end` to the connection: the handshake fails. */
async function failingHandshake(end: "close" | "garbage"): Promise<{ url: string; close: () => Promise<void> }> {
    const tcp = createTcpServer((socket) => {
        socket.once("data", () => (end === "close" ? socket.end() : socket.end("HTTP/1.1 200 OK\r\n\r\n")));
    });
    await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
    return {
        url: `https://127.0.0.1:${(tcp.address() as AddressInfo).port}`,
        close: () => new Promise<void>((resolve) => tcp.close(() => resolve())),
    };
}

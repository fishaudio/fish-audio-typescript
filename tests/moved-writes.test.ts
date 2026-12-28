/// <reference types="node" />
/**
 * The older writes that now go through the shared core (`src/http/HttpClient.ts`):
 * `voices.ivc.create()`, `voices.update()`, `voices.delete()` and
 * `speechToText.convert()`. Each sends on the wire what it sent through the Fern
 * fetcher in release 0.13.0, and is sent again on 408, 429 and 5xx as before
 * (decision D1), but never after a lost connection or a timeout. As the moved
 * reads (tests/moved-calls.test.ts): the client's `timeoutInSeconds` and
 * `maxRetries` apply, and a redirect is refused.
 *
 * The functions under "Release 0.13.0" are the four methods as they were on
 * main (67183e4), unchanged but for `this` and the `HttpResponsePromise` they
 * were wrapped in (awaited or caught the same); they still run on the Fern fetcher
 * and its form wrapper, which this stage does not touch. With the four methods
 * of main in place of the moved ones, every parity test here passes as well.
 */
import { createReadStream, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as environments from "../src/environments.js";
import * as core from "../src/core/index.js";
import { authorizationHeader, handleRejectionsLater, mergeHeaders, mergeOnlyDefinedHeaders } from "../src/core/headers.js";
import { jsonObject, toFishAudioError } from "../src/api/errors/toFishAudioError.js";
import { checkingModel } from "../src/api/resources/deprecatedModels.js";
import { fillPath } from "../src/http/guards.js";
import { checkBodyFieldOptions } from "../src/http/extraFields.js";
import { FishAudioClient, FishAudioConnectionError, FishAudioError, FishAudioTimeoutError } from "../src/index.js";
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

beforeAll(async () => {
    server = createServer((request, response) => {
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
    seen = [];
    handlers = [];
    reply = json({});
});

const json =
    (body: unknown, status = 200): Handler =>
    (_q, r) => {
        r.writeHead(status, { "Content-Type": "application/json" });
        r.end(JSON.stringify(body));
    };
const empty =
    (status: number): Handler =>
    (_q, r) =>
        r.writeHead(status).end();
const drop: Handler = (request) => request.socket.destroy();

// ---------------------------------------------------------------- Release 0.13.0

type Options = FishAudioClient.RequestOptions & { additionalBodyParameters?: Record<string, unknown> };
type Raw = core.WithRawResponse<unknown>;

function mainOptions(clientOptions: FishAudioClient.Options): FishAudioClient.Options {
    return (new FishAudioClient(clientOptions) as unknown as { _options: FishAudioClient.Options })._options;
}

async function mainUrl(options: FishAudioClient.Options, path: string): Promise<string> {
    return core.url.join(
        (await core.Supplier.get(options.baseUrl)) ??
            (await core.Supplier.get(options.environment)) ??
            environments.FishAudioEnvironment.Production,
        path,
    );
}

function mainHeaders(options: FishAudioClient.Options, requestOptions?: Options): core.Fetcher.Args["headers"] {
    return mergeHeaders(
        options?.headers,
        mergeOnlyDefinedHeaders({ Authorization: authorizationHeader(requestOptions?.apiKey, options?.apiKey) }),
        requestOptions?.headers,
    );
}

function mainAppendList(form: Awaited<ReturnType<typeof core.newFormData>>, name: string, values: readonly string[] | string): void {
    if (typeof values === "string") {
        form.append(name, values);
        return;
    }
    if (!Array.isArray(values)) {
        throw new TypeError(`${name} must be an array of strings, such as ["a", "b"].`);
    }
    for (const value of values) {
        form.append(name, value);
    }
}

function mainWithModelHeader<V>(headers: Record<string, V>, model: string): Record<string, V | string> {
    const result: Record<string, V | string> = {};
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() !== "model") {
            result[key] = value;
        }
    }
    result.model = model;
    return result;
}

const mainLimits = (requestOptions?: Options) => ({
    timeoutMs: requestOptions?.timeoutInSeconds != null ? requestOptions.timeoutInSeconds * 1000 : 240000,
    ...(requestOptions?.maxRetries != null ? { maxRetries: requestOptions.maxRetries } : {}),
    ...(requestOptions?.abortSignal != null ? { abortSignal: requestOptions.abortSignal } : {}),
});

/** `voices.ivc.create()` of release 0.13.0. */
async function mainIvcCreate(clientOptions: FishAudioClient.Options, request: any, requestOptions?: Options): Promise<Raw> {
    const options = mainOptions(clientOptions);
    handleRejectionsLater(requestOptions?.headers);
    checkBodyFieldOptions(requestOptions, true);
    const _request = await core.newFormData();
    _request.append("type", request.type ?? "tts");
    _request.append("title", request.title);
    _request.append("train_mode", request.train_mode ?? "fast");
    for (const _file of request.voices) {
        await _request.appendFile("voices", _file);
    }
    if (request.visibility != null) _request.append("visibility", request.visibility);
    if (request.description != null) _request.append("description", request.description);
    if (request.cover_image != null) await _request.appendFile("cover_image", request.cover_image);
    if (request.texts != null) mainAppendList(_request, "texts", request.texts);
    if (request.tags != null) mainAppendList(_request, "tags", request.tags);
    if (request.enhance_audio_quality != null) _request.append("enhance_audio_quality", request.enhance_audio_quality.toString());
    if (requestOptions?.additionalBodyParameters != null) _request.setFields(requestOptions.additionalBodyParameters);
    const _maybeEncodedRequest = await _request.getRequest();
    const _response = await core.fetcher({
        url: await mainUrl(options, "model"),
        method: "POST",
        headers: mainHeaders(options, requestOptions),
        queryParameters: requestOptions?.queryParams ?? {},
        requestType: "file",
        duplex: _maybeEncodedRequest.duplex ?? "half",
        body: _maybeEncodedRequest.body,
        ...mainLimits(requestOptions),
    });
    if (_response.ok) {
        return { data: jsonObject(_response.body, _response.rawResponse, "POST /model"), rawResponse: _response.rawResponse };
    }
    throw toFishAudioError(_response.error, _response.rawResponse, "POST /model");
}

/** `voices.update()` of release 0.13.0. */
async function mainUpdate(clientOptions: FishAudioClient.Options, voiceId: string, request: any, requestOptions?: Options): Promise<Raw> {
    const options = mainOptions(clientOptions);
    handleRejectionsLater(requestOptions?.headers);
    checkBodyFieldOptions(requestOptions, true);
    const _request = await core.newFormData();
    if (request.title != null) _request.append("title", request.title);
    if (request.description != null) _request.append("description", request.description);
    if (request.cover_image != null) await _request.appendFile("cover_image", request.cover_image);
    if (request.visibility != null) _request.append("visibility", request.visibility);
    if (request.tags != null) mainAppendList(_request, "tags", request.tags);
    if (requestOptions?.additionalBodyParameters != null) _request.setFields(requestOptions.additionalBodyParameters);
    const _maybeEncodedRequest = await _request.getRequest();
    const _response = await core.fetcher({
        url: await mainUrl(options, fillPath({ path: "/model/{voice_id}", pathParams: { voice_id: voiceId } })),
        method: "PATCH",
        headers: mainHeaders(options, requestOptions),
        queryParameters: requestOptions?.queryParams ?? {},
        requestType: "file",
        duplex: _maybeEncodedRequest.duplex ?? "half",
        body: _maybeEncodedRequest.body,
        ...mainLimits(requestOptions),
    });
    if (_response.ok) {
        return { data: _response.body, rawResponse: _response.rawResponse };
    }
    throw toFishAudioError(_response.error, _response.rawResponse, "PATCH /model/{voice_id}", "nothing");
}

/** `voices.delete()` of release 0.13.0. */
async function mainDelete(clientOptions: FishAudioClient.Options, voiceId: string, requestOptions?: Options): Promise<Raw> {
    const options = mainOptions(clientOptions);
    handleRejectionsLater(requestOptions?.headers);
    checkBodyFieldOptions(requestOptions);
    const _response = await core.fetcher({
        url: await mainUrl(options, fillPath({ path: "/model/{voice_id}", pathParams: { voice_id: voiceId } })),
        method: "DELETE",
        headers: mainHeaders(options, requestOptions),
        queryParameters: requestOptions?.queryParams ?? {},
        ...mainLimits(requestOptions),
    });
    if (_response.ok) {
        return { data: _response.body, rawResponse: _response.rawResponse };
    }
    throw toFishAudioError(_response.error, _response.rawResponse, "DELETE /model/{voice_id}", "nothing");
}

/** `speechToText.convert()` of release 0.13.0. */
async function mainConvert(clientOptions: FishAudioClient.Options, request: any, requestOptions?: Options): Promise<Raw> {
    const options = mainOptions(clientOptions);
    handleRejectionsLater(requestOptions?.headers);
    checkBodyFieldOptions(requestOptions, true);
    const _request = await core.newFormData();
    await _request.appendFile("audio", request.audio);
    if (request.language != null) _request.append("language", request.language);
    _request.append("ignore_timestamps", String(request.ignore_timestamps ?? false));
    for (const field of ["tag_audio_events", "diarize", "num_speakers", "min_speakers", "max_speakers", "text_format", "verbatim"]) {
        const value = request[field];
        if (value != null) _request.append(field, String(value));
    }
    if (request.keyterms != null && !Array.isArray(request.keyterms)) {
        throw new TypeError('keyterms must be an array of strings, such as ["Acme"].');
    }
    for (const term of request.keyterms ?? []) _request.append("keyterms", term);
    if (requestOptions?.additionalBodyParameters != null) _request.setFields(requestOptions.additionalBodyParameters);
    const _maybeEncodedRequest = await _request.getRequest();
    let _headers = mainHeaders(options, requestOptions)!;
    if (request.model != null) _headers = mainWithModelHeader(_headers, request.model);
    _headers = checkingModel("asr", _headers);
    const _response = await core.fetcher({
        url: await mainUrl(options, "v1/asr"),
        method: "POST",
        headers: _headers,
        queryParameters: { ...requestOptions?.queryParams },
        requestType: "file",
        duplex: _maybeEncodedRequest.duplex ?? "half",
        body: _maybeEncodedRequest.body,
        ...mainLimits(requestOptions),
    });
    if (_response.ok) {
        return { data: jsonObject(_response.body, _response.rawResponse, "POST /v1/asr"), rawResponse: _response.rawResponse };
    }
    throw toFishAudioError(_response.error, _response.rawResponse, "POST /v1/asr");
}

// ---------------------------------------------------------------- Inputs

const bytes = (seed: number, length = 5) => Uint8Array.from({ length }, (_, i) => (seed * 31 + i * 7) % 256);
const dir = mkdtempSync(join(tmpdir(), "fish-moved-writes-"));
const onDisk = join(dir, "sample voice.wav");
writeFileSync(onDisk, bytes(9, 300));

/** Each kind of file the older calls take, made fresh for every run (a stream is read once). */
const FILES: [string, (seed: number) => unknown][] = [
    ["a File", (seed) => new File([bytes(seed)], `v${seed}.wav`, { type: "audio/wav" })],
    ["a Blob", (seed) => new Blob([bytes(seed)], { type: "audio/mpeg" })],
    ["a Buffer", (seed) => Buffer.from(bytes(seed))],
    ["a Uint8Array", (seed) => bytes(seed)],
    ["an ArrayBuffer", (seed) => bytes(seed).buffer],
    [
        "a ReadableStream",
        (seed) =>
            new ReadableStream<Uint8Array>({
                start(controller) {
                    controller.enqueue(bytes(seed, 3));
                    controller.enqueue(bytes(seed + 1, 4));
                    controller.close();
                },
            }),
    ],
    ["a Node Readable", (seed) => Readable.from([Buffer.from(bytes(seed, 3)), Buffer.from(bytes(seed + 1, 2))])],
    ["an fs.ReadStream", () => createReadStream(onDisk)],
    ["a string", (seed) => `text file ${seed}`],
];

interface Write {
    name: string;
    main: (clientOptions: FishAudioClient.Options, requestOptions?: Options) => Promise<Raw>;
    moved: (client: FishAudioClient, requestOptions?: Options) => core.HttpResponsePromise<unknown>;
    reply: Handler;
}

const VOICE = { _id: "v1", title: "t", samples: [], tags: ["a"], languages: [] };
const TRANSCRIPT = { text: "hi", duration: 1.5, segments: [] };

function ivc(name: string, request: () => any, reply = json(VOICE)): Write {
    return {
        name: `voices.ivc.create: ${name}`,
        main: (c, o) => mainIvcCreate(c, request(), o),
        moved: (client, o) => client.voices.ivc.create(request(), o),
        reply,
    };
}

function update(name: string, request: () => any, reply = empty(204)): Write {
    return {
        name: `voices.update: ${name}`,
        main: (c, o) => mainUpdate(c, "v 1/x", request(), o),
        moved: (client, o) => client.voices.update("v 1/x", request(), o),
        reply,
    };
}

function convert(name: string, request: () => any, reply = json(TRANSCRIPT)): Write {
    return {
        name: `speechToText.convert: ${name}`,
        main: (c, o) => mainConvert(c, request(), o),
        moved: (client, o) => client.speechToText.convert(request(), o),
        reply,
    };
}

const deleteVoice = (reply = empty(204)): Write => ({
    name: "voices.delete",
    main: (c, o) => mainDelete(c, "v 1/x", o),
    moved: (client, o) => client.voices.delete("v 1/x", o),
    reply,
});

const audioFile = () => new File([bytes(1)], "a.wav", { type: "audio/wav" });

const WRITES: Write[] = [
    ivc("two voice files, texts, tags, cover image and every field", () => ({
        type: "tts",
        title: "My voice",
        train_mode: "fast",
        voices: [new File([bytes(1)], "one.wav", { type: "audio/wav" }), new File([bytes(2)], "two.mp3", { type: "audio/mpeg" })],
        visibility: "unlist",
        description: "A description, with ünïcode",
        cover_image: new File([bytes(3)], "cover.png", { type: "image/png" }),
        texts: ["first text", "second text"],
        tags: ["calm", "narration"],
        enhance_audio_quality: true,
    })),
    ivc("the least it takes", () => ({ title: "t", voices: [audioFile()] })),
    ivc("texts and tags as single strings", () => ({ title: "t", voices: [audioFile()], texts: "only", tags: "one" })),
    ivc("empty lists and enhance_audio_quality false", () => ({
        title: "t",
        voices: [audioFile()],
        texts: [],
        tags: [],
        enhance_audio_quality: false,
    })),
    ...FILES.map(([kind, make]) =>
        ivc(`two voices and a cover image, each ${kind}`, () => ({
            title: "t",
            voices: [make(1), make(2)],
            cover_image: make(3),
            texts: ["a", "b"],
        })),
    ),
    update("the title only", () => ({ title: "New title" })),
    update("every field, with a cover image", () => ({
        title: "t",
        description: "d",
        cover_image: new File([bytes(4)], "cover.jpg", { type: "image/jpeg" }),
        visibility: "private",
        tags: ["x", "y", "z"],
    })),
    update("a cover image as a Buffer", () => ({ cover_image: Buffer.from(bytes(5)) })),
    update("a cover image as a Node Readable", () => ({ cover_image: Readable.from([Buffer.from(bytes(6))]) })),
    update("tags as a single string", () => ({ tags: "solo" })),
    update("nothing to change", () => ({})),
    update("answered with JSON", () => ({ title: "t" }), json({ status: "ok" })),
    deleteVoice(),
    deleteVoice(json({ status: "ok" })),
    convert("every field, a keyterms list and a model", () => ({
        audio: audioFile(),
        model: "transcribe-2-pro",
        language: "en",
        ignore_timestamps: true,
        tag_audio_events: false,
        diarize: "auto",
        num_speakers: 2,
        min_speakers: 1,
        max_speakers: 3,
        text_format: "spoken",
        verbatim: true,
        keyterms: ["Acme", "Fish Audio", "Acme"],
    })),
    convert("no model, no language, ignore_timestamps left out", () => ({ audio: audioFile() })),
    convert("ignore_timestamps false and an empty keyterms list", () => ({
        audio: audioFile(),
        model: "transcribe-1",
        ignore_timestamps: false,
        keyterms: [],
    })),
    ...FILES.map(([kind, make]) => convert(`audio as ${kind}`, () => ({ audio: make(7), model: "transcribe-2-pro", language: "zh" }))),
];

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
        { additionalBodyParameters: { tags: "replaced", new_field: 1, flag: false, gone: null, notes: new File(["n"], "notes.md") } },
    ],
];

// ---------------------------------------------------------------- Multipart

interface Part {
    headers: string[];
    name?: string;
    filename?: string;
    type?: string;
    payload: string;
}

function boundaryOf(seen: Seen): string | undefined {
    const type = seen.headers.find(([name]) => name === "content-type")?.[1];
    return type?.match(/boundary=(.+)$/)?.[1];
}

/** The parts of a multipart body, in order: their headers, name, file name, type, and payload as hex. */
function parts(seen: Seen): Part[] {
    const boundary = boundaryOf(seen);
    if (boundary === undefined) {
        throw new Error("not multipart");
    }
    const body = seen.body.toString("latin1");
    const pieces = body.split(`--${boundary}`);
    expect(pieces[0]).toBe("");
    expect(pieces.at(-1)).toBe("--\r\n");
    return pieces.slice(1, -1).map((piece) => {
        expect(piece.startsWith("\r\n") && piece.endsWith("\r\n")).toBe(true);
        const [head = "", ...rest] = piece.slice(2, -2).split("\r\n\r\n");
        const headers = head.split("\r\n");
        const disposition = headers.find((h) => /^content-disposition:/i.test(h)) ?? "";
        const type = headers.find((h) => /^content-type:/i.test(h))?.replace(/^content-type:\s*/i, "");
        return {
            headers,
            name: disposition.match(/ name="([^"]*)"/)?.[1],
            filename: disposition.match(/ filename="([^"]*)"/)?.[1],
            type,
            payload: Buffer.from(rest.join("\r\n\r\n"), "latin1").toString("hex"),
        };
    });
}

/** What was sent, with the multipart boundary replaced, so two requests can be compared whole. */
function normalised(seen: Seen) {
    const boundary = boundaryOf(seen);
    const swap = (text: string) => (boundary === undefined ? text : text.split(boundary).join("BOUNDARY"));
    return {
        method: seen.method,
        url: seen.url,
        headers: seen.headers.map(([name, value]) => [name, swap(value)]),
        body: swap(seen.body.toString("latin1")),
        parts: boundary === undefined ? undefined : parts(seen),
    };
}

// ---------------------------------------------------------------- Parity

describe.each(WRITES.map((write) => [write.name, write] as const))("%s, after the move", (_name, write) => {
    it.each(CASES)("sends what release 0.13.0 sent: %s", async (_case, options, requestOptions) => {
        reply = write.reply;
        const clientOptions = { apiKey: "key", baseUrl, ...options };
        const old = await write.main(clientOptions, requestOptions);
        const moved = await write.moved(new FishAudioClient(clientOptions), requestOptions).withRawResponse();
        expect(seen).toHaveLength(2);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        expect(moved.data).toEqual(old.data);
        expect(Object.keys(moved).sort()).toEqual(["data", "rawResponse"]);
        expect(moved.rawResponse.status).toBe(old.rawResponse.status);
        expect(moved.rawResponse.headers.get("content-type")).toBe(old.rawResponse.headers.get("content-type"));
    });
});

describe("the parts on the wire, as release 0.13.0 sent them", () => {
    it("voices.ivc.create: names in order, a list as repeated parts, files with their names and types", async () => {
        reply = json(VOICE);
        await new FishAudioClient({ apiKey: "key", baseUrl }).voices.ivc.create({
            title: "t",
            voices: [new File([bytes(1)], "one.wav", { type: "audio/wav" }), Buffer.from(bytes(2)) as never],
            cover_image: Readable.from([Buffer.from(bytes(3))]) as never,
            texts: ["a", "b"],
            tags: ["x", "y"],
        });
        expect(parts(seen[0]!).map(({ name, filename, type, payload }) => [name, filename, type, payload])).toEqual([
            ["type", undefined, undefined, Buffer.from("tts").toString("hex")],
            ["title", undefined, undefined, Buffer.from("t").toString("hex")],
            ["train_mode", undefined, undefined, Buffer.from("fast").toString("hex")],
            ["voices", "one.wav", "audio/wav", Buffer.from(bytes(1)).toString("hex")],
            ["voices", "blob", "application/octet-stream", Buffer.from(bytes(2)).toString("hex")],
            ["cover_image", "blob", "application/octet-stream", Buffer.from(bytes(3)).toString("hex")],
            ["texts", undefined, undefined, Buffer.from("a").toString("hex")],
            ["texts", undefined, undefined, Buffer.from("b").toString("hex")],
            ["tags", undefined, undefined, Buffer.from("x").toString("hex")],
            ["tags", undefined, undefined, Buffer.from("y").toString("hex")],
        ]);
    });

    it("an fs.ReadStream is named after its file", async () => {
        await new FishAudioClient({ apiKey: "key", baseUrl }).speechToText.convert({ audio: createReadStream(onDisk) as never });
        expect(parts(seen[0]!)[0]).toMatchObject({ name: "audio", filename: "sample voice.wav", type: "application/octet-stream" });
    });

    it("speechToText.convert: one keyterms part per term, the model in a header", async () => {
        reply = json(TRANSCRIPT);
        await new FishAudioClient({ apiKey: "key", baseUrl, headers: { MODEL: "transcribe-1" } }).speechToText.convert(
            { audio: audioFile(), model: "transcribe-2-pro", keyterms: ["A", "B"] },
            { headers: { Model: "other" } },
        );
        expect(parts(seen[0]!).map(({ name }) => name)).toEqual(["audio", "ignore_timestamps", "keyterms", "keyterms"]);
        expect(seen[0]!.headers.filter(([name]) => name === "model")).toEqual([["model", "transcribe-2-pro"]]);
    });

    it("speechToText.convert: a model header from the client, without one in the request", async () => {
        reply = json(TRANSCRIPT);
        const options = { apiKey: "key", baseUrl, headers: { Model: "transcribe-2-pro" } };
        await mainConvert(options, { audio: audioFile() });
        await new FishAudioClient(options).speechToText.convert({ audio: audioFile() });
        expect(seen.map((s) => s.headers.filter(([name]) => name === "model"))).toEqual([
            [["model", "transcribe-2-pro"]],
            [["model", "transcribe-2-pro"]],
        ]);
    });

    it("voices.update: multipart even with nothing to change, as before", async () => {
        await new FishAudioClient({ apiKey: "key", baseUrl }).voices.update("v1", {});
        expect(seen[0]!.method).toBe("PATCH");
        expect(seen[0]!.headers.find(([name]) => name === "content-type")?.[1]).toMatch(/^multipart\/form-data; boundary=/);
        expect(parts(seen[0]!)).toEqual([]);
    });

    it("voices.delete: no body and no content type, as before", async () => {
        await new FishAudioClient({ apiKey: "key", baseUrl }).voices.delete("v1");
        expect(seen[0]!.body.length).toBe(0);
        expect(seen[0]!.headers.map(([name]) => name)).not.toContain("content-type");
    });
});

// ---------------------------------------------------------------- Behaviour

const BEHAVIOUR: Write[] = [
    ivc("two voice files", () => ({ title: "t", voices: [audioFile(), audioFile()] })),
    update("a title", () => ({ title: "t" })),
    deleteVoice(),
    convert("a File", () => ({ audio: audioFile(), model: "transcribe-2-pro" })),
];

describe.each(BEHAVIOUR.map((write) => [write.name.split(":")[0]!, write] as const))("%s on the shared core", (name, write) => {
    const operation = {
        "voices.ivc.create": "POST /model",
        "voices.update": "PATCH /model/{voice_id}",
        "voices.delete": "DELETE /model/{voice_id}",
        "speechToText.convert": "POST /v1/asr",
    }[name]!;
    const note = {
        "voices.ivc.create": "The API may have created the voice: list your voices before you create it again, or you may get two.",
        "voices.update": "The API may have applied the change; sending it again is safe.",
        "voices.delete": "It may already be deleted; sending it again is safe, and returns 404 if it was.",
        "speechToText.convert": "The API may have transcribed the audio; sending it again is safe, but may bill it twice.",
    }[name]!;
    const client = (options: FishAudioClient.Options = {}) => new FishAudioClient({ apiKey: "key", baseUrl, ...options });

    beforeEach(() => {
        reply = write.reply;
    });

    it.each([408, 429, 500, 502, 503, 504])("is sent again on %i, the same bytes every time, as before (D1)", async (status) => {
        handlers = [(_q, r) => r.writeHead(status, { "Retry-After": "0" }).end(), empty(status)];
        await write.moved(client());
        expect(seen).toHaveLength(3);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        expect(normalised(seen[2]!)).toEqual(normalised(seen[0]!));
    });

    it("is sent three times in all on a lasting 503, as before", async () => {
        for (const run of [() => write.main({ apiKey: "key", baseUrl }, {}), () => write.moved(client())]) {
            handlers = [0, 1, 2].map(() => (_q: IncomingMessage, r: ServerResponse) => r.writeHead(503, { "Retry-After": "0" }).end());
            await expect(run()).rejects.toMatchObject({ statusCode: 503 });
        }
        expect(seen).toHaveLength(6);
    }, 15_000);

    it.each([400, 401, 404, 409, 422])("is sent once on %i, with the error of release 0.13.0", async (status) => {
        const errors: unknown[] = [];
        for (const run of [() => write.main({ apiKey: "key", baseUrl }, {}), () => write.moved(client())]) {
            handlers = [json({ detail: [{ loc: ["body", "title"], msg: "required" }], message: "bad" }, status)];
            errors.push(await run().catch((e: unknown) => e));
        }
        expect(seen).toHaveLength(2);
        const [old, moved] = errors as FishAudioError[];
        expect(moved!.constructor).toBe(old!.constructor);
        // A 401 also says where the SDK reads the key from.
        const added = status === 401 ? ". Check your API key: the SDK reads it from the apiKey option or the FISH_API_KEY environment variable." : "";
        expect(moved!.message).toBe(`${old!.message}${added}`);
        expect(moved!.statusCode).toBe(old!.statusCode);
        expect(moved!.body).toEqual(old!.body);
    });

    it("throws for a 200 that is not JSON as release 0.13.0 did", async () => {
        const errors: unknown[] = [];
        for (const run of [() => write.main({ apiKey: "key", baseUrl }, {}), () => write.moved(client())]) {
            handlers = [(_q, r) => r.writeHead(200, { "Content-Type": "text/html" }).end("<html>portal</html>")];
            errors.push(await run().catch((e: unknown) => e));
        }
        const [old, moved] = errors as FishAudioError[];
        expect(moved).toBeInstanceOf(FishAudioError);
        expect(moved!.message).toBe(old!.message);
        expect(moved!.body).toBe(old!.body);
        expect(moved!.statusCode).toBe(200);
    });

    it("is not sent again after a lost connection, and says the API may have processed it", async () => {
        handlers = [drop, drop, drop];
        const error = await write.moved(client()).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(FishAudioConnectionError);
        expect((error as Error).message).toMatch(
            new RegExp(`^Connection failed on ${operation.replace(/[{}]/g, "\\$&")}: .*\\. ${note.replace(/[.;]/g, "\\$&")}$`),
        );
        expect((error as FishAudioError).rawResponse?.status).toBe(0);
        expect(seen).toHaveLength(1);
    });

    it("is not sent again after a timeout, and says the API may have processed it", async () => {
        handlers = [() => {}];
        const error = await write.moved(client(), { timeoutInSeconds: 0.2 }).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect((error as Error).message).toBe(
            `${operation} did not answer within 0.2 s. Pass a larger timeoutInSeconds to wait longer. ${note}`,
        );
        expect((error as FishAudioError).rawResponse?.status).toBe(499);
        expect(seen).toHaveLength(1);
    });

    it("an abort before sending has the stand-in rawResponse of release 0.13.0", async () => {
        const controller = new AbortController();
        controller.abort();
        const errors: unknown[] = [];
        for (const run of [
            () => write.main({ apiKey: "key", baseUrl }, { abortSignal: controller.signal }),
            () => write.moved(client(), { abortSignal: controller.signal }),
        ]) {
            errors.push(await run().catch((e: unknown) => e));
        }
        for (const error of errors) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as Error).message).toBe("The user aborted a request");
            expect((error as FishAudioError).rawResponse?.status).toBe(499);
        }
        expect(seen).toHaveLength(0);
    });

    it("takes the client's maxRetries and timeoutInSeconds (D2)", async () => {
        handlers = [empty(503)];
        await expect(write.moved(client({ maxRetries: 0 }))).rejects.toMatchObject({ statusCode: 503 });
        expect(seen).toHaveLength(1);
        handlers = [() => {}];
        await expect(write.moved(client({ timeoutInSeconds: 0.1, maxRetries: 0 }))).rejects.toBeInstanceOf(FishAudioTimeoutError);
        handlers = [empty(503)];
        await write.moved(client({ maxRetries: 0 }), { maxRetries: 1 });
        expect(seen).toHaveLength(4);
    });

    it("refuses a redirect (D3) and sends nothing to where it points", async () => {
        handlers = [(_q, r) => r.writeHead(307, { Location: `${baseUrl}/elsewhere?token=secret` }).end()];
        const error = await write.moved(client()).then(
            () => undefined,
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as Error).message).toBe(
            `HTTP 307: ${operation} is redirected to ${baseUrl}/elsewhere, which the SDK does not follow. Check baseUrl.`,
        );
        expect(seen).toHaveLength(1);
    });

    it("fails at once when the API asks for a wait of more than 60 s", async () => {
        handlers = [(_q, r) => r.writeHead(429, { "Retry-After": "61" }).end()];
        await expect(write.moved(client())).rejects.toMatchObject({ statusCode: 429, retryAfter: 61 });
        expect(seen).toHaveLength(1);
    });

    it("waits for X-RateLimit-Reset before sending again, as before", async () => {
        const reset = String(Math.ceil(Date.now() / 1000) + 1);
        handlers = [(_q, r) => r.writeHead(429, { "X-RateLimit-Reset": reset }).end()];
        await write.moved(client());
        expect(seen).toHaveLength(2);
        expect(seen[1]!.at).toBeGreaterThanOrEqual(Number(reset) * 1000 - 20);
    });

    it("returns an HttpResponsePromise, as before", () => {
        const promise = write.moved(client());
        expect(promise).toBeInstanceOf(core.HttpResponsePromise);
        return promise;
    });
});

describe("uploads that are streams", () => {
    it("are read once, before the first attempt, so an attempt sent again carries the same bytes", async () => {
        reply = json(VOICE);
        handlers = [empty(503)];
        let pulls = 0;
        const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
                pulls++;
                controller.enqueue(bytes(8, 4));
                if (pulls === 2) controller.close();
            },
        });
        await new FishAudioClient({ apiKey: "key", baseUrl }).voices.ivc.create({ title: "t", voices: [stream as never] });
        expect(seen).toHaveLength(2);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        expect(parts(seen[1]!).find((part) => part.name === "voices")?.payload).toBe(
            Buffer.concat([Buffer.from(bytes(8, 4)), Buffer.from(bytes(8, 4))]).toString("hex"),
        );
    });

    it("an error while reading one rejects with that error, and nothing is sent, as before", async () => {
        const broken = new Readable({
            read() {
                this.destroy(new Error("disk gone"));
            },
        });
        for (const run of [
            () => mainConvert({ apiKey: "key", baseUrl }, { audio: broken }),
            () => new FishAudioClient({ apiKey: "key", baseUrl }).speechToText.convert({ audio: broken as never }),
        ]) {
            await expect(run()).rejects.toThrow("disk gone");
        }
        expect(seen).toHaveLength(0);
    });
});

describe("checks before anything is sent, as before", () => {
    it.each([
        ["keyterms as a string", () => ({ audio: audioFile(), keyterms: "Acme" })],
    ])("speechToText.convert refuses %s with the TypeError of release 0.13.0", async (_name, request) => {
        const errors: unknown[] = [];
        errors.push(await mainConvert({ apiKey: "key", baseUrl }, request()).catch((e: unknown) => e));
        errors.push(await new FishAudioClient({ apiKey: "key", baseUrl }).speechToText.convert(request() as never).catch((e: unknown) => e));
        for (const error of errors) {
            expect(error).toBeInstanceOf(TypeError);
            expect((error as Error).message).toBe((errors[0] as Error).message);
        }
        expect(seen).toHaveLength(0);
    });

    it.each([
        ["texts", { texts: 3 }],
        ["tags", { tags: { a: 1 } }],
    ])("voices.ivc.create refuses %s that is not a list with the TypeError of release 0.13.0", async (_name, extra) => {
        const request = () => ({ title: "t", voices: [audioFile()], ...extra });
        const errors: unknown[] = [];
        errors.push(await mainIvcCreate({ apiKey: "key", baseUrl }, request()).catch((e: unknown) => e));
        errors.push(await new FishAudioClient({ apiKey: "key", baseUrl }).voices.ivc.create(request() as never).catch((e: unknown) => e));
        for (const error of errors) {
            expect(error).toBeInstanceOf(TypeError);
            expect((error as Error).message).toBe((errors[0] as Error).message);
        }
        expect(seen).toHaveLength(0);
    });

    it("a refused voice id throws before sending, as before", async () => {
        for (const run of [
            () => new FishAudioClient({ apiKey: "key", baseUrl }).voices.update("..", { title: "t" }),
            () => new FishAudioClient({ apiKey: "key", baseUrl }).voices.delete(" . "),
        ]) {
            await expect(run()).rejects.toBeInstanceOf(FishAudioError);
        }
        expect(seen).toHaveLength(0);
    });

    it("bodyParams, which these calls do not take, is ignored, as before", async () => {
        const options = { bodyParams: { injected: "x" } } as Options;
        await mainDelete({ apiKey: "key", baseUrl }, "v1", options);
        await new FishAudioClient({ apiKey: "key", baseUrl }).voices.delete("v1", options);
        await mainUpdate({ apiKey: "key", baseUrl }, "v1", { title: "t" }, options);
        await new FishAudioClient({ apiKey: "key", baseUrl }).voices.update("v1", { title: "t" }, options);
        expect(normalised(seen[1]!)).toEqual(normalised(seen[0]!));
        expect(normalised(seen[3]!)).toEqual(normalised(seen[2]!));
        expect(seen[3]!.body.toString()).not.toContain("injected");
    });
});

describe("what changes, as the changelog lists it", () => {
    const client = () => new FishAudioClient({ apiKey: "key", baseUrl });

    it("a caller's Content-Type on an upload is replaced by the multipart one with its boundary", async () => {
        reply = json(VOICE);
        const options = { headers: { "Content-Type": "multipart/form-data" } };
        await mainIvcCreate({ apiKey: "key", baseUrl }, { title: "t", voices: [audioFile()] }, options);
        await client().voices.ivc.create({ title: "t", voices: [audioFile()] }, options);
        const types = seen.map((s) => s.headers.find(([name]) => name === "content-type")?.[1]);
        expect(types[0]).toBe("multipart/form-data");
        expect(types[1]).toMatch(/^multipart\/form-data; boundary=/);
    });

    it("a null query value is left out instead of sent empty", async () => {
        const options = { queryParams: { gone: null, kept: "1" } };
        await mainDelete({ apiKey: "key", baseUrl }, "v1", options);
        await client().voices.delete("v1", options);
        expect(seen.map((s) => s.url)).toEqual(["/model/v1?gone=&kept=1", "/model/v1?kept=1"]);
    });

    it("a header in two spellings is sent once, with the later value", async () => {
        const options = { headers: { Accept: "a", accept: "b" } };
        await mainDelete({ apiKey: "key", baseUrl }, "v1", options);
        await client().voices.delete("v1", options);
        expect(seen.map((s) => s.headers.find(([name]) => name === "accept")?.[1])).toEqual(["a, b", "b"]);
    });

    it("an abort while waiting to send again stops at once", async () => {
        handlers = [(_q, r) => r.writeHead(503, { "Retry-After": "30" }).end()];
        const controller = new AbortController();
        const started = Date.now();
        const pending = client().voices.delete("v1", { abortSignal: controller.signal });
        setTimeout(() => controller.abort(), 100);
        await expect(pending).rejects.toThrow("The user aborted a request");
        expect(Date.now() - started).toBeLessThan(2_000);
        expect(seen).toHaveLength(1);
    });
});

describe("after review: what decides another attempt", () => {
    const client = () => new FishAudioClient({ apiKey: "key", baseUrl });

    it("an error a header function throws ends the call, even with a status, and is never sent again", async () => {
        reply = json(VOICE);
        handlers = [(_q, r) => r.writeHead(503, { "Retry-After": "0" }).end()];
        let runs = 0;
        const header = () => {
            runs++;
            if (runs === 2) throw new FishAudioError({ message: "upstream", statusCode: 503 });
            return "ok";
        };
        const error = await client()
            .voices.ivc.create({ title: "t", voices: [audioFile()] }, { headers: { "X-Token": header } })
            .catch((e: unknown) => e);
        expect((error as Error).message).toContain("upstream");
        expect(seen).toHaveLength(1);
        expect(runs).toBe(2);
    });

    it("the call's header entries and query are read once at the start; header functions on each attempt", async () => {
        const options = {
            headers: { "Idempotency-Key": "once", "X-Count": undefined as unknown as () => string },
            queryParams: { tag: "a" } as Record<string, unknown>,
        };
        let count = 0;
        options.headers["X-Count"] = () => String(++count);
        handlers = [
            (_q, r) => {
                options.queryParams.tag = "b";
                delete (options.headers as Record<string, unknown>)["Idempotency-Key"];
                r.writeHead(503, { "Retry-After": "0" }).end();
            },
        ];
        await client().voices.delete("v1", options);
        expect(seen.map((s) => s.url)).toEqual(["/model/v1?tag=a", "/model/v1?tag=a"]);
        expect(seen.map((s) => s.headers.find(([name]) => name === "idempotency-key")?.[1])).toEqual(["once", "once"]);
        expect(seen.map((s) => s.headers.find(([name]) => name === "x-count")?.[1])).toEqual(["1", "2"]);
    });

    it("an idempotencyKey option, which these calls do not take, leaves an Idempotency-Key header as it is", async () => {
        reply = json(VOICE);
        handlers = [(_q, r) => r.writeHead(503, { "Retry-After": "0" }).end()];
        await client().voices.ivc.create({ title: "t", voices: [audioFile()] }, {
            idempotencyKey: "other",
            headers: { "Idempotency-Key": "once" },
        } as never);
        expect(seen.map((s) => s.headers.find(([name]) => name === "idempotency-key")?.[1])).toEqual(["once", "once"]);
    });

    it("waits as the headers say, not a retry_after in the body: a reset 120 s away fails at once", async () => {
        const reset = String(Math.ceil(Date.now() / 1000) + 120);
        handlers = [
            (_q, r) => r.writeHead(429, { "Content-Type": "application/json", "X-RateLimit-Reset": reset }).end('{"retry_after":0}'),
        ];
        await expect(client().voices.delete("v1")).rejects.toMatchObject({ statusCode: 429 });
        expect(seen).toHaveLength(1);
    });

    it("waits as the headers say, not a retry_after in the body: a short reset is waited for and sent again", async () => {
        const reset = String(Math.ceil(Date.now() / 1000) + 1);
        handlers = [
            (_q, r) => r.writeHead(429, { "Content-Type": "application/json", "X-RateLimit-Reset": reset }).end('{"retry_after":61}'),
        ];
        await client().voices.delete("v1");
        expect(seen).toHaveLength(2);
        expect(seen[1]!.at).toBeGreaterThanOrEqual(Number(reset) * 1000 - 20);
    });

    it("a Retry-After header wins over a retry_after in the body", async () => {
        handlers = [(_q, r) => r.writeHead(503, { "Content-Type": "application/json", "Retry-After": "0" }).end('{"retry_after":61}')];
        await client().voices.delete("v1");
        expect(seen).toHaveLength(2);
    });

    it("a 503 whose body then stalls until the timeout is not sent again", async () => {
        handlers = [
            (_q, r) => {
                r.writeHead(503, { "Content-Type": "application/json" });
                r.write("{");
            },
        ];
        const error = await client().voices.delete("v1", { timeoutInSeconds: 0.3 }).catch((e: unknown) => e);
        expect(error).toMatchObject({ statusCode: 503 });
        expect((error as Error).cause).toBeInstanceOf(FishAudioTimeoutError);
        expect(seen).toHaveLength(1);
    });

    it("a 503 whose connection then breaks is sent again, as before: the status has arrived", async () => {
        handlers = [
            (_q, r) => {
                r.writeHead(503, { "Content-Type": "application/json", "Retry-After": "0" });
                r.write("{");
                setTimeout(() => r.socket?.destroy(), 20);
            },
        ];
        await client().voices.delete("v1");
        expect(seen).toHaveLength(2);
    });

    it("a list too long to spread into a call is sent whole, one part per item", async () => {
        const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
        vi.stubGlobal("fetch", fetchMock);
        try {
            const tags = Array.from({ length: 200_000 }, (_, i) => `t${i}`);
            await client().voices.update("v1", { tags });
            const body = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData;
            expect(body.getAll("tags")).toHaveLength(200_000);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe("after the second review", () => {
    it("an error of another call, thrown by a header function, ends this call: the write is not sent again", async () => {
        reply = json(VOICE);
        // The POST gets a 503; the header function's own call then gets a 503 too.
        handlers = [(_q, r) => r.writeHead(503, { "Retry-After": "0" }).end(), (_q, r) => r.writeHead(503).end()];
        const other = new FishAudioClient({ apiKey: "key", baseUrl });
        let runs = 0;
        const token = async () => {
            runs++;
            if (runs === 2) await other.user.get_api_credit({ maxRetries: 0 });
            return "t";
        };
        const error = await new FishAudioClient({ apiKey: "key", baseUrl })
            .voices.ivc.create({ title: "t", voices: [audioFile()] }, { headers: { "X-Token": token } })
            .catch((e: unknown) => e);
        expect(error).toMatchObject({ statusCode: 503 });
        expect(seen.map((s) => s.method)).toEqual(["POST", "GET"]);
        expect(runs).toBe(2);
    });

    it("a user and password in the base URL never appear in an error message", async () => {
        const url = new URL(baseUrl);
        const error = await new FishAudioClient({ apiKey: "key", baseUrl: `http://user:secret@${url.host}` })
            .voices.delete("v1")
            .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as Error).message).not.toContain("secret");
        expect((error as Error).message).toContain("http://***@");
        expect((error as Error).message).not.toMatch(NOTE);
        expect(seen).toHaveLength(0);
    });

    it.each(["wss://api.example", "localhost:8080"])("a base URL fetch refuses (%s) gets no note that the API may have processed it", async (base) => {
        const error = await new FishAudioClient({ apiKey: "key", baseUrl: base }).voices.delete("v1").catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as Error).message).not.toMatch(NOTE);
    });

    it("a TLS certificate refused in the handshake gets no note that the API may have processed it", async () => {
        const certificate = Object.assign(new Error("self-signed certificate"), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
        vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed", { cause: certificate }))));
        try {
            const error = await new FishAudioClient({ apiKey: "key", baseUrl: "https://self-signed.example" })
                .voices.delete("v1")
                .catch((e: unknown) => e);
            expect(error).toBeInstanceOf(FishAudioConnectionError);
            expect((error as Error).message).not.toMatch(NOTE);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it.each(["close", "garbage"] as const)(
        "a TLS handshake that fails (the server does %s) gets no note that the API may have processed it",
        async (end) => {
            const tcp = createTcpServer((socket) => {
                socket.once("data", () => (end === "close" ? socket.end() : socket.end("HTTP/1.1 200 OK\r\n\r\n")));
            });
            await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
            try {
                const error = await new FishAudioClient({ apiKey: "key", baseUrl: `https://127.0.0.1:${(tcp.address() as AddressInfo).port}` })
                    .voices.delete("v1")
                    .catch((e: unknown) => e);
                expect(error).toBeInstanceOf(FishAudioConnectionError);
                expect((error as Error).message).not.toMatch(NOTE);
            } finally {
                await new Promise<void>((resolve) => tcp.close(() => resolve()));
            }
        },
    );

    it("a connection lost after the request was sent keeps the note", async () => {
        handlers = [drop];
        const error = await new FishAudioClient({ apiKey: "key", baseUrl }).voices.delete("v1").catch((e: unknown) => e);
        expect((error as Error).message).toMatch(/\. It may already be deleted; sending it again is safe, and returns 404 if it was\.$/);
    });
});

describe("after the second review, against release 0.13.0", () => {
    it("a header function's error from another call: one POST, as before", async () => {
        const runs: number[] = [];
        for (const run of [
            (o: Options) => mainIvcCreate({ apiKey: "key", baseUrl }, { title: "t", voices: [audioFile()] }, o),
            (o: Options) => new FishAudioClient({ apiKey: "key", baseUrl }).voices.ivc.create({ title: "t", voices: [audioFile()] }, o),
        ]) {
            seen = [];
            handlers = [(_q, r) => r.writeHead(503, { "Retry-After": "0" }).end(), (_q, r) => r.writeHead(503).end()];
            const other = new FishAudioClient({ apiKey: "key", baseUrl });
            let calls = 0;
            const token = async () => {
                calls++;
                if (calls === 2) await other.user.get_api_credit({ maxRetries: 0 });
                return "t";
            };
            // Release 0.13.0 wrapped it in a FishAudioError of its message; now it ends the call as it is.
            await expect(run({ headers: { "X-Token": token } })).rejects.toThrow("HTTP 503");
            runs.push(seen.filter((s) => s.method === "POST").length);
        }
        expect(runs).toEqual([1, 1]);
    }, 15_000);

    it("a base URL fetch refuses: no note, before or now", async () => {
        const errors: unknown[] = [];
        for (const run of [
            () => mainDelete({ apiKey: "key", baseUrl: "wss://api.example" }, "v1"),
            () => new FishAudioClient({ apiKey: "key", baseUrl: "wss://api.example" }).voices.delete("v1"),
        ]) {
            errors.push(await run().catch((e: unknown) => e));
        }
        for (const error of errors) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as Error).message).not.toMatch(NOTE);
        }
    });

    it("credentials in the base URL: release 0.13.0 put them in the message; now they are hidden", async () => {
        const base = `http://user:secret@${new URL(baseUrl).host}`;
        const old = await mainDelete({ apiKey: "key", baseUrl: base }, "v1").catch((e: unknown) => e);
        const moved = await new FishAudioClient({ apiKey: "key", baseUrl: base }).voices.delete("v1").catch((e: unknown) => e);
        expect((old as Error).message).toContain("user:secret@");
        expect((moved as Error).message).not.toContain("secret");
    });
});

describe("a baseUrl with a query, against release 0.13.0", () => {
    it("keeps it the same without queryParams, and now joins queryParams after it with &", async () => {
        const options = { apiKey: "key", baseUrl: `${baseUrl}/api?tenant=a` };
        await mainDelete(options, "v1");
        await new FishAudioClient(options).voices.delete("v1");
        await mainDelete(options, "v1", { queryParams: { extra: 1 } });
        await new FishAudioClient(options).voices.delete("v1", { queryParams: { extra: 1 } });
        expect(seen.map((s) => s.url)).toEqual([
            "/api/model/v1?tenant=a",
            "/api/model/v1?tenant=a",
            "/api/model/v1?tenant=a?extra=1",
            "/api/model/v1?tenant=a&extra=1",
        ]);
    });
});

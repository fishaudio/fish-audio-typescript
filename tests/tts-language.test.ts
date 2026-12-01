/// <reference types="node" />
import { decode, encode } from "@msgpack/msgpack";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";
import { FishAudioClient, RealtimeEvents, type TTSRequest } from "../src/index.js";

type Body = Record<string, unknown>;

// A field set to undefined is not sent; any other value is sent as given.
// Sent as nil, an undefined `format` gets HTTP 400 from the API, and on
// /v1/tts/live the socket closes with no audio.
const REQUEST: TTSRequest = { text: "Hola", language: undefined, format: undefined, prosody: { speed: undefined } };
const SENT: Body = { text: "Hola", prosody: {} };
const AS_GIVEN: Array<[string, Partial<TTSRequest>, Body]> = [
    ["a tag", { language: "ES_mx" }, { language: "ES_mx" }],
    ["an empty string", { language: "" }, { language: "" }],
    ["null, which the API reads as unset", { language: null }, { language: null }],
];

afterEach(() => {
    vi.unstubAllGlobals();
});

async function convertBody(request: TTSRequest): Promise<Body> {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(Uint8Array.of(1)));
    vi.stubGlobal("fetch", fetchMock);
    await new FishAudioClient({ apiKey: "test-key" }).textToSpeech.convert(request);
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/v1\/tts$/);
    return decode(fetchMock.mock.calls[0]?.[1]?.body as Uint8Array) as Body;
}

/** Runs convertRealtime against a local /v1/tts/live and returns the start event's request. */
async function startRequest(request: TTSRequest): Promise<Body> {
    const http: Server = createServer();
    const wss = new WebSocketServer({ server: http, path: "/v1/tts/live" });
    const starts: Body[] = [];
    wss.on("connection", (socket) => {
        socket.on("message", (data) => {
            const message = decode(new Uint8Array(data as Buffer)) as Body;
            if (message.event !== "start") return;
            starts.push(message.request as Body);
            socket.send(encode({ event: "finish", reason: "stop" }));
        });
    });
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    try {
        const { port } = http.address() as AddressInfo;
        const client = new FishAudioClient({ apiKey: "test-key", baseUrl: `http://127.0.0.1:${port}` });
        const connection = await client.textToSpeech.convertRealtime(request, ["Hola"]);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
        connection.close();
        expect(starts).toHaveLength(1);
        return starts[0]!;
    } finally {
        for (const socket of wss.clients) socket.terminate();
        http.closeAllConnections();
        await new Promise<void>((resolve) => http.close(() => resolve()));
    }
}

describe("which TTS request fields are sent", () => {
    it("convert does not send undefined fields", async () => {
        expect(await convertBody(REQUEST)).toEqual(SENT);
    });

    it.each(AS_GIVEN)("convert sends %s as given", async (_name, fields, expected) => {
        expect(await convertBody({ text: "Hola", ...fields })).toEqual({ text: "Hola", ...expected });
    });

    it("the convertRealtime start event does not send undefined fields", async () => {
        expect(await startRequest(REQUEST)).toEqual(SENT);
    });

    it.each(AS_GIVEN)("the convertRealtime start event sends %s as given", async (_name, fields, expected) => {
        expect(await startRequest({ text: "Hola", ...fields })).toEqual({ text: "Hola", ...expected });
    });
});

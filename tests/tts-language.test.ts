/// <reference types="node" />
import { decode, encode } from "@msgpack/msgpack";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, RealtimeEvents, type TTSRequest } from "../src/index.js";
import { serializeTtsRequest } from "../src/api/resources/textToSpeech/serialize.js";
import { startRealtimeServer, type Message } from "./realtimeServer.js";

// A field set to undefined is not sent; any other value is sent as given.
// Sent as nil, an undefined `format` gets HTTP 400 from the API, and on
// /v1/tts/live the socket closes with no audio.
// What a caller without exactOptionalPropertyTypes, or in plain JavaScript, may pass.
const REQUEST = { text: "Hola", language: undefined, format: undefined, prosody: { speed: undefined } } as unknown as TTSRequest;
const SENT: Message = { text: "Hola", prosody: {} };
const AS_GIVEN: Array<[string, Partial<TTSRequest>, Message]> = [
    ["a tag", { language: "ES_mx" }, { language: "ES_mx" }],
    ["an empty string", { language: "" }, { language: "" }],
    ["null, which the API reads as unset", { language: null }, { language: null }],
];

afterEach(() => {
    vi.unstubAllGlobals();
});

async function convertBody(request: TTSRequest): Promise<Message> {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(Uint8Array.of(1)));
    vi.stubGlobal("fetch", fetchMock);
    await new FishAudioClient({ apiKey: "test-key" }).textToSpeech.convert(request);
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/v1\/tts$/);
    return decode(fetchMock.mock.calls[0]?.[1]?.body as Uint8Array) as Message;
}

/** Runs convertRealtime against a local /v1/tts/live and returns the start event's request. */
async function startRequest(request: TTSRequest): Promise<Message> {
    const server = await startRealtimeServer(async (connection) => {
        await connection.next(); // start
        connection.socket.send(encode({ event: "finish", reason: "stop" }));
    });
    try {
        const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
        const connection = await client.textToSpeech.convertRealtime(request, ["Hola"]);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
        connection.close();
        const start = (await server.connection()).received[0];
        expect(start?.event).toBe("start");
        return start!.request as Message;
    } finally {
        await server.close();
    }
}

describe("which TTS request fields are sent", () => {
    it("convert does not send undefined fields", async () => {
        expect(await convertBody(REQUEST)).toEqual(SENT);
    });

    it("convert does not send undefined fields of a request with references", async () => {
        const references = [{ audio: new File([Uint8Array.of(1, 2, 3)], "clip.wav"), text: "hi" }];
        const body = decode(await serializeTtsRequest({ ...REQUEST, references })) as Message;
        expect(body).toEqual({ ...SENT, references: [{ text: "hi", audio: Uint8Array.of(1, 2, 3) }] });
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

/// <reference types="node" />
import { decode, encode } from "@msgpack/msgpack";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";
import { FishAudioClient, RealtimeEvents, StartEvent, type TTSRequest } from "../src/index.js";
import { serializeTtsRequest } from "../src/api/resources/textToSpeech/serialize.js";

type Body = Record<string, unknown>;

// [request fields, expected language on the wire; undefined means the key is absent]
const CASES: Array<[string, Partial<TTSRequest>, string | undefined]> = [
    ["unset", {}, undefined],
    ["explicit undefined", { language: undefined }, undefined],
    ["null", { language: null }, undefined],
    ["a tag", { language: "es-MX" }, "es-MX"],
    ["a tag as given", { language: "ES_mx" }, "ES_mx"],
    ["an empty string as given", { language: "" }, ""],
];

function expectLanguage(body: Body, expected: string | undefined): void {
    if (expected === undefined) {
        expect(Object.keys(body)).not.toContain("language");
    } else {
        expect(body.language).toBe(expected);
    }
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("language on POST /v1/tts", () => {
    it.each(CASES)("serializeTtsRequest: %s", async (_name, fields, expected) => {
        const body = decode(await serializeTtsRequest({ text: "Hola", ...fields })) as Body;
        expectLanguage(body, expected);
    });

    it.each(CASES)("convert: %s", async (_name, fields, expected) => {
        const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(Uint8Array.of(1)));
        vi.stubGlobal("fetch", fetchMock);
        const client = new FishAudioClient({ apiKey: "test-key" });

        await client.textToSpeech.convert({ text: "La entrada cuesta $300.", ...fields });

        const init = fetchMock.mock.calls[0]?.[1];
        expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/v1\/tts$/);
        expectLanguage(decode(init?.body as Uint8Array) as Body, expected);
    });

    it("keeps the other fields when language is dropped", async () => {
        const body = decode(
            await serializeTtsRequest({ text: "Hola", language: undefined, reference_id: "voice-1" }),
        ) as Body;
        expect(body).toEqual({ text: "Hola", reference_id: "voice-1" });
    });
});

describe("language together with references on POST /v1/tts", () => {
    const references = () => [{ audio: new File([Uint8Array.of(1, 2, 3)], "clip.wav"), text: "hi" }];
    const encodedReferences = [{ text: "hi", audio: Uint8Array.of(1, 2, 3) }];

    it.each(CASES)("plain object: %s", async (_name, fields, expected) => {
        const body = decode(await serializeTtsRequest({ text: "Hola", references: references(), ...fields })) as Body;
        expect(body.text).toBe("Hola");
        expect(body.references).toEqual(encodedReferences);
        expectLanguage(body, expected);
    });

    it("a class instance with its own language field left undefined", async () => {
        class VoiceRequest implements TTSRequest {
            text = "Hola";
            language: string | undefined = undefined;
            get references() {
                return references();
            }
        }
        const request = new VoiceRequest();
        expect(Object.keys(request)).toContain("language");

        const body = decode(await serializeTtsRequest(request)) as Body;
        expect(body).toEqual({ text: "Hola", references: encodedReferences });
    });

    it("a class instance with its own language field set", async () => {
        class VoiceRequest implements TTSRequest {
            text = "Hola";
            language: string | undefined = "es-MX";
            get references() {
                return references();
            }
        }

        const body = decode(await serializeTtsRequest(new VoiceRequest())) as Body;
        expect(body).toEqual({ text: "Hola", language: "es-MX", references: encodedReferences });
    });
});

interface TtsServer {
    url: string;
    starts: Body[];
    close(): Promise<void>;
}

/** A local /v1/tts/live that records start events and answers with `reply`. */
async function startTtsServer(reply: (send: (message: Body) => void) => void): Promise<TtsServer> {
    const http: Server = createServer();
    const wss = new WebSocketServer({ server: http, path: "/v1/tts/live" });
    const starts: Body[] = [];
    wss.on("connection", (socket) => {
        socket.on("message", (data) => {
            const message = decode(new Uint8Array(data as Buffer)) as Body;
            if (message.event === "start") {
                starts.push(message.request as Body);
                reply((out) => socket.send(encode(out)));
            }
        });
    });
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    const { port } = http.address() as AddressInfo;
    return {
        url: `http://127.0.0.1:${port}`,
        starts,
        async close() {
            for (const client of wss.clients) client.terminate();
            http.closeAllConnections();
            await new Promise<void>((resolve) => http.close(() => resolve()));
        },
    };
}

describe("language on the /v1/tts/live start event", () => {
    it.each(CASES)("convertRealtime: %s", async (_name, fields, expected) => {
        const server = await startTtsServer((send) => {
            send({ event: "audio", audio: Uint8Array.of(7) });
            send({ event: "finish", reason: "stop" });
        });
        try {
            const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
            const connection = await client.textToSpeech.convertRealtime({ text: "", ...fields }, ["Hola"]);
            await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
            connection.close();

            expect(server.starts).toHaveLength(1);
            expectLanguage(server.starts[0]!, expected);
        } finally {
            await server.close();
        }
    });

    it("reports a server error event as ERROR, then CLOSE", async () => {
        // What the API does with an invalid tag: an error event, then silence.
        const server = await startTtsServer((send) => {
            send({ event: "error", error: 'Invalid language "en us".' });
        });
        try {
            const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
            const connection = await client.textToSpeech.convertRealtime({ text: "", language: "en US" }, ["Hola"]);
            const events: string[] = [];
            connection.on(RealtimeEvents.ERROR, (error) => events.push(`error: ${(error as Error).message}`));
            await new Promise<void>((resolve) =>
                connection.on(RealtimeEvents.CLOSE, () => {
                    events.push("close");
                    resolve();
                }),
            );

            expect(events).toEqual(['error: Invalid language "en us".', "close"]);
            expect(server.starts[0]!.language).toBe("en US");
        } finally {
            await server.close();
        }
    });
});

describe("requests without language are sent as before", () => {
    // A request object whose references come from a getter, as a class
    // instance gives them. Spread copies only own enumerable properties (an
    // own getter is copied as its value), so a getter defined on the class,
    // which is on the prototype, is not copied.
    class VoiceRequest implements TTSRequest {
        text = "Hola";
        get references() {
            return [{ audio: new File([Uint8Array.of(1, 2, 3)], "clip.wav"), text: "hi" }];
        }
    }

    it("convert keeps references read from a getter", async () => {
        const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(Uint8Array.of(1)));
        vi.stubGlobal("fetch", fetchMock);
        const client = new FishAudioClient({ apiKey: "test-key" });

        await client.textToSpeech.convert(new VoiceRequest());

        const body = decode(fetchMock.mock.calls[0]?.[1]?.body as Uint8Array) as Body;
        expect(body).toEqual({ text: "Hola", references: [{ text: "hi", audio: Uint8Array.of(1, 2, 3) }] });
    });

    it("sends the request as it was when convert was called, while reference audio is read", async () => {
        const request: TTSRequest = {
            text: "first",
            reference_id: "voice-a",
            references: [{ audio: new File([Uint8Array.of(1, 2, 3)], "clip.wav"), text: "hi" }],
        };
        const pending = serializeTtsRequest(request);
        // The caller reuses the object for its next job before this one is sent.
        request.text = "second";
        request.reference_id = "voice-b";

        const body = decode(await pending) as Body;
        expect(body).toMatchObject({ text: "first", reference_id: "voice-a" });
    });

    it("StartEvent sends the caller's request object itself", () => {
        const request: TTSRequest = { text: "", reference_id: "voice-1" };
        expect(new StartEvent(request).toJSON().request).toBe(request);
    });
});

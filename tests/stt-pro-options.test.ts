/// <reference types="node" />
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { FishAudioClient, type STTRequest as FishAudioSTTRequest, type STTSpeakerTurn } from "../src/index.js";

let server: Server | undefined;

afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
    server = undefined;
});

interface Received {
    /** The multipart fields in the order sent; the file as its name. */
    fields: [string, string][];
    /** The bytes of the uploaded audio file. */
    audioBytes: Uint8Array;
}

/** Starts a fake `POST /v1/asr` that answers with `reply`, and records each request's form. */
async function fakeAsr(reply: object = { text: "hello", duration: 1, segments: [] }) {
    const received: Received[] = [];
    server = createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", async () => {
            const raw = Buffer.concat(chunks);
            const contentType = request.headers["content-type"]!;
            const form = await new Request("http://x", {
                method: "POST",
                headers: { "content-type": contentType },
                body: raw,
            }).formData();
            const file = form.get("audio") as File;
            received.push({
                fields: [...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `file:${v.name}`]),
                audioBytes: new Uint8Array(await file.arrayBuffer()),
            });
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify(reply));
        });
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { client: new FishAudioClient({ apiKey: "test-key", baseUrl: `http://127.0.0.1:${port}` }), received };
}

const audio = () => new File([Uint8Array.of(1, 2, 3)], "audio.wav");

describe("speechToText.convert Pro-model options", () => {
    it("sends every option as a form field, in the encoding the API accepts", async () => {
        const { client, received } = await fakeAsr();

        await client.speechToText.convert({
            audio: audio(),
            model: "transcribe-2-pro",
            tag_audio_events: false,
            diarize: "auto",
            min_speakers: 1,
            max_speakers: 3,
            text_format: "spoken",
            verbatim: false,
            keyterms: ["Kubernetes", "Fish Audio"],
        });

        expect(received[0]!.fields).toEqual([
            ["audio", "file:audio.wav"],
            ["ignore_timestamps", "false"],
            ["tag_audio_events", "false"],
            ["diarize", "auto"],
            ["min_speakers", "1"],
            ["max_speakers", "3"],
            ["text_format", "spoken"],
            ["verbatim", "false"],
            ["keyterms", "Kubernetes"],
            ["keyterms", "Fish Audio"],
        ]);
    });

    it("sends diarize as true or false, and num_speakers as an integer", async () => {
        const { client, received } = await fakeAsr();

        await client.speechToText.convert({ audio: audio(), diarize: false, tag_audio_events: true });
        await client.speechToText.convert({ audio: audio(), diarize: true, num_speakers: 2 });

        expect(received[0]!.fields.slice(2)).toEqual([
            ["tag_audio_events", "true"],
            ["diarize", "false"],
        ]);
        expect(received[1]!.fields.slice(2)).toEqual([
            ["diarize", "true"],
            ["num_speakers", "2"],
        ]);
    });

    it("sends one keyterms field per term, never a comma-joined list", async () => {
        const { client, received } = await fakeAsr();

        await client.speechToText.convert({ audio: audio(), keyterms: ["a", "b", "c"] });
        await client.speechToText.convert({ audio: audio(), keyterms: ["only"] });
        await client.speechToText.convert({ audio: audio(), keyterms: [] });

        expect(received[0]!.fields.slice(2)).toEqual([
            ["keyterms", "a"],
            ["keyterms", "b"],
            ["keyterms", "c"],
        ]);
        expect(received[1]!.fields.slice(2)).toEqual([["keyterms", "only"]]);
        expect(received[2]!.fields.slice(2)).toEqual([]);
    });

    it("leaves a null or undefined term out of keyterms", async () => {
        const { client, received } = await fakeAsr();

        await client.speechToText.convert({ audio: audio(), keyterms: ["a", null, undefined, "b"] as string[] });

        expect(received[0]!.fields.slice(2)).toEqual([
            ["keyterms", "a"],
            ["keyterms", "b"],
        ]);
    });

    it("asks for timestamps unless ignore_timestamps is true, and leaves out other options that are not set", async () => {
        const { client, received } = await fakeAsr();

        await client.speechToText.convert({ audio: audio() });
        await client.speechToText.convert({ audio: audio(), language: "en", ignore_timestamps: true });

        expect(received[0]!.fields).toEqual([
            ["audio", "file:audio.wav"],
            ["ignore_timestamps", "false"],
        ]);
        expect(received[1]!.fields).toEqual([
            ["audio", "file:audio.wav"],
            ["language", "en"],
            ["ignore_timestamps", "true"],
        ]);
        for (const { audioBytes } of received) {
            expect([...audioBytes]).toEqual([1, 2, 3]);
        }
    });

    it("throws a TypeError for a keyterms that is not an array, without the value, and sends nothing", async () => {
        const { client, received } = await fakeAsr();
        const untyped = { audio: audio(), keyterms: "Project Nightjar" } as unknown as FishAudioSTTRequest;

        const error = await client.speechToText.convert(untyped).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(TypeError);
        expect((error as TypeError).message).toBe('keyterms must be an array of strings, such as ["Acme"].');
        expect((error as TypeError).message).not.toContain("Nightjar");
        expect(received).toEqual([]);
    });

    it("returns speaker_turns as the API sends them", async () => {
        const turns = [
            { speaker: "speaker:0", text: "Hello.", start: 0, end: 0.9 },
            { speaker: "speaker:1", text: "[laughter] Hi.", start: 1.2, end: 2 },
        ];
        const { client } = await fakeAsr({
            text: "<|speaker:0|> Hello. <|speaker:1|> [laughter] Hi.",
            duration: 2,
            segments: [],
            speaker_turns: turns,
        });

        const result = await client.speechToText.convert({ audio: audio(), ignore_timestamps: false });

        const typed: STTSpeakerTurn[] | undefined = result.speaker_turns;
        expect(typed).toEqual(turns);
    });
});

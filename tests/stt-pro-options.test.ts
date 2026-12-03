/// <reference types="node" />
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { FishAudioClient, type STTSpeakerTurn } from "../src/index.js";

let server: Server | undefined;

afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
    server = undefined;
});

interface Received {
    /** The multipart fields in the order sent; the file as its name. */
    fields: [string, string][];
    /** The raw body with the multipart boundary replaced by `BOUNDARY`. */
    body: string;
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
            const boundary = /boundary=(.+)$/.exec(contentType)![1]!;
            received.push({
                fields: [...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `file:${v.name}`]),
                body: raw.toString("latin1").split(boundary).join("BOUNDARY"),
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

        expect(received[0]!.fields.slice(1)).toEqual([
            ["tag_audio_events", "true"],
            ["diarize", "false"],
        ]);
        expect(received[1]!.fields.slice(1)).toEqual([
            ["diarize", "true"],
            ["num_speakers", "2"],
        ]);
    });

    it("sends one keyterms field per term, never a comma-joined list", async () => {
        const { client, received } = await fakeAsr();

        await client.speechToText.convert({ audio: audio(), keyterms: ["a", "b", "c"] });
        await client.speechToText.convert({ audio: audio(), keyterms: ["only"] });
        await client.speechToText.convert({ audio: audio(), keyterms: [] });

        expect(received[0]!.fields.slice(1)).toEqual([
            ["keyterms", "a"],
            ["keyterms", "b"],
            ["keyterms", "c"],
        ]);
        expect(received[1]!.fields.slice(1)).toEqual([["keyterms", "only"]]);
        expect(received[2]!.fields).toEqual([["audio", "file:audio.wav"]]);
    });

    it("leaves out options that are not set, so the body is the same as before", async () => {
        const { client, received } = await fakeAsr();

        await client.speechToText.convert({ audio: audio() });
        await client.speechToText.convert({ audio: audio(), language: "en", ignore_timestamps: false });

        const file =
            '--BOUNDARY\r\nContent-Disposition: form-data; name="audio"; filename="audio.wav"\r\n' +
            "Content-Type: application/octet-stream\r\n\r\n\x01\x02\x03\r\n";
        const field = (name: string, value: string) =>
            `--BOUNDARY\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
        expect(received[0]!.body).toBe(file + "--BOUNDARY--\r\n");
        expect(received[1]!.body).toBe(
            file + field("language", "en") + field("ignore_timestamps", "false") + "--BOUNDARY--\r\n",
        );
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

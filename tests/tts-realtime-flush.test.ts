/// <reference types="node" />
import { encode } from "@msgpack/msgpack";
import { afterEach, describe, expect, it } from "vitest";
import { FishAudioClient, FlushEvent, RealtimeEvents } from "../src/index.js";
import { startRealtimeServer, type FakeConnection, type FakeServer } from "./realtimeServer.js";

const servers: FakeServer[] = [];

afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
});

/** The SDK waits 300 ms after the end of a sentence; a pause this long is well past that. */
const PAUSE_MS = 800;

function pause(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
}

/**
 * Runs one realtime stream against a fake server that reads every client
 * message until `stop`, then finishes the stream. Returns what the server
 * received: the event names, with each text's content.
 */
async function received(
    textStream: Iterable<string | FlushEvent> | AsyncIterable<string | FlushEvent>,
    options: { autoFlush?: boolean } = {},
): Promise<string[]> {
    let fake: FakeConnection | undefined;
    const server = await startRealtimeServer(async (connection) => {
        fake = connection;
        for (;;) {
            const message = await connection.next();
            if (!message) throw new Error('connection closed before "stop"');
            if (message.event === "stop") break;
        }
        connection.socket.send(encode({ event: "finish", reason: "stop" }));
    });
    servers.push(server);

    const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
    const connection = await client.textToSpeech.convertRealtime({ text: "" }, textStream, "s3-pro", options);
    const errors: Error[] = [];
    connection.on(RealtimeEvents.ERROR, (error) => errors.push(error));
    await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
    connection.close();

    expect(errors).toEqual([]);
    return fake!.received.map((message) => (message.event === "text" ? `text:${message.text}` : message.event));
}

describe("realtime TTS: flush", () => {
    it("sends a FlushEvent from the text stream at its place between the texts", async () => {
        expect(await received(["Hello", new FlushEvent(), " world."])).toEqual([
            "start",
            "text:Hello",
            "flush",
            "text: world.",
            "stop",
        ]);
    });

    it("flushes once when the text stream pauses after the end of a sentence", async () => {
        async function* reply() {
            yield "One moment.";
            // The model runs a tool. Whitespace after the sentence is still its end.
            yield " ";
            await pause();
            yield "Your flight is on time.";
        }

        expect(await received(reply())).toEqual([
            "start",
            "text:One moment.",
            "text: ",
            "flush",
            "text:Your flight is on time.",
            "stop",
        ]);
    });

    it("does not flush when the text stream pauses mid-sentence or after a number", async () => {
        async function* reply() {
            yield "Your flight leaves at nine";
            await pause();
            yield ". Step 3." + " ".repeat(31);
            await pause();
            yield "5 and step ٣.";
            await pause();
            yield " Fee ３．";
            await pause();
            yield "５. Ready? ";
            yield '"';
            await pause();
            yield " Board at gate 2";
        }

        expect(await received(reply())).toEqual([
            "start",
            "text:Your flight leaves at nine",
            "text:. Step 3." + " ".repeat(31),
            "text:5 and step ٣.",
            "text: Fee ３．",
            "text:５. Ready? ",
            'text:"',
            "text: Board at gate 2",
            "stop",
        ]);
    }, 15_000); // five pauses of 800 ms

    it("does not flush on its own with autoFlush: false", async () => {
        async function* reply() {
            yield "One moment.";
            await pause();
            yield "Your flight is on time.";
        }

        expect(await received(reply(), { autoFlush: false })).toEqual([
            "start",
            "text:One moment.",
            "text:Your flight is on time.",
            "stop",
        ]);
    });
});

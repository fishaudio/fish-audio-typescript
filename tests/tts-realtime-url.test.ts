/// <reference types="node" />
import { createServer, type Server } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FishAudioClient, RealtimeEvents } from "../src/index.js";
import { startRealtimeServer, type FakeServer } from "./realtimeServer.js";

const servers: FakeServer[] = [];

afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
});

/** Opens a realtime TTS connection with `baseUrl` and returns the path and query the server saw. */
async function handshakePath(baseUrl: (server: FakeServer) => string): Promise<string> {
    const server = await startRealtimeServer(() => {});
    servers.push(server);
    const fish = new FishAudioClient({ apiKey: "test-key", baseUrl: baseUrl(server) });
    const connection = await fish.textToSpeech.convertRealtime({ text: "" }, [], "s2.1-pro");
    // A refused handshake fails the test at once, with the server's answer.
    await new Promise((resolve, reject) => {
        connection.on(RealtimeEvents.OPEN, resolve);
        connection.on(RealtimeEvents.ERROR, reject);
    });
    connection.close();
    return (await server.connection()).url;
}

describe("realtime TTS URL", () => {
    it("joins a baseUrl that ends in a slash without a double slash", async () => {
        expect(await handshakePath((server) => `${server.url}/`)).toBe("/v1/tts/live");
    });

    it("keeps a path on baseUrl", async () => {
        expect(await handshakePath((server) => `${server.url}/proxy/`)).toBe("/proxy/v1/tts/live");
    });

    it("keeps a query on baseUrl after the path", async () => {
        expect(await handshakePath((server) => `${server.url}?region=eu`)).toBe("/v1/tts/live?region=eu");
    });

    it("is unchanged for a plain baseUrl", async () => {
        expect(await handshakePath((server) => server.url)).toBe("/v1/tts/live");
    });
});

describe("realtime URL scheme", () => {
    let dir: string | undefined;
    let unix: Server | undefined;

    afterEach(async () => {
        if (unix) await new Promise<void>((resolve) => unix!.close(() => resolve()));
        if (dir) await rm(dir, { recursive: true, force: true });
        unix = dir = undefined;
    });

    /** A Unix socket that counts connections, and an `http+unix:` base URL for it. */
    async function unixSocket(): Promise<{ baseUrl: string; connections: () => number }> {
        dir = await mkdtemp(join(tmpdir(), "fish-audio-unix-"));
        const path = join(dir, "s.sock");
        let connections = 0;
        unix = createServer((socket) => {
            connections++;
            socket.destroy();
        });
        await new Promise<void>((resolve) => unix!.listen(path, resolve));
        return { baseUrl: `http+unix:${path}:`, connections: () => connections };
    }

    it("refuses an http+unix: baseUrl for realtime TTS instead of connecting to the socket", async () => {
        const socket = await unixSocket();
        const fish = new FishAudioClient({ apiKey: "test-key", baseUrl: socket.baseUrl });
        await expect(fish.textToSpeech.convertRealtime({ text: "" }, [], "s2.1-pro")).rejects.toThrow(/protocol/);
        expect(socket.connections()).toBe(0);
    });

    it("refuses an http+unix: baseUrl for realtime STT instead of connecting to the socket", async () => {
        const socket = await unixSocket();
        const fish = new FishAudioClient({ apiKey: "test-key", baseUrl: socket.baseUrl });
        const run = async () => {
            for await (const _event of fish.speechToText.convertRealtime({}, [])) {
                // drain
            }
        };
        await expect(run()).rejects.toThrow(/protocol/);
        expect(socket.connections()).toBe(0);
    });
});

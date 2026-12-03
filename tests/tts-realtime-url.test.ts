/// <reference types="node" />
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
    await new Promise((resolve) => connection.on(RealtimeEvents.OPEN, resolve));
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

/// <reference types="node" />
/**
 * `apiKey` accepts a string, a promise or a function (sync or async), for
 * example one that reads the key from a secret manager. Every HTTP request
 * sends the key it resolves to as `Authorization: Bearer <key>`.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FishAudioClient } from "../src/index.js";

let server: Server;
let baseUrl: string;
const requests: IncomingMessage[] = [];

beforeAll(async () => {
    server = createServer((request, response) => {
        requests.push(request);
        request.resume();
        request.on("end", () => {
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify({ _id: "voice-1" }));
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const calls: [string, (client: FishAudioClient) => Promise<unknown>][] = [
    ["textToSpeech.convert", (c) => c.textToSpeech.convert({ text: "hi" })],
    ["speechToText.convert", (c) => c.speechToText.convert({ audio: new File([], "a.wav") })],
    ["voices.search", (c) => c.voices.search()],
    ["voices.get", (c) => c.voices.get("voice-1")],
    ["voices.update", (c) => c.voices.update("voice-1", { title: "T" })],
    ["voices.delete", (c) => c.voices.delete("voice-1")],
    ["voices.ivc.create", (c) => c.voices.ivc.create({ title: "T", voices: [new File([Uint8Array.of(1)], "a.wav")] })],
    ["user.get_api_credit", (c) => c.user.get_api_credit()],
    ["user.get_package", (c) => c.user.get_package()],
];

describe.each([
    ["a string", () => "test-key"],
    ["a promise", () => Promise.resolve("test-key")],
    ["a function", () => () => "test-key"],
    ["an async function", () => async () => "test-key"],
])("apiKey as %s", (_kind, apiKey) => {
    it.each(calls)("%s sends it as Authorization", async (_name, call) => {
        const client = new FishAudioClient({ apiKey: apiKey(), baseUrl });
        const before = requests.length;
        await call(client);
        expect(requests.length).toBe(before + 1);
        expect(requests[before]!.headers.authorization).toBe("Bearer test-key");
    });
});

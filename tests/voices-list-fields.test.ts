/// <reference types="node" />
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { FishAudioClient, type ModelCreateRequest, type UpdateModelRequest } from "../src/index.js";

let server: Server | undefined;

afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
    server = undefined;
});

/** Starts a fake voice API and records each request's multipart fields, files as `file:<name>`. */
async function fakeApi() {
    const received: { method: string; fields: [string, string][] }[] = [];
    server = createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", async () => {
            const form = await new Request("http://x", {
                method: "POST",
                headers: { "content-type": request.headers["content-type"]! },
                body: Buffer.concat(chunks),
            }).formData();
            received.push({
                method: request.method!,
                fields: [...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `file:${v.name}`]),
            });
            response.statusCode = request.method === "PATCH" ? 204 : 201;
            response.setHeader("Content-Type", "application/json");
            response.end(request.method === "PATCH" ? undefined : JSON.stringify({ _id: "voice-1" }));
        });
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { client: new FishAudioClient({ apiKey: "test-key", baseUrl: `http://127.0.0.1:${port}` }), received };
}

const sample = (name: string) => new File([Uint8Array.of(1, 2, 3)], name);
const listFields = (fields: [string, string][]) => fields.filter(([k]) => k === "tags" || k === "texts");

describe("voice list fields", () => {
    it("ivc.create sends one tags and one texts field per item, never a comma-joined value", async () => {
        const { client, received } = await fakeApi();

        await client.voices.ivc.create({
            title: "Narrator",
            voices: [sample("a.wav"), sample("b.wav")],
            texts: ["First sample, with a comma.", "Second sample."],
            tags: ["narration", "calm"],
        });

        expect(received[0]!.fields).toEqual([
            ["type", "tts"],
            ["title", "Narrator"],
            ["train_mode", "fast"],
            ["voices", "file:a.wav"],
            ["voices", "file:b.wav"],
            ["texts", "First sample, with a comma."],
            ["texts", "Second sample."],
            ["tags", "narration"],
            ["tags", "calm"],
        ]);
    });

    it("update sends one tags field per item", async () => {
        const { client, received } = await fakeApi();

        await client.voices.update("voice-1", { tags: ["narration", "calm", "en"] });

        expect(received[0]!.method).toBe("PATCH");
        expect(received[0]!.fields).toEqual([
            ["tags", "narration"],
            ["tags", "calm"],
            ["tags", "en"],
        ]);
    });

    it("sends a one-item list as one field, and an empty list as no field", async () => {
        const { client, received } = await fakeApi();

        await client.voices.update("voice-1", { tags: ["solo"] });
        await client.voices.update("voice-1", { tags: [], title: "T" });
        await client.voices.ivc.create({ title: "N", voices: [sample("a.wav")], texts: [], tags: [] });

        expect(received[0]!.fields).toEqual([["tags", "solo"]]);
        expect(listFields(received[1]!.fields)).toEqual([]);
        expect(listFields(received[2]!.fields)).toEqual([]);
    });

    it("throws a TypeError for a list field that is not an array, and sends nothing", async () => {
        const { client, received } = await fakeApi();

        const update = { tags: "narration" } as unknown as UpdateModelRequest;
        const create = { title: "N", voices: [sample("a.wav")], texts: "Hello." } as unknown as ModelCreateRequest;

        await expect(client.voices.update("voice-1", update)).rejects.toThrow(TypeError);
        await expect(client.voices.ivc.create(create)).rejects.toThrow(TypeError);
        expect(received).toEqual([]);
    });
});

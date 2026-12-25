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
/** The values sent under one field name, in the order sent. */
const valuesOf = (fields: [string, string][], name: string) => fields.filter(([k]) => k === name).map(([, v]) => v);

describe("voice list fields", () => {
    it("ivc.create sends one tags and one texts field per item, never a comma-joined value", async () => {
        const { client, received } = await fakeApi();

        await client.voices.ivc.create({
            title: "Narrator",
            voices: [sample("a.wav"), sample("b.wav")],
            texts: ["First sample, with a comma.", "Second sample."],
            tags: ["narration", "calm"],
        });

        const { fields } = received[0]!;
        expect(valuesOf(fields, "voices")).toEqual(["file:a.wav", "file:b.wav"]);
        expect(valuesOf(fields, "texts")).toEqual(["First sample, with a comma.", "Second sample."]);
        expect(valuesOf(fields, "tags")).toEqual(["narration", "calm"]);
        expect(valuesOf(fields, "title")).toEqual(["Narrator"]);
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

    it("leaves a null, undefined or missing item out of tags, and sends an empty string", async () => {
        const { client, received } = await fakeApi();

        const tags = ["a", null, undefined, , "", "b"] as string[];
        await client.voices.update("voice-1", { tags });
        await client.voices.ivc.create({ title: "N", voices: [sample("a.wav")], tags });

        expect(received[0]!.fields).toEqual([["tags", "a"], ["tags", ""], ["tags", "b"]]);
        expect(valuesOf(received[1]!.fields, "tags")).toEqual(["a", "", "b"]);
    });

    it("sends a null in texts blank, so that each text stays with its voice", async () => {
        const { client, received } = await fakeApi();

        const texts = [null, "Second sample."] as string[];
        await client.voices.ivc.create({ title: "N", voices: [sample("a.wav"), sample("b.wav")], texts });

        expect(valuesOf(received[0]!.fields, "texts")).toEqual(["", "Second sample."]);
    });

    it("sends a single string once, as before, for callers without types", async () => {
        const { client, received } = await fakeApi();

        const update = { tags: "calm" } as unknown as UpdateModelRequest;
        const create = {
            title: "N",
            voices: [sample("a.wav")],
            texts: "Hello, world.",
            tags: "calm",
        } as unknown as ModelCreateRequest;
        await client.voices.update("voice-1", update);
        await client.voices.ivc.create(create);

        expect(received[0]!.fields).toEqual([["tags", "calm"]]);
        expect(valuesOf(received[1]!.fields, "texts")).toEqual(["Hello, world."]);
        expect(valuesOf(received[1]!.fields, "tags")).toEqual(["calm"]);
    });

    it("throws a TypeError, without the value, for a list field that is neither an array nor a string", async () => {
        const { client, received } = await fakeApi();

        const update = { tags: { name: "Project Nightjar" } } as unknown as UpdateModelRequest;
        const create = { title: "N", voices: [sample("a.wav")], texts: 42 } as unknown as ModelCreateRequest;
        const errors = [
            await client.voices.update("voice-1", update).catch((e: unknown) => e),
            await client.voices.ivc.create(create).catch((e: unknown) => e),
        ];

        expect(errors[0]).toBeInstanceOf(TypeError);
        expect((errors[0] as TypeError).message).toBe('tags must be an array of strings, such as ["a", "b"].');
        expect(errors[1]).toBeInstanceOf(TypeError);
        expect((errors[1] as TypeError).message).toBe('texts must be an array of strings, such as ["a", "b"].');
        expect(received).toEqual([]);
    });
});

/// <reference types="node" />
/**
 * The voice types against what the API returns. The fixtures are shaped like
 * live responses (2026-12-02): `samples` is an array, and update and delete
 * answer 204 with no body. The type checks fail `tsc` over the tests, not
 * the test run, when a type is wrong.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";
import { FishAudioClient, type ModelEntity, type ModelSample } from "../src/index.js";

const VOICE = {
    _id: "0123456789abcdef0123456789abcdef",
    type: "tts",
    title: "Narrator",
    description: "",
    cover_image: "coverimage/0123456789abcdef0123456789abcdef",
    train_mode: "fast",
    state: "trained",
    tags: ["calm"],
    samples: [
        { title: "Default Sample", text: "Hello there.", task_id: "task-1", audio: "https://example.com/sample.mp3" },
    ],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    languages: ["en"],
    visibility: "public",
    lock_visibility: false,
    like_count: 1,
    mark_count: 0,
    shared_count: 0,
    task_count: 10,
    unliked: false,
    liked: false,
    marked: false,
    author: { _id: "author", nickname: "Someone", avatar: "avatars/author.jpg" },
} satisfies ModelEntity;

const servers: Server[] = [];

afterEach(async () => {
    for (const server of servers.splice(0)) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
});

async function serve(): Promise<FishAudioClient> {
    const server = createServer((request, response) => {
        request.resume();
        request.on("end", () => {
            if (request.method === "GET") {
                response.writeHead(200, { "Content-Type": "application/json" });
                response.end(JSON.stringify(VOICE));
            } else {
                // PATCH and DELETE, as the API answers them.
                response.writeHead(204, { "Content-Type": "text/html" });
                response.end();
            }
        });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return new FishAudioClient({ apiKey: "key", baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
}

describe("voice types", () => {
    it("types samples as an array", async () => {
        const voice = await (await serve()).voices.get(VOICE._id);

        expectTypeOf(voice.samples).toEqualTypeOf<ModelSample[] | undefined>();
        expect(voice.samples?.[0]?.audio).toBe("https://example.com/sample.mp3");
        expect(voice.samples).toHaveLength(1);
    });

    it("resolves delete and update to nothing, as the API sends no body", async () => {
        const fish = await serve();

        const deleted = await fish.voices.delete(VOICE._id);
        const updated = await fish.voices.update(VOICE._id, { title: "New" });

        expectTypeOf(deleted).toEqualTypeOf<void>();
        expectTypeOf(updated).toEqualTypeOf<void>();
        expect(deleted).toBeUndefined();
        expect(updated).toBeUndefined();
        // @ts-expect-error There is no `status`: reading it was a TypeError at run time.
        expect(() => deleted.status).toThrow(TypeError);
    });
});

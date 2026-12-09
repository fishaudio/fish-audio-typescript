/// <reference types="node" />
/**
 * `timeoutInSeconds` once the response headers have arrived: a body that is
 * read whole is read within the same timeout, and a streamed body may take
 * longer in total as long as no single wait for data exceeds the timeout.
 */
import { createServer, type Server, type ServerResponse } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FishAudioClient, FishAudioTimeoutError } from "../src/index.js";

const open = new Set<ServerResponse>();
let server: Server;
let base: string;

beforeAll(async () => {
    server = createServer((request, response) => {
        request.resume();
        open.add(response);
        const path = request.url ?? "";
        if (path.startsWith("/stall/")) {
            // Headers and half the declared body, then nothing.
            response.writeHead(200, { "Content-Type": "application/json", "Content-Length": "100" });
            response.write('{"items":');
        } else if (path.startsWith("/audio/")) {
            const gap = Number(new URL(path, "http://x").searchParams.get("gap"));
            response.writeHead(200, { "Content-Type": "audio/mpeg" });
            response.flushHeaders();
            let sent = 0;
            const timer = setInterval(() => {
                response.write(Buffer.alloc(10));
                if (++sent === 6) {
                    clearInterval(timer);
                    response.end();
                }
            }, gap);
            response.on("close", () => clearInterval(timer));
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterAll(async () => {
    for (const response of open) {
        response.destroy();
    }
    await new Promise((resolve) => server.close(resolve));
});

async function readAll(stream: ReadableStream<Uint8Array>): Promise<number> {
    let bytes = 0;
    for await (const chunk of stream) {
        bytes += chunk.length;
    }
    return bytes;
}

describe("timeoutInSeconds after the response headers", () => {
    it("covers a JSON body that stops arriving", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl: `${base}/stall` });
        await expect(client.voices.search({}, { timeoutInSeconds: 0.5, maxRetries: 0 })).rejects.toBeInstanceOf(
            FishAudioTimeoutError,
        );
    });

    it("lets audio stream for longer than the timeout while data keeps arriving", async () => {
        // About 1.2 s in all, one chunk every 0.2 s, with a 0.8 s timeout.
        const client = new FishAudioClient({ apiKey: "key", baseUrl: `${base}/audio/?gap=200` });
        const audio = await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { timeoutInSeconds: 0.8 });
        expect(await readAll(audio)).toBe(60);
    });

    it("fails an audio stream when no data arrives within the timeout", async () => {
        const client = new FishAudioClient({ apiKey: "key", baseUrl: `${base}/audio/?gap=1500` });
        const audio = await client.textToSpeech.convert({ text: "hi" }, "s3-pro", { timeoutInSeconds: 0.5 });
        await expect(readAll(audio)).rejects.toBeInstanceOf(FishAudioTimeoutError);
    });
});

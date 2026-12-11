import { afterEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient } from "../src/index.js";

// The fetch of Node.js 22.3.0 gives from `response.arrayBuffer()` 8192 bytes of
// other memory for some responses (the 201 of POST /model), while the body
// stream holds the right bytes. The SDK reads the stream, so this fetch,
// whose arrayBuffer() returns such memory, still gives the right result.
function fetchWithBrokenArrayBuffer(body: Uint8Array | string, status = 201, type = "application/json") {
    return vi.fn(async () => {
        const response = new Response(body, { status, headers: { "Content-Type": type } });
        Object.defineProperty(response, "arrayBuffer", {
            value: async () => new TextEncoder().encode("/\u0000\u0000\r\nHTTP/1.1 400 Bad Request" + "\u0000".repeat(8150)).buffer,
        });
        return response;
    });
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("a response body is read from its stream, not with response.arrayBuffer()", () => {
    const client = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.example" });

    it("voices.ivc.create returns the voice", async () => {
        vi.stubGlobal("fetch", fetchWithBrokenArrayBuffer(JSON.stringify({ _id: "voice-1", title: "Mine" })));
        const voice = await client.voices.ivc.create({ title: "Mine", voices: [new Blob([new Uint8Array(4)])] }, { maxRetries: 0 });
        expect(voice._id).toBe("voice-1");
    });

    it("a read and an error body are read the same way", async () => {
        vi.stubGlobal("fetch", fetchWithBrokenArrayBuffer(JSON.stringify({ items: [], total: 0 }), 200));
        expect((await client.voices.search({}, { maxRetries: 0 })).total).toBe(0);
        vi.stubGlobal("fetch", fetchWithBrokenArrayBuffer(JSON.stringify({ status: 404, message: "Model not found" }), 404));
        await expect(client.voices.get("x", { maxRetries: 0 })).rejects.toThrow("HTTP 404: Model not found");
    });

    it("client.request() gives other bodies byte for byte", async () => {
        const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) % 256);
        vi.stubGlobal("fetch", fetchWithBrokenArrayBuffer(bytes, 200, "audio/mpeg"));
        const { body } = await client.request("GET", "/v1/audio").withRawResponse();
        expect(new Uint8Array(body)).toEqual(bytes);
    });

    it("reads a fetch without body streams (React Native, whatwg-fetch) with arrayBuffer()", async () => {
        const json = JSON.stringify({ items: [], total: 3 });
        const streamless = (status: number, text: string | null) =>
            vi.fn(async () => {
                const real = new Response(text, { status, headers: { "Content-Type": "application/json" } });
                // Such a Response has no `body`, only the reading methods.
                return {
                    ok: real.ok,
                    status: real.status,
                    statusText: real.statusText,
                    headers: real.headers,
                    redirected: false,
                    type: "basic",
                    url: "https://api.example/model",
                    body: undefined,
                    arrayBuffer: () => real.arrayBuffer(),
                    text: () => real.text(),
                } as unknown as Response;
            });
        vi.stubGlobal("fetch", streamless(200, json));
        expect((await client.voices.search({}, { maxRetries: 0 })).total).toBe(3);
        vi.stubGlobal("fetch", streamless(204, null));
        await expect(client.voices.delete("v", { maxRetries: 0 })).resolves.toBeUndefined();
        const { body } = await client.request("DELETE", "/model/v").withRawResponse();
        expect(body.byteLength).toBe(0);
    });

    it("frees the body stream when reading it fails", async () => {
        let response: Response | undefined;
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => {
                const stream = new ReadableStream<Uint8Array>({
                    start(controller) {
                        controller.enqueue(new TextEncoder().encode('{"items":'));
                        setTimeout(() => controller.error(new TypeError("terminated")), 10);
                    },
                });
                response = new Response(stream, { status: 200, headers: { "Content-Type": "application/json" } });
                return response;
            }),
        );
        await expect(client.voices.search({}, { maxRetries: 0 })).rejects.toThrow("terminated");
        expect(response?.body?.locked).toBe(false);
    });

    it("leaves a Node.js stream body (node-fetch) to the response: its size limit, strings and errors", async () => {
        const { Response: NodeFetchResponse } = await import("node-fetch");
        const { Readable } = await import("node:stream");
        const json = { "Content-Type": "application/json" };
        vi.stubGlobal("fetch", vi.fn(async () => new NodeFetchResponse(Readable.from(['{"items":[],"total":', "1}"]), { status: 200, headers: json })));
        expect((await client.voices.search({}, { maxRetries: 0 })).total).toBe(1);
        vi.stubGlobal("fetch", vi.fn(async () => new NodeFetchResponse(Readable.from(["hé"]), { status: 200 })));
        const { body } = await client.request("GET", "/v1/text").withRawResponse();
        expect([...new Uint8Array(body)]).toEqual([0x68, 0xc3, 0xa9]);
        vi.stubGlobal("fetch", vi.fn(async () => new NodeFetchResponse(Readable.from([Buffer.from("abc")]), { status: 200, size: 2 } as never)));
        await expect(client.request("GET", "/v1/big").withRawResponse()).rejects.toThrow(/over limit|max-size|maximum/i);
    });

    it("does not read a body that something else began to read", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => {
                const response = new Response(new Blob([new Uint8Array(70_000)]).stream(), { status: 200 });
                const reader = response.body!.getReader();
                await reader.read();
                reader.releaseLock();
                return response;
            }),
        );
        await expect(client.request("GET", "/v1/audio").withRawResponse()).rejects.toThrow();
    });
});


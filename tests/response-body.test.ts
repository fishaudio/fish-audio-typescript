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
});

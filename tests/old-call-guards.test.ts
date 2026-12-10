// The older calls (voices, user, speechToText) keep to the rules of the new core
// (src/http/HttpClient.ts): an id never changes the path, the API key never
// appears in an error, and a success body that is not what the call returns is
// an error, not data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, FishAudioError } from "../src/index.js";

const fetchMock = vi.fn<typeof fetch>();
const client = (apiKey = "key") => new FishAudioClient({ apiKey, baseUrl: "https://api.test" });

beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

describe("an id in the path", () => {
    const calls: [string, (c: FishAudioClient, id: string) => Promise<unknown>][] = [
        ["voices.get", (c, id) => c.voices.get(id)],
        ["voices.delete", (c, id) => c.voices.delete(id)],
        ["voices.update", (c, id) => c.voices.update(id, { title: "T" })],
    ];

    it.each(calls)("%s refuses an empty id, '.' and '..', before any request", async (_, call) => {
        for (const id of ["", ".", "..", " .. "]) {
            const error = await call(client(), id).catch((e: unknown) => e);
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as Error).message).toBe(`voice_id is ${JSON.stringify(id)}, which is not an id (/model/{voice_id}).`);
        }
        expect(fetchMock).not.toHaveBeenCalled();

        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
        await call(client(), "a/b?c").catch(() => {});
        expect(String(fetchMock.mock.calls[0]![0])).toBe("https://api.test/model/a%2Fb%3Fc");
    });
});

it.each([
    ["a line break", "sk-FAKE-SECRET-123\nx"],
    ["a character outside Latin-1", "sk-FAKE-SECRET-123密"],
])("an API key with %s is not quoted in the error", async (_, apiKey) => {
    // As fetch does: building the request checks the headers.
    fetchMock.mockImplementation(async (url, init) => {
        new Request(url, init);
        return new Response("{}", { status: 200 });
    });
    const error = await client(apiKey).voices.get("v1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FishAudioError);
    expect((error as Error).message).toBe("The Authorization header has a name or value that HTTP does not allow.");
    expect(JSON.stringify(error) + String(error) + (error as Error).stack).not.toContain("FAKE-SECRET");
});

describe("a success body that is not a JSON object", () => {
    const calls: [string, string, (c: FishAudioClient) => Promise<unknown>][] = [
        ["voices.get", "GET /model/{voice_id}", (c) => c.voices.get("v1")],
        ["voices.search", "GET /model", (c) => c.voices.search()],
        ["voices.ivc.create", "POST /model", (c) => c.voices.ivc.create({ title: "T", voices: [new File([Uint8Array.of(1)], "a.wav")] })],
        ["user.get_api_credit", "GET /wallet/self/api-credit", (c) => c.user.get_api_credit()],
        ["user.get_package", "GET /wallet/self/package", (c) => c.user.get_package()],
        ["speechToText.convert", "POST /v1/asr", (c) => c.speechToText.convert({ audio: new File([], "a.wav") })],
    ];

    it.each(calls)("%s throws on HTML, an empty body or a list", async (_, endpoint, call) => {
        for (const body of ["<html>maintenance</html>", "", "[]"]) {
            fetchMock.mockResolvedValueOnce(new Response(body, { status: 200, headers: { "content-type": "text/html" } }));
            const error = await call(client()).catch((e: unknown) => e);
            expect(error).toBeInstanceOf(FishAudioError);
            expect((error as Error).message).toBe(`${endpoint} answered 200 with a body that is not a JSON object.`);
            expect((error as FishAudioError).statusCode).toBe(200);
        }
    });

    it.each([
        ["voices.delete", "DELETE", (c: FishAudioClient) => c.voices.delete("v1")],
        ["voices.update", "PATCH", (c: FishAudioClient) => c.voices.update("v1", { title: "T" })],
    ])("%s accepts an empty or a JSON body, and throws on HTML", async (_, method, call) => {
        for (const body of ["", '{"status":"ok"}']) {
            fetchMock.mockResolvedValueOnce(new Response(body, { status: 200 }));
            await call(client());
        }
        fetchMock.mockResolvedValueOnce(new Response("<html>maintenance</html>", { status: 200 }));
        await expect(call(client())).rejects.toThrow(`${method} /model/{voice_id} answered 200 with a body that is not a JSON object.`);
    });
});

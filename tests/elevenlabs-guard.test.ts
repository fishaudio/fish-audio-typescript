// What a user who moves from @elevenlabs/elevenlabs-js relies on in this SDK: the
// client options, the shared verbs and what they return, headers and model names
// passed through, and the retries the shared HTTP core gives the older calls.
// These pin today's behaviour. Changing an assertion here is a deliberate change to
// what migrating users rely on: say so in the pull request and the changelog.
//
// Also guarded elsewhere, so not repeated here:
// - FISH_API_KEY, per-call apiKey, client apiKey on voices/user calls: api-key-supplier.test.ts ›
//   "FISH_API_KEY is used when there is no apiKey", "apiKey as %s wins over FISH_API_KEY",
//   "which Authorization is sent" › "under a per-call apiKey"
// - The default TTS model: tts-models.test.ts › "convert defaults to s3-pro"
// - 503 on a GET (voices.get) sent 3 times: http-errors.test.ts › "still retries 429 and 5xx twice by default"
// - speechToText.convert withRawResponse(): stt-model.test.ts › "returns the request ID, and the response headers through withRawResponse()"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, FishAudioError, ServerError, TooManyRequestsError } from "../src/index.js";
import { HttpResponsePromise } from "../src/core/fetcher/HttpResponsePromise.js";

const BASE = "https://api.test";
const fetchMock = vi.fn<typeof fetch>();

const audio = () => new Response(Uint8Array.of(1, 2, 3), { status: 200, headers: { "content-type": "audio/mpeg", "x-test": "yes" } });
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** Answers every request with a fresh response from `reply`. */
function always(reply: () => Response): void {
    fetchMock.mockImplementation(async () => reply());
}

const sent = (call = 0) => {
    const [url, init] = fetchMock.mock.calls[call]!;
    return { url: String(url), method: init?.method, headers: new Headers(init?.headers), body: init?.body };
};

/** Runs the timers (retry waits) until the call has settled. */
async function settle<T>(promise: Promise<T>): Promise<T> {
    promise.catch(() => {});
    await vi.runAllTimersAsync();
    return promise;
}

const client = (options: Partial<FishAudioClient.Options> = {}) => new FishAudioClient({ apiKey: "key", baseUrl: BASE, ...options });

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fetchMock.mockReset();
});

describe("client options", () => {
    it.each([
        ["apiKey", { apiKey: "key" }, undefined, "Bearer key"],
        ["FISH_API_KEY when there is no apiKey", { apiKey: undefined }, undefined, "Bearer env-key"],
        ["a per-call apiKey over the client's", { apiKey: "key" }, { apiKey: "call-key" }, "Bearer call-key"],
    ])("textToSpeech.convert sends to baseUrl + /v1/tts with Authorization from %s", async (_case, options, call, expected) => {
        vi.stubEnv("FISH_API_KEY", "env-key");
        always(audio);
        await new FishAudioClient({ baseUrl: BASE, ...options }).textToSpeech.convert({ text: "hi" }, "s3-pro", call);
        expect(sent().url).toBe(`${BASE}/v1/tts`);
        expect(sent().method).toBe("POST");
        expect(sent().headers.get("authorization")).toBe(expected);
    });

    it("passes a caller's header through unchanged, client-level and per call; Authorization stays the Bearer key", async () => {
        always(audio);
        const fish = client({ headers: { "xi-api-key": "k" } });
        await fish.textToSpeech.convert({ text: "hi" });
        await fish.textToSpeech.convert({ text: "hi" }, "s3-pro", { headers: { "xi-api-key": "per-call" } });
        expect([sent(0).headers.get("xi-api-key"), sent(0).headers.get("authorization")]).toEqual(["k", "Bearer key"]);
        expect([sent(1).headers.get("xi-api-key"), sent(1).headers.get("authorization")]).toEqual(["per-call", "Bearer key"]);
    });

    it("sends any model string unchanged in the model header", async () => {
        always(audio);
        await client().textToSpeech.convert({ text: "hi" }, "eleven_multilingual_v2");
        expect(sent().headers.get("model")).toBe("eleven_multilingual_v2");
    });

    it('client.request("POST", path, { body }) sends the JSON keys unchanged to baseUrl + path', async () => {
        always(() => json(200, { ok: true }));
        await client().request("POST", "/compat/elevenlabs/v1/text-to-speech/default", {
            body: { text: "hi", model_id: "eleven_multilingual_v2" },
        });
        expect(sent().url).toBe(`${BASE}/compat/elevenlabs/v1/text-to-speech/default`);
        expect(sent().method).toBe("POST");
        expect(sent().headers.get("authorization")).toBe("Bearer key");
        expect(sent().headers.get("content-type")).toContain("application/json");
        // An independent literal: the SDK could change the object it was given.
        expect(JSON.parse(String(sent().body))).toEqual({ text: "hi", model_id: "eleven_multilingual_v2" });
    });
});

describe("the shared verbs", () => {
    it("textToSpeech.convert returns an HttpResponsePromise of a ReadableStream; withRawResponse() gives { data, rawResponse }", async () => {
        always(audio);
        const pending = client().textToSpeech.convert({ text: "hi" });
        expect(pending).toBeInstanceOf(HttpResponsePromise);
        const stream = await pending;
        const { data, rawResponse } = await pending.withRawResponse();
        expect(stream).toBeInstanceOf(ReadableStream);
        expect(data).toBe(stream);
        expect(new Uint8Array(await new Response(stream).arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3));
        expect(rawResponse.status).toBe(200);
        expect(rawResponse.headers.get("x-test")).toBe("yes");
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["voices.search", "GET", "/model", (c: FishAudioClient) => c.voices.search()],
        ["voices.get", "GET", "/model/abc", (c: FishAudioClient) => c.voices.get("abc")],
        ["voices.update", "PATCH", "/model/abc", (c: FishAudioClient) => c.voices.update("abc", { title: "t" })],
        ["voices.delete", "DELETE", "/model/abc", (c: FishAudioClient) => c.voices.delete("abc")],
        [
            "voices.ivc.create",
            "POST",
            "/model",
            (c: FishAudioClient) => c.voices.ivc.create({ title: "t", voices: [new File([Uint8Array.of(1)], "a.wav")] }),
        ],
        ["speechToText.convert", "POST", "/v1/asr", (c: FishAudioClient) => c.speechToText.convert({ audio: new File([Uint8Array.of(1)], "a.wav") })],
    ])("%s sends %s %s and returns an HttpResponsePromise", async (_name, method, path, call) => {
        always(() => json(200, {}));
        const pending = call(client());
        expect(pending).toBeInstanceOf(HttpResponsePromise);
        await pending;
        expect([sent().method, new URL(sent().url).pathname]).toEqual([method, path]);
    });
});

describe("retries the older calls inherit (408, 429, 5xx; Retry-After honoured)", () => {
    const tts = (fish: FishAudioClient, options?: { maxRetries?: number }) => fish.textToSpeech.convert({ text: "hi" }, "s3-pro", options);

    it.each([
        [503, "by default", undefined, 3],
        [500, "by default", undefined, 3],
        [408, "by default", undefined, 3],
        [503, "with maxRetries: 0", { maxRetries: 0 }, 1],
    ])("textToSpeech.convert (a POST) on %i is sent again %s", async (status, _case, options, attempts) => {
        always(() => json(status, { message: "busy" }));
        await expect(settle(tts(client(), options))).rejects.toBeInstanceOf(FishAudioError);
        expect(fetchMock).toHaveBeenCalledTimes(attempts);
    });

    it("textToSpeech.convert on 429 waits the Retry-After seconds, then sends again", async () => {
        fetchMock.mockResolvedValueOnce(json(429, { message: "slow down" }, { "retry-after": "3" })).mockResolvedValueOnce(audio());
        const pending = tts(client());
        await vi.advanceTimersByTimeAsync(2999);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(await pending).toBeInstanceOf(ReadableStream);
    });

    // Changed in block E stage 5 (textToSpeech.convert on the shared core), as for the voice writes in
    // stage 4: "Retry-After: 0" sends again at once (elevenlabs-js falls back to its 1 s, 2 s backoff),
    // and the backoff without a Retry-After is about 0.5 s, then 1 s.
    it("Retry-After: 0 sends again at once", async () => {
        always(() => json(429, { message: "slow down" }, { "retry-after": "0" }));
        const started = Date.now();
        await expect(settle(tts(client()))).rejects.toBeInstanceOf(TooManyRequestsError);
        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(Date.now() - started).toBe(0);
    });

    it("without a Retry-After it waits 0.5 s, then 1 s", async () => {
        // Math.random() = 0 is the top of the jitter (it only shortens the wait), so the waits are exactly 0.5 s and 1 s.
        vi.spyOn(Math, "random").mockReturnValue(0);
        always(() => json(429, { message: "slow down" }));
        const pending = tts(client());
        pending.catch(() => {});
        const after = async (ms: number) => (await vi.advanceTimersByTimeAsync(ms), fetchMock.mock.calls.length);
        expect(await after(499)).toBe(1);
        expect(await after(1)).toBe(2);
        expect(await after(999)).toBe(2);
        expect(await after(1)).toBe(3);
        await expect(pending).rejects.toBeInstanceOf(TooManyRequestsError);
    });

    it.each([
        ["POST", 1],
        ["GET", 3],
    ])("client.request(%s) on 503 is sent %i time(s)", async (method, attempts) => {
        always(() => json(503, { message: "busy" }));
        await expect(settle(client().request(method, "/v1/anything"))).rejects.toBeInstanceOf(ServerError);
        expect(fetchMock).toHaveBeenCalledTimes(attempts);
    });

    it("client-level maxRetries: 0 reaches textToSpeech.convert: a 503 is sent once", async () => {
        // Changed in block E stage 5 (decision D2), as in elevenlabs-js: before, the client's maxRetries
        // did not reach textToSpeech.convert, and a 503 was still sent 3 times.
        always(() => json(503, { message: "busy" }));
        await expect(settle(tts(client({ maxRetries: 0 })))).rejects.toBeInstanceOf(ServerError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

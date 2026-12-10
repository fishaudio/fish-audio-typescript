import { inspect } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import { FishAudioClient } from "../src/index.js";

const URL_1 = "https://r2.test/a.ogg?X-Amz-Signature=secret1";
const URL_2 = "https://r2.test/b.ogg?X-Amz-Signature=secret2";

function answer(body: unknown): FishAudioClient {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    return new FishAudioClient({ apiKey: "key", baseUrl: "https://api.test" });
}

afterEach(() => {
    vi.unstubAllGlobals();
});

it("hides a signed URL when the response is printed, and keeps it for the caller", async () => {
    const body = { url: URL_1, expires_at: "2026-01-01T00:10:00Z" };
    const preview = await answer(body).agents.backgroundSounds.getPreview("c");

    expect(inspect(preview)).not.toContain("secret1");
    expect(inspect(preview)).toContain("**********");
    expect(inspect(preview)).toContain("2026-01-01T00:10:00Z");
    expect(preview.url).toBe(URL_1);
    expect(JSON.parse(JSON.stringify(preview))).toEqual(body);
    expect({ ...preview }).toEqual(body);
    expect(structuredClone(preview)).toEqual(body);
    expect(preview).toEqual(body);
    expect(Object.keys(preview)).toEqual(["url", "expires_at"]);
    expect(inspect(new Proxy(preview, {}))).not.toContain("secret1");
});

it("hides credentials deep in a response, in every item", async () => {
    const track = (url: string | null) => ({ role: "agent", status: "complete", url });
    const body = {
        session_id: "s",
        status: "complete",
        tracks: [track(URL_1), track(null)],
        transfers: [{ transfer_id: "t", status: "complete", tracks: [track(URL_2)] }],
    };
    const recording = await answer(body).agents.sessions.getRecording("s");
    const printed = inspect(recording, { depth: null });

    expect(printed).not.toMatch(/secret[12]/);
    expect(printed.match(/\*{10}/g)).toHaveLength(2);
    expect(printed).toContain("url: null");
    expect(recording.transfers?.[0]?.tracks[0]?.url).toBe(URL_2);
    expect(recording).toEqual(body);
});

it("hides a session token", async () => {
    const body = { session_id: "s", expires_at: "x", max_duration_seconds: 60, transport: "livekit", livekit_url: "wss://lk.test", token: "eyJ.secret3" };
    const session = await answer(body).agents.sessions.create({ agent_id: "a" });

    expect(inspect(session)).not.toContain("secret3");
    expect(inspect(session)).toContain("wss://lk.test");
    expect(session.token).toBe("eyJ.secret3");
});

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

it("hides each header value and keeps the names, deep in a response", async () => {
    const body = {
        llm: {
            model: "custom",
            custom: { base_url: "https://llm.test/v1", model: "m", api_key: null, headers: { "x-vercel-protection-bypass": "bypass-secret5" } },
        },
        conversation: { transfer_destinations: [{ type: "sip", sip_uri: "sip:a@b", headers: { "X-Token": "sip-secret6" } }] },
    };
    const config = await answer(body).agents.config.get("a");

    const printed = inspect(config, { depth: 10 });
    expect(printed).not.toContain("secret5");
    expect(printed).not.toContain("secret6");
    expect(printed).toContain("'x-vercel-protection-bypass': '**********'");
    expect(printed).toContain("'X-Token': '**********'");
    expect(config.llm?.custom?.headers).toEqual({ "x-vercel-protection-bypass": "bypass-secret5" });
    expect(JSON.parse(JSON.stringify(config))).toEqual(body);
});

it("hides the readable value of a webhook tool header and a tool test's response headers", async () => {
    const tool = await answer({
        tool_id: "t",
        headers: [
            { name: "x-tenant", kind: "custom", value: "tenant-secret7" },
            { name: "Authorization", kind: "authorization_bearer", value: null, has_secret: true },
        ],
    }).agents.tools.get("t");
    const result = await answer({ status_code: 200, latency_ms: 5, response_headers: { "set-cookie": "sid=secret8" } }).agents.tools.test("t", {});

    expect(inspect(tool, { depth: 10 })).not.toContain("secret7");
    expect(inspect(tool, { depth: 10 })).toContain("name: 'x-tenant'");
    expect(inspect(tool, { depth: 10 })).toContain("value: null");
    expect(inspect(result)).toContain("'set-cookie': '**********'");
    expect(inspect(result)).not.toContain("secret8");
    expect(tool.headers?.[0]?.value).toBe("tenant-secret7");
    expect(result.response_headers).toEqual({ "set-cookie": "sid=secret8" });
});

it("hides a token that comes as an object whole, and adds no field that is absent", async () => {
    const odd = await answer({ session_id: "s", token: { "secret9": 1 } }).agents.sessions.listen("s");
    const empty = await answer({ tool_id: "t" }).agents.tools.get("t");

    expect(inspect(odd)).not.toContain("secret9");
    expect(inspect(odd)).toContain("token: '**********'");
    expect(inspect(empty)).not.toContain("headers");
});

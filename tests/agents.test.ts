import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    ConflictError,
    FishAudioClient,
    FishAudioError,
    NotFoundError,
    PaymentRequiredError,
    ServerError,
    UnprocessableEntityError,
} from "../src/index.js";
import type { agents } from "../src/index.js";

type Answer = Response | Error | (() => Promise<Response>);

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** Answers each request with the next one; a request too many fails the test. */
function answer(...answers: Answer[]): void {
    fetchMock.mockImplementation(async () => {
        const next = answers.shift();
        if (next === undefined) {
            throw new Error("unexpected request");
        }
        if (next instanceof Error) {
            throw next;
        }
        return typeof next === "function" ? next() : next;
    });
}

const sent = (call: number) => {
    const [url, init] = fetchMock.mock.calls[call]!;
    return { url: new URL(String(url)), headers: new Headers(init?.headers), body: init?.body };
};

/** Runs the timers until the call has settled. */
async function settle<T>(promise: Promise<T>): Promise<T> {
    promise.catch(() => {});
    await vi.runAllTimersAsync();
    return promise;
}

const client = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.test" });
/** Asks for retries on every call, for a write whose options cannot. */
const retrying = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.test", maxRetries: 5 });
const DIAL = { agent_id: "a", phone_number_id: "p", to_number: "+14155550123" };

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

describe("client.agents: what is sent again", () => {
    it.each([
        ["503", json(503, { message: "busy" }, { "retry-after": "1" })],
        ["a lost connection", new TypeError("fetch failed")],
    ])("sends a write once on %s, also when the caller's options ask for retries", async (_, failure) => {
        answer(failure);
        const options = { maxRetries: 5 };
        await expect(settle(client.agents.sessions.create({ agent_id: "a" }, options))).rejects.toThrow(FishAudioError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("sends a read again after the wait the server asks for", async () => {
        answer(json(429, { message: "slow down" }, { "retry-after": "7" }), json(200, { session_id: "s" }));
        const call = client.agents.sessions.get("s");
        await vi.advanceTimersByTimeAsync(6_999);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect((await call).session_id).toBe("s");
    });

    it("stops a read after two more attempts, and at once when the wait is over a minute", async () => {
        answer(json(500, {}), new TypeError("fetch failed"), json(502, {}));
        await expect(settle(client.agents.sessions.get("s"))).rejects.toMatchObject({ statusCode: 502 });
        expect(fetchMock).toHaveBeenCalledTimes(3);

        fetchMock.mockClear();
        answer(json(503, {}, { "retry-after": "3600" }));
        await expect(client.agents.sessions.get("s")).rejects.toMatchObject({ retryAfter: 3600 });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("reads a Retry-After date without a zone (asctime) as GMT, in any local time zone", async () => {
        const zone = process.env.TZ;
        process.env.TZ = "America/Los_Angeles";
        try {
            vi.setSystemTime(new Date("2026-12-09T07:31:43Z"));
            answer(json(503, {}, { "retry-after": "Wed Dec  9 07:31:53 2026" }));
            await expect(client.agents.sessions.get("s", {}, { maxRetries: 0 })).rejects.toMatchObject({ retryAfter: 10 });
        } finally {
            if (zone === undefined) {
                delete process.env.TZ;
            } else {
                process.env.TZ = zone;
            }
        }
    });

    it("dials with one idempotency key on every attempt, also while the first is in flight", async () => {
        answer(
            new TypeError("fetch failed"),
            json(409, { status: 409, reason: "idempotency_key_conflict", message: "in flight" }),
            json(201, { session_id: "s", status: "queued" }),
        );
        await settle(client.agents.calls.create(DIAL));
        const keys = [0, 1, 2].map((call) => sent(call).headers.get("idempotency-key"));
        expect(keys[0]).toBeTruthy();
        expect(new Set(keys).size).toBe(1);

        answer(json(201, { session_id: "s" }));
        await settle(client.agents.calls.create(DIAL));
        expect(sent(3).headers.get("idempotency-key")).not.toBe(keys[0]);
    });

    it("creates a campaign again after a lost connection, with the same key and body", async () => {
        answer(
            new TypeError("fetch failed"),
            json(409, { status: 409, reason: "idempotency_key_conflict", message: "in flight" }),
            json(201, { id: "c" }),
        );
        const draft = { name: "Renewals", agent_id: "a", phone_number_ids: ["p"], calling_hours: { timezone: "UTC" } };
        await settle(client.agents.campaigns.create(draft));
        expect(fetchMock).toHaveBeenCalledTimes(3);
        const keys = [0, 1, 2].map((call) => sent(call).headers.get("idempotency-key"));
        expect(keys[0]).toBeTruthy();
        expect(new Set(keys).size).toBe(1);
        expect(new Set([0, 1, 2].map((call) => sent(call).body)).size).toBe(1);
        expect(JSON.parse(String(sent(0).body))).toMatchObject({ name: "Renewals" });
    });

    it.each([
        ["doNotCall.add", () => client.agents.doNotCall.add({ phone_numbers: ["+15555550123"] })],
        ["doNotCall.remove", () => client.agents.doNotCall.remove({ phone_numbers: ["+15555550123"] })],
        ["campaigns.contacts.delete", () => client.agents.campaigns.contacts.delete("c", "p")],
        ["campaigns.rejudgeOutcomes", () => client.agents.campaigns.rejudgeOutcomes("c")],
    ])("sends %s once after a lost connection", async (_, write) => {
        answer(new TypeError("fetch failed"));
        await expect(settle(write())).rejects.toThrow(FishAudioError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("keeps a caller's key, from the option or a header function, and refuses an empty one", async () => {
        answer(json(500, {}), json(201, {}), json(500, {}), json(201, {}));
        let calls = 0;
        await settle(client.agents.calls.create(DIAL, { idempotencyKey: "order-1" }));
        await settle(client.agents.calls.create(DIAL, { headers: { "Idempotency-Key": () => `order-${++calls}` } }));
        expect([0, 1, 2, 3].map((call) => sent(call).headers.get("idempotency-key"))).toEqual(Array(4).fill("order-1"));
        expect(calls).toBe(1);

        await expect(settle(client.agents.calls.create(DIAL, { idempotencyKey: " " }))).rejects.toThrow("idempotency key");
        expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it("does not dial again on another 409", async () => {
        answer(json(409, { status: 409, reason: "agent_not_published", message: "no" }));
        const error = await settle(client.agents.calls.create(DIAL)).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ConflictError);
        expect(error).toMatchObject({ reason: "agent_not_published" });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("stops waiting for the next attempt when the caller aborts", async () => {
        answer(json(503, {}, { "retry-after": "50" }));
        const controller = new AbortController();
        const call = client.agents.sessions.get("s", {}, { abortSignal: controller.signal });
        call.catch(() => {});
        await vi.advanceTimersByTimeAsync(10);
        controller.abort();
        await expect(call).rejects.toThrow("The user aborted a request");
        expect(vi.getTimerCount()).toBe(0);
    });
});

describe("client.agents: requests", () => {
    it("leaves out undefined, sends null, and adds the caller's extra fields", async () => {
        answer(json(200, {}));
        await client.agents.config.update(
            "a/b",
            { llm: { custom: null, model: undefined } },
            { bodyParams: { new_section: { on: true } }, queryParams: { dry_run: true }, headers: { "X-Extra": "1" } },
        );
        const { url, headers, body } = sent(0);
        expect(url.href).toBe("https://api.test/v1/agent/agents/a%2Fb/config?dry_run=true");
        expect(JSON.parse(String(body))).toEqual({ llm: { custom: null }, new_section: { on: true } });
        expect(headers.get("x-extra")).toBe("1");
    });

    it("sends a custom LLM's response timeout only when it is given", async () => {
        answer(json(200, {}), json(200, {}));
        const custom = { base_url: "https://llm.test/v1", model: "m" };
        await client.agents.config.update("a", { llm: { custom: { ...custom, response_timeout_ms: 5000 } } });
        await client.agents.config.update("a", { llm: { custom } });
        expect([0, 1].map((call) => JSON.parse(String(sent(call).body)).llm.custom)).toEqual([
            { ...custom, response_timeout_ms: 5000 },
            custom,
        ]);
    });

    it.each(["", "..", undefined as unknown as string])("sends nothing for the id %j", async (id) => {
        await expect(client.agents.delete(id)).rejects.toThrow("agent_id");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("sends nothing when client.request() gets both a body and a form", async () => {
        await expect(client.request("POST", "/v1/x", { body: { a: 1 }, form: { b: 2 } })).rejects.toThrow("not both");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("uploads a file with its name and type, whatever Content-Type the client sets, and names the fix for bytes", async () => {
        const custom = new FishAudioClient({ apiKey: "key", headers: { "Content-Type": "application/json" } });
        answer(json(201, {}));
        await custom.agents.knowledge.sources.create({ source: new File(["hi"], "returns.md"), name: undefined });
        const form = sent(0).body as FormData;
        expect([...form.keys()]).toEqual(["source"]);
        expect(form.get("source")).toMatchObject({ name: "returns.md", type: "text/markdown" });
        expect(sent(0).headers.has("content-type")).toBe(false);

        const source = new Uint8Array(2) as unknown as File;
        await expect(client.agents.knowledge.sources.create({ source })).rejects.toThrow("source must be a File");
    });

    it("awaits an async key, and the timeout ends one that hangs", async () => {
        answer(json(200, {}));
        await new FishAudioClient({ apiKey: async () => "rotated" }).agents.sessions.get("s");
        expect(sent(0).headers.get("authorization")).toBe("Bearer rotated");

        const hanging = new FishAudioClient({ apiKey: () => new Promise<string>(() => {}) });
        const call = hanging.agents.sessions.get("s", {}, { timeoutInSeconds: 2 });
        await expect(settle(call)).rejects.toMatchObject({ name: "TimeoutError" });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("ends when the key function itself aborts the call and then hangs", async () => {
        const controller = new AbortController();
        const apiKey = () => {
            controller.abort();
            return new Promise<string>(() => {});
        };
        const hanging = new FishAudioClient({ apiKey, baseUrl: "https://api.test" });
        const call = hanging.agents.sessions.get("s", {}, { abortSignal: controller.signal });
        await expect(settle(call)).rejects.toThrow("aborted");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("leaves no unhandled rejection when a call aborts before it reads a header promise", async () => {
        // Vitest fails the run on an unhandled rejection.
        const headers = { "x-token": Promise.reject(new Error("no token")) };
        const call = client.agents.sessions.get("s", {}, { abortSignal: AbortSignal.abort(), headers });
        await expect(settle(call)).rejects.toThrow("aborted");
    });

    it("never quotes the API key in an error", async () => {
        const bad = new FishAudioClient({ apiKey: "sk-secret\nvalue" });
        const error: Error = await bad.agents.sessions.get("s").catch((e) => e);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(`${error.stack} ${String(error.cause)}`).not.toContain("sk-secret");
    });
});

describe("client.agents: responses", () => {
    it("passes on unknown enum values and fields", async () => {
        const body = { session_id: "s", status: "paused_by_moon", new_field: { a: [1] } };
        answer(json(200, body));
        expect(await client.agents.sessions.get("s")).toEqual(body);
    });

    it.each([5000, null])("reads a custom LLM's response timeout of %j", async (timeout) => {
        answer(json(200, { llm: { custom: { base_url: "https://llm.test/v1", model: "m", response_timeout_ms: timeout } } }));
        const config: agents.AgentConfig = await client.agents.config.get("a");
        expect(config.llm.custom?.response_timeout_ms).toBe(timeout);
    });

    it("gives a background sound preview's url and expiry", async () => {
        const body = { url: "https://r2.test/clip.ogg?sig=1", expires_at: "2026-01-01T00:10:00Z" };
        answer(json(200, body));
        const preview: agents.AgentBackgroundSoundPreview = await client.agents.backgroundSounds.getPreview("c");
        expect([preview.url, preview.expires_at]).toEqual([body.url, body.expires_at]);
    });

    it("returns campaign CSV unchanged and maps an export error by status", async () => {
        const csv = "name,status\nZoë,pending\n";
        answer(
            new Response(csv, { status: 200, headers: { "content-type": "text/csv" } }),
            json(404, { message: "Campaign not found" }),
        );
        expect(await client.agents.campaigns.export("c")).toBe(csv);
        await expect(client.agents.campaigns.export("missing")).rejects.toBeInstanceOf(NotFoundError);
    });

    it("exports the contacts of one outcome, and still takes the options as the second argument", async () => {
        const csv = () => new Response("name\n", { status: 200, headers: { "content-type": "text/csv" } });
        answer(csv(), csv(), csv());
        const headers = { "x-job": "1" };
        await client.agents.campaigns.export("c", { outcome: "won" }, { headers });
        await client.agents.campaigns.export("c", { headers });
        await client.agents.campaigns.export("c", {}, { headers });
        expect([0, 1, 2].map((call) => sent(call).url.search)).toEqual(["?outcome=won", "", ""]);
        expect([0, 1, 2].map((call) => sent(call).headers.get("x-job"))).toEqual(["1", "1", "1"]);
    });

    // Each alone: a filter taken for the options would export every contact, without an error.
    it.each([{ status: "reached" }, { outcome: "o1" }, { funnel_step: "o1" }])("exports only the contacts of %o", async (filter) => {
        answer(new Response("name\n", { status: 200, headers: { "content-type": "text/csv" } }));
        await client.agents.campaigns.export("c", filter);
        expect(Object.fromEntries(sent(0).url.searchParams)).toEqual(filter);
    });

    it("lists the team's disclosure clips", async () => {
        const clip = {
            _id: "clip_1",
            name: "disclosure.mp3",
            duration_seconds: 4.2,
            size_bytes: 67200,
            created_at: "2026-12-11T06:00:00Z",
        };
        answer(json(200, { disclosure_clips: [clip], total: 1 }));
        const clips: agents.AgentDisclosureClip[] = [];
        for await (const c of client.agents.disclosureClips.list()) clips.push(c);
        expect(clips).toEqual([clip]);
        expect(sent(0).url.href).toBe("https://api.test/v1/agent/disclosure-clips");
    });

    it("gives the API's reason, field errors and wait", async () => {
        const errors = [{ field: "voice.speed", in: "body", code: "invalid_type", message: "Must be a number" }];
        answer(
            json(422, { status: 422, message: "voice.speed: Must be a number", errors }),
            json(429, { code: "concurrency_limit_exceeded", message: "busy", retry_after: 5 }),
        );
        const invalid = await client.agents.config.update("a", {}).catch((e: unknown) => e);
        expect(invalid).toBeInstanceOf(UnprocessableEntityError);
        expect(invalid).toMatchObject({ errors });
        await expect(client.agents.sessions.create({ agent_id: "a" })).rejects.toMatchObject({
            reason: "concurrency_limit_exceeded",
            retryAfter: 5,
        });
    });

    it("does not follow a redirect, which would turn a create into a list", async () => {
        answer(new Response(null, { status: 301, headers: { location: "https://api.test/v1/agent/sessions" } }));
        const call = client.agents.sessions.create({ agent_id: "a" });
        await expect(settle(call)).rejects.toThrow("redirected to https://api.test/v1/agent/sessions");
        expect(fetchMock.mock.calls[0]![1]?.redirect).toBe("manual");
    });

    it("names where a redirect points without its credentials, query or fragment", async () => {
        const redirect = (location: string) => new Response(null, { status: 307, headers: { location } });
        const cases: [string, string][] = [
            ["https://user:pw@cdn.test/a/b?X-Amz-Signature=sig123#access_token=tok123", "https://cdn.test/a/b"],
            ["/moved?token=tok456", "https://api.test/moved"],
            ["../login", "https://api.test/v1/login"],
            ["//cdn.test/x", "https://cdn.test/x"],
            ["http:alice:pw@cdn.test/p", "http://cdn.test/p"],
            ["data:text/plain,tok789", "a data: address"],
            [`${"a".repeat(301)}:tok789`, `a ${"a".repeat(297)}…`],
            [`/${"a".repeat(400)}`, `https://api.test/${"a".repeat(299 - "https://api.test/".length)}…`],
        ];
        answer(...cases.map(([location]) => redirect(location)));
        for (const [, shown] of cases) {
            const error = await settle(client.request("GET", "/v1/x/y#note")).catch((e: unknown) => e);
            const message = String((error as Error).message);
            expect(message).toBe(
                `HTTP 307: GET /v1/x/y is redirected to ${shown}, which the SDK does not follow. Check baseUrl.`,
            );
            expect(message).not.toMatch(/pw|sig123|tok123|tok456|tok789|note/);
        }
    });

    it("rejects a success that is not what the method returns, such as a proxy's page", async () => {
        const page = () => new Response("<html>", { status: 200 });
        answer(page(), page(), json(200, [1]), json(200, null), json(200, null), json(200, { sessions: "ab" }));
        const { sessions } = client.agents;
        await expect(sessions.get("s")).rejects.toMatchObject({ statusCode: 200, body: "<html>" });
        await expect(client.agents.delete("a")).rejects.toMatchObject({ statusCode: 200, body: "<html>" });
        await expect(sessions.get("s")).rejects.toMatchObject({ statusCode: 200, body: [1] });
        await expect(sessions.get("s")).rejects.toMatchObject({ statusCode: 200, body: null });
        await expect(sessions.list()).rejects.toMatchObject({ statusCode: 200, body: null });
        await expect(sessions.list()).rejects.toMatchObject({ statusCode: 200, body: { sessions: "ab" } });
    });

    it("reports a failure once when only withRawResponse() is awaited", async () => {
        const unhandled = vi.fn();
        process.on("unhandledRejection", unhandled);
        vi.useRealTimers();
        answer(json(500, {}));
        await expect(client.agents.sessions.create({ agent_id: "a" }).withRawResponse()).rejects.toThrow(ServerError);
        await new Promise((resolve) => setTimeout(resolve, 5));
        process.off("unhandledRejection", unhandled);
        expect(unhandled).not.toHaveBeenCalled();
    });
});

describe("client.agents: lists", () => {
    const page = (id: string, next_cursor: string | null) =>
        json(200, { sessions: [{ session_id: id }], has_more: next_cursor !== null, next_cursor, note: "kept" });

    it("walks every page with the same filters, from a page number too", async () => {
        answer(page("1", "c1"), page("2", null));
        const ids = [];
        for await (const session of client.agents.sessions.list({ agent_id: "a", page: 3 })) {
            ids.push(session.session_id);
        }
        expect(ids).toEqual(["1", "2"]);
        expect(sent(0).url.search).toBe("?agent_id=a&page=3");
        expect(sent(1).url.search).toBe("?agent_id=a&cursor=c1");
    });

    it("a later page keeps the call's options when they come through a getter or a prototype", async () => {
        answer(page("1", "c1"), page("2", null));
        const options = Object.create({ apiKey: "call-key", headers: { "X-Call": "yes" } }) as { apiKey: string };
        for await (const _session of client.agents.sessions.list({ agent_id: "a" }, options)) {
            // walks both pages
        }
        expect(sent(1).url.search).toBe("?agent_id=a&cursor=c1");
        expect(sent(1).headers.get("authorization")).toBe("Bearer call-key");
        expect(sent(1).headers.get("x-call")).toBe("yes");
    });

    it("stops when a cursor comes back", async () => {
        answer(page("1", "c1"), page("2", "c2"), page("3", "c1"));
        const ids = [];
        for await (const session of client.agents.sessions.list()) {
            ids.push(session.session_id);
        }
        expect(ids).toEqual(["1", "2", "3"]);
    });

    it("gives one page as plain data, with the response's other fields", async () => {
        answer(page("1", "c1"));
        const first = await client.agents.sessions.list();
        expect(JSON.parse(JSON.stringify(first))).toEqual({
            items: [{ session_id: "1" }],
            has_more: true,
            next_cursor: "c1",
            note: "kept",
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe("client.agents.tests.batches.wait", () => {
    const batch = (completed: boolean, runs: unknown[] = []) => json(200, { batch_id: "b", completed, failed: 1, runs });

    it("polls without the runs until the batch is complete, then returns it with them", async () => {
        const runs = [{ run_id: "r", status: "failed" }];
        // The fourth answer, with the runs, is older than the third.
        answer(batch(false), json(503, {}), batch(true), batch(false), batch(true), batch(true, runs));
        const result = await settle(client.agents.tests.batches.wait("a", "b"));
        expect(result.runs).toEqual(runs);
        const poll = "?include_runs=false";
        expect([0, 1, 2, 3, 4, 5].map((call) => sent(call).url.search)).toEqual([poll, poll, poll, "", poll, ""]);
    });

    it("gives up after its timeout, and at once when the caller aborts", async () => {
        fetchMock.mockImplementation(async () => batch(false));
        await expect(settle(client.agents.tests.batches.wait("a", "b", { timeoutInSeconds: 10 }))).rejects.toThrow(
            "did not finish within 10 s",
        );
        expect(fetchMock).toHaveBeenCalledTimes(5); // at 0, 3, 6, 9 and 10 s

        const controller = new AbortController();
        const call = client.agents.tests.batches.wait("a", "b", { abortSignal: controller.signal });
        call.catch(() => {});
        await vi.advanceTimersByTimeAsync(1_000);
        controller.abort();
        await expect(call).rejects.toThrow("aborted");
        expect(fetchMock).toHaveBeenCalledTimes(6);
    });

    it("refuses a timeout of NaN before the first read", async () => {
        answer(batch(true), batch(true));
        const error = await settle(client.agents.tests.batches.wait("a", "b", { timeoutInSeconds: Number.NaN })).catch(
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as FishAudioError).message).toBe("timeoutInSeconds is NaN, which is not a time limit.");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("waits without a limit when its timeout is Infinity", async () => {
        let completed = false;
        fetchMock.mockImplementation(async () => batch(completed));
        const call = client.agents.tests.batches.wait("a", "b", { timeoutInSeconds: Number.POSITIVE_INFINITY });
        await vi.advanceTimersByTimeAsync(3_600_000);
        expect(fetchMock).toHaveBeenCalledTimes(1201); // at 0 s, then every 3 s for an hour
        completed = true;
        expect((await settle(call)).completed).toBe(true);
    });
});

describe("client.agents: data retention and web page sources", () => {
    const POLICY = { zero_data_retention: false, default_hours: null, min_hours: 0, max_hours: 8784 };
    const RETENTION = { agent_id: "a", hours: null, effective_hours: null, policy: POLICY };
    const WEB_SOURCE = {
        knowledge_source_id: "s",
        source_url: "https://example.com",
        last_fetched_at: "2026-12-21T03:10:14.786008Z",
        refresh_frequency: "daily",
        next_refresh_at: null,
        refresh_error: null,
    };

    it("reads the retention as a read, and keeps unset hours as null", async () => {
        answer(json(503, {}), json(200, RETENTION));
        const retention = await settle(client.agents.dataRetention.get("a"));
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(sent(1).url.pathname).toBe("/v1/agent/agents/a/data-retention");
        expect(retention.hours).toBeNull();
        expect(retention.effective_hours).toBeNull();
        expect(retention.policy.default_hours).toBeNull();
    });

    it.each([null, 0, 24])("sends hours %s, null too, once", async (hours) => {
        answer(json(200, { ...RETENTION, hours, rescheduled_sessions: 0 }));
        const result = await client.agents.dataRetention.update("a", { hours });
        const [, init] = fetchMock.mock.calls[0]!;
        expect(init?.method).toBe("PUT");
        expect(JSON.parse(String(sent(0).body))).toEqual({ hours });
        expect(result.rescheduled_sessions).toBe(0);
    });

    it("does not send an update again, and hours outside the policy are a 422", async () => {
        answer(json(503, {}));
        await expect(settle(retrying.agents.dataRetention.update("a", { hours: 24 }))).rejects.toBeInstanceOf(ServerError);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        answer(json(422, { status: 422, message: "Data retention must be between 0 and 8784 hours" }));
        await expect(client.agents.dataRetention.update("a", { hours: 1e9 })).rejects.toBeInstanceOf(UnprocessableEntityError);
    });

    it("refuses NaN hours before sending", async () => {
        await expect(client.agents.dataRetention.update("a", { hours: NaN })).rejects.toThrow(/^hours is NaN; a JSON body cannot hold NaN or Infinity\. This attempt was not sent\.$/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("imports a web page with a form that has no file", async () => {
        answer(json(201, WEB_SOURCE));
        const source = await client.agents.knowledge.sources.createFromUrl({ url: "https://example.com", refresh_frequency: "daily" });
        const form = sent(0).body as FormData;
        expect([...form.keys()].sort()).toEqual(["refresh_frequency", "url"]);
        expect(form.get("url")).toBe("https://example.com");
        expect(form.get("refresh_frequency")).toBe("daily");
        expect(source.source_url).toBe("https://example.com");
        expect(source.next_refresh_at).toBeNull();
    });

    it("imports a web page with exactly its fields, also from a variable with more", async () => {
        answer(json(201, WEB_SOURCE));
        const request = { url: "https://example.com", refresh_frequency: "daily", source: undefined };
        await client.agents.knowledge.sources.createFromUrl(request);
        const form = sent(0).body as FormData;
        expect([...form.entries()]).toEqual([
            ["url", "https://example.com"],
            ["refresh_frequency", "daily"],
        ]);
    });

    it("does not send a web page import again", async () => {
        answer(json(503, {}));
        await expect(
            settle(retrying.agents.knowledge.sources.createFromUrl({ url: "https://example.com" })),
        ).rejects.toBeInstanceOf(ServerError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const file = () => new File(["Hello"], "faq.md");
    class Page {
        get url() {
            return "https://example.com";
        }
    }
    const refusals: [string, () => [unknown, unknown?], string][] = [
        // (1) the address is missing, empty or blank
        ["no url", () => [{}], "url is required and cannot be blank"],
        ["an empty url", () => [{ url: "" }], "url is required and cannot be blank"],
        ["a blank url", () => [{ url: " \t\n" }], "url is required and cannot be blank"],
        ["a url of null", () => [{ url: null }], "url is required and cannot be blank"],
        ["a url only on the prototype", () => [new Page()], "url is required and cannot be blank"],
        // (2) a source, or a file in any field
        ["a source file from a variable", () => [{ url: "https://example.com", source: file() }], "createFromUrl takes no source; to upload a file use create"],
        ["a source string", () => [{ url: "https://example.com", source: "hello" }], "createFromUrl takes no source"],
        ["a file as the url", () => [{ url: file() }], "createFromUrl takes no file in url; to upload a file use create"],
        ["a blob in another field", () => [{ url: "https://example.com", name: new Blob(["x"]) }], "takes no file in name"],
        ["bytes in another field", () => [{ url: "https://example.com", description: new Uint8Array([1]) }], "takes no file in description"],
        // (3) no request at all
        ["no request", () => [undefined], "url is required and cannot be blank"],
    ];
    it.each(refusals)("refuses a web page import with %s before sending", async (_, args, message) => {
        answer(json(201, WEB_SOURCE));
        const [request, options] = args();
        const sources = client.agents.knowledge.sources as unknown as {
            createFromUrl(request: unknown, options?: unknown): Promise<unknown>;
        };
        const error = await sources.createFromUrl(request, options).then(
            () => undefined,
            (thrown: unknown) => thrown,
        );
        expect(error).toBeInstanceOf(FishAudioError);
        expect((error as Error).message).toContain(message);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["bodyParams", { bodyParams: { url: " ", source: "x" } }],
        ["additionalBodyParameters", { additionalBodyParameters: { url: " ", source: "x" } }],
    ])("sends a web page import's %s as given, as on every other call", async (_, options) => {
        answer(json(201, WEB_SOURCE));
        await client.agents.knowledge.sources.createFromUrl({ url: "https://example.com" }, options);
        const form = sent(0).body as FormData;
        expect([...form.entries()]).toEqual([
            ["url", " "],
            ["source", "x"],
        ]);
    });

    it("uploads a file with a form that has no web page address", async () => {
        answer(json(201, { ...WEB_SOURCE, source_url: null, refresh_frequency: "off" }));
        await client.agents.knowledge.sources.create({ source: new File(["# FAQ"], "faq.md"), name: "FAQ" });
        const form = sent(0).body as FormData;
        expect([...form.keys()].sort()).toEqual(["name", "source"]);
        expect((form.get("source") as File).name).toBe("faq.md");
    });

    it("changes how often a web page is read again without a file", async () => {
        answer(json(200, { ...WEB_SOURCE, refresh_frequency: "weekly" }));
        await client.agents.knowledge.sources.update("s", { refresh_frequency: "weekly" });
        const [, init] = fetchMock.mock.calls[0]!;
        expect(init?.method).toBe("PATCH");
        expect(sent(0).url.pathname).toBe("/v1/agent/knowledge-sources/s");
        const form = sent(0).body as FormData;
        expect([...form.keys()]).toEqual(["refresh_frequency"]);
        expect(form.get("refresh_frequency")).toBe("weekly");
    });

    it("refreshes with a POST and no body, sent once", async () => {
        answer(json(200, WEB_SOURCE), json(503, {}));
        const refreshed = await client.agents.knowledge.sources.refresh("s");
        const [, init] = fetchMock.mock.calls[0]!;
        expect(init?.method).toBe("POST");
        expect(sent(0).url.pathname).toBe("/v1/agent/knowledge-sources/s/refresh");
        expect(sent(0).body ?? null).toBeNull();
        expect(refreshed.last_fetched_at).toBe(WEB_SOURCE.last_fetched_at);

        await expect(settle(retrying.agents.knowledge.sources.refresh("s"))).rejects.toBeInstanceOf(ServerError);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});

describe("client.agents.campaigns: report and rejudge", () => {
    const outdated = { calls: 12, rate_usd: "0.002", amount_usd: "0.024" };

    it("reads the report again after a 503, and gives its counts", async () => {
        const body: agents.CampaignReport = {
            called: 40,
            answered: 25,
            call_results: [{ result: "conversation", calls: 25 }],
            calls_by_attempt: [{ attempt: 1, calls: 40, conversations: 20 }],
            calls_by_hour: [{ hour: 9, calls: 40, conversations: 25 }],
            analysis_fields: [],
            outcomes: {
                funnels: [{ steps: [{ id: "o1", name: "Booked", contacts: 10 }] }],
                others: [],
                other: 14,
                do_not_call: 1,
                outdated,
            },
            not_answered: [{ called: true, status: "not_reached", contacts: 15 }],
        };
        answer(json(503, { message: "busy" }), json(200, body));
        const report: agents.CampaignReport = await settle(client.agents.campaigns.getReport("c"));
        expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${url}`)).toEqual(
            Array(2).fill("GET https://api.test/v1/agent/campaigns/c/report"),
        );
        expect(report.outcomes.funnels[0]!.steps[0]!.contacts).toBe(10);
        expect(report).toEqual(body);
    });

    it("rejudges with a POST and no body, and gives what was charged", async () => {
        answer(json(200, outdated));
        const charged: agents.CampaignOutcomesOutdated = await client.agents.campaigns.rejudgeOutcomes("c");
        expect(fetchMock.mock.calls[0]![1]?.method).toBe("POST");
        expect(sent(0).url.href).toBe("https://api.test/v1/agent/campaigns/c/outcomes/rejudge");
        expect(sent(0).body).toBeUndefined();
        expect(charged).toEqual(outdated);
    });

    it.each([
        ["getReport", 404, "campaign_not_found", NotFoundError],
        ["rejudgeOutcomes", 402, "insufficient_credit", PaymentRequiredError],
        ["rejudgeOutcomes", 409, "outcomes_changed", ConflictError],
        ["rejudgeOutcomes", 503, "billing_maintenance", ServerError],
    ] as const)("%s: a %i has its class and reason, and is not sent again", async (method, status, reason, type) => {
        answer(json(status, { status, reason, message: "No" }));
        const error = await settle(retrying.agents.campaigns[method]("c")).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(type);
        expect(error).toMatchObject({ statusCode: status, reason });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

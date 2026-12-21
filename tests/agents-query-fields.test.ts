import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient } from "../src/index.js";

// Only an operation's own query parameters go into the URL: an object that
// also holds other values (a key, a secret) does not put them there.
const fetchMock = vi.fn<typeof fetch>();
const client = new FishAudioClient({
  apiKey: "key",
  baseUrl: "https://api.test",
  maxRetries: 0,
});
const url = () => new URL(String(fetchMock.mock.calls[0]![0]));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("agents query parameters", () => {
  it("a list sends its own filters, in the caller's order, and nothing else", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ tests: [], next_cursor: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const request = { page_size: 5, apiKey: "k", agent_id: "a", secret: "s" };
    await client.agents.tests.list(request);
    expect(url().search).toBe("?page_size=5&agent_id=a");
  });

  it("a get sends its own parameters and nothing else", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ id: "s" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const request = { include: "turns", apiKey: "k" };
    await client.agents.sessions.get("s", request);
    expect(url().search).toBe("?include=turns");
  });

  it("a delete sends its own parameters and nothing else", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const request = { workspace_id: "w", apiKey: "k" };
    await client.agents.doNotCall.delete("e", request);
    expect(url().search).toBe("?workspace_id=w");
  });

  it("a getter that throws rejects the call's promise, and nothing is sent", async () => {
    const request = {
      get agent_id(): string {
        throw new Error("getter");
      },
    };
    let call: Promise<unknown> | undefined;
    expect(() => {
      call = client.agents.tests.list(request);
    }).not.toThrow();
    await expect(call).rejects.toThrow("getter");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a method with a body sends its query fields in the URL and every other field in the body, in order", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ added: 1, already_listed: 0, invalid: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const request = { phone_numbers: ["+1"], workspace_id: "w", note: "n" };
    await client.agents.doNotCall.add(request);
    expect(url().search).toBe("?workspace_id=w");
    expect(fetchMock.mock.calls[0]![1]?.body).toBe('{"phone_numbers":["+1"],"note":"n"}');
  });

  it("a getter that throws in a request with a body rejects the call's promise, and nothing is sent", async () => {
    const request = {
      phone_numbers: ["+1"],
      get workspace_id(): string {
        throw new Error("getter");
      },
    };
    let call: Promise<unknown> | undefined;
    expect(() => {
      call = client.agents.doNotCall.add(request);
    }).not.toThrow();
    await expect(call).rejects.toThrow("getter");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("other query parameters still go in queryParams", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await client.agents.doNotCall.delete(
      "e",
      { workspace_id: "w" },
      { queryParams: { extra: "1" } },
    );
    expect(url().searchParams.get("extra")).toBe("1");
    expect(url().searchParams.get("workspace_id")).toBe("w");
  });
});

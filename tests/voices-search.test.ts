import { afterEach, expect, it, vi } from "vitest";
import { FishAudioClient } from "../src/index.js";

afterEach(() => {
    vi.unstubAllGlobals();
});

it("voices.search() gives the paging fields of the response as sent: values, nulls, or nothing", async () => {
    const client = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.example" });
    // The paging fields the public voice library sends on its last reachable page.
    const paging = { has_more: false, total_is_exact: false, window_limited: true, max_offset: 1000, accessible_upper_bound: 1020 };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ total: 1020, items: [], ...paging })));
    const page = await client.voices.search({ page_size: 30, page_number: 34 }, { maxRetries: 0 });
    expect(page).toEqual({ total: 1020, items: [], ...paging });

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ total: 1, items: [] })));
    const old = await client.voices.search({}, { maxRetries: 0 });
    expect(old).toEqual({ total: 1, items: [] });
    expect(old.has_more).toBeUndefined();

    const nulls = { has_more: null, total_is_exact: null, window_limited: null, max_offset: null, accessible_upper_bound: null };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ total: 1, items: [], ...nulls })));
    expect(await client.voices.search({}, { maxRetries: 0 })).toEqual({ total: 1, items: [], ...nulls });
});

it("voices.search() sends every documented field and no other property of the object it is given", async () => {
    const client = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.example" });
    const fetchMock = vi.fn(async () => Response.json({ total: 0, items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    // A variable with extra properties passes the type check; only the documented fields may reach the URL.
    const params = {
        page_size: 10,
        page_number: 2,
        title: "x",
        tag: ["a", "b"],
        self: false,
        author_id: "author",
        language: ["en", "zh"],
        title_language: "en",
        licensed: true,
        source: ["pvc", "licensed"] as ("pvc" | "licensed")[],
        sort_by: "created_at" as const,
        apiKey: "k",
        secret: "s",
    };
    await client.voices.search(params, { maxRetries: 0 });
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.pathname).toBe("/model");
    expect([...url.searchParams]).toEqual([
        ["page_size", "10"],
        ["page_number", "2"],
        ["title", "x"],
        ["tag", "a"],
        ["tag", "b"],
        ["self", "false"],
        ["author_id", "author"],
        ["language", "en"],
        ["language", "zh"],
        ["title_language", "en"],
        ["licensed", "true"],
        ["source", "pvc"],
        ["source", "licensed"],
        ["sort_by", "created_at"],
    ]);

    // Other query parameters still go through `queryParams`.
    await client.voices.search({ title: "x" }, { maxRetries: 0, queryParams: { extra: "1" } });
    expect(String((fetchMock.mock.calls[1] as unknown[])[0])).toBe("https://api.example/model?title=x&extra=1");
});

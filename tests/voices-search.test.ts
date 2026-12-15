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

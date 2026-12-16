import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { FishAudioClient } from "../src/index.js";

/** One call of each generated method, with the request it must send. The Python SDK runs the same file. */
interface Fixture {
    name: string;
    path_params: string[];
    arguments: Record<string, unknown>;
    request: {
        method: string;
        path: string;
        query: Record<string, string>;
        json?: unknown;
        form?: Record<string, string>;
    };
    response: { status: number; body?: Record<string, unknown> | string; items?: string };
}

const fixtures: Fixture[] = JSON.parse(readFileSync(new URL("./fixtures/agents.json", import.meta.url), "utf8"));

/** `agents.knowledge.sources.create` as a function of the client. */
function method(client: FishAudioClient, name: string): (...args: unknown[]) => Promise<unknown> {
    const path = name.split(".").map((part) => part.replace(/_(.)/g, (_, letter: string) => letter.toUpperCase()));
    const last = path.pop()!;
    const resource = path.reduce<any>((target, part) => target[part], client);
    return resource[last].bind(resource);
}

async function formFields(form: FormData): Promise<Record<string, string>> {
    const fields: Record<string, string> = {};
    for (const [name, value] of form) {
        fields[name] = typeof value === "string" ? value : await value.text();
    }
    return fields;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

it.each(fixtures.map((fixture) => [fixture.name, fixture] as const))("%s sends what the API expects", async (_, fixture) => {
    const { request: expected, response } = fixture;
    const reply = typeof response.body === "string" ? response.body : JSON.stringify(response.body);
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(reply, { status: response.status }));
    vi.stubGlobal("fetch", fetchMock);

    const request = { ...fixture.arguments };
    for (const [name, value] of Object.entries(expected.form ?? {})) {
        if (value.startsWith("content of ")) {
            request[name] = new File([value], "file.txt");
        }
    }
    const client = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.test" });
    const args = Object.keys(request).length > 0 ? [request] : [];
    const result = await method(client, fixture.name)(...fixture.path_params, ...args);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, init] = fetchMock.mock.calls[0]!;
    const url = new URL(String(input));
    const body = init?.body;
    expect({
        method: init?.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        ...(typeof body === "string" ? { json: JSON.parse(body) } : {}),
        ...(body instanceof FormData ? { form: await formFields(body) } : {}),
    }).toEqual(expected);

    if (typeof response.body === "object" && response.items) {
        expect(result).toMatchObject({ items: response.body[response.items] });
    } else {
        expect(result).toEqual(response.body);
    }
});

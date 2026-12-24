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

/**
 * The methods whose request is all query: each is called with one more,
 * undeclared field, which must stay out of the URL (`Operation.queryFields`).
 */
const QUERY_ONLY = [
    "agents.list",
    "agents.versions.list",
    "agents.deployments.list",
    "agents.tools.list",
    "agents.knowledge.sources.list",
    "agents.knowledge.folders.list",
    "agents.tests.list",
    "agents.tests.settings.get",
    "agents.tests.folders.list",
    "agents.tests.batches.list",
    "agents.tests.batches.get",
    "agents.tests.runs.list",
    "agents.phone_numbers.available.list",
    "agents.phone_numbers.list",
    "agents.integrations.connections.list",
    "agents.sessions.list",
    "agents.sessions.get",
    "agents.campaigns.list",
    "agents.campaigns.export",
    "agents.campaigns.contacts.list",
    "agents.do_not_call.list",
    "agents.do_not_call.delete",
];

/**
 * The methods whose request is query and body: the undeclared field stays out
 * of the URL and goes in the body, as `const { workspace_id, ...body } = request` sent it.
 */
const QUERY_AND_BODY = ["agents.tests.settings.update", "agents.do_not_call.add", "agents.do_not_call.remove"];

it("every query-bearing method has a fixture", () => {
    const names = new Set(fixtures.map((fixture) => fixture.name));
    expect([...QUERY_ONLY, ...QUERY_AND_BODY].filter((name) => !names.has(name))).toEqual([]);
    expect(QUERY_ONLY).toHaveLength(22);
    expect(QUERY_AND_BODY).toHaveLength(3);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

it.each(fixtures.map((fixture) => [fixture.name, fixture] as const))("%s sends what the API expects", async (_, fixture) => {
    const { request: expected, response } = fixture;
    const reply = typeof response.body === "string" ? response.body : JSON.stringify(response.body);
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(reply, { status: response.status }));
    vi.stubGlobal("fetch", fetchMock);

    const request: Record<string, unknown> = { ...fixture.arguments };
    let wanted: Fixture["request"] = expected;
    if (QUERY_ONLY.includes(fixture.name)) {
        request.not_a_query_field = "must not be sent";
    }
    if (QUERY_AND_BODY.includes(fixture.name)) {
        request.not_a_query_field = "sent in the body";
        wanted = { ...expected, json: { ...(expected.json as object), not_a_query_field: "sent in the body" } };
    }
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
    }).toEqual(wanted);

    if (typeof response.body === "object" && response.items) {
        expect(result).toMatchObject({ items: response.body[response.items] });
    } else {
        expect(result).toEqual(response.body);
    }
});

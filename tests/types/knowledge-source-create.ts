// Compiles only when code written for the released knowledge source upload
// still compiles: `create` takes `KnowledgeSourcesCreateParams` with the file
// required, as before, and a web page goes through its own method,
// `createFromUrl`, which takes no file.
import type { agents, FishAudioClient } from "../../src/index.js";

// Code written for the file-only upload: wrappers, forwarding and mocks.
export function upload(client: FishAudioClient, p: agents.KnowledgeSourcesCreateParams) {
    return client.agents.knowledge.sources.create({ ...p, name: p.source.name });
}
export const fileName = (p: agents.KnowledgeSourcesCreateParams): string => p.source.name;

export function wrappers(client: FishAudioClient) {
    const sources = client.agents.knowledge.sources;

    const forward: typeof sources.create = p => sources.create(p);
    const upload2 = (p: agents.KnowledgeSourcesCreateParams) => sources.create(p);
    const create: typeof sources.create = upload2;

    type P = Parameters<typeof sources.create>[0];
    const toParams = (p: P): agents.KnowledgeSourcesCreateParams => p;
    const fromParams = (p: agents.KnowledgeSourcesCreateParams): P => p;

    return { forward, create, toParams, fromParams };
}

export async function calls(client: FishAudioClient, file: File) {
    const sources = client.agents.knowledge.sources;
    await sources.create({ source: file, name: "FAQ" });
    await sources.createFromUrl({ url: "https://example.com", refresh_frequency: "daily" });

    // @ts-expect-error a file upload needs the file
    await sources.create({});
    // @ts-expect-error a file upload needs the file
    await sources.create();
    // @ts-expect-error a web page import needs the address
    await sources.createFromUrl({});
    // @ts-expect-error a web page import needs a request
    await sources.createFromUrl();
    // @ts-expect-error a web page import takes no file
    await sources.createFromUrl({ url: "x", source: file });
    const mixed = { url: "x", source: file };
    // @ts-expect-error a web page import takes no file, also from a variable
    await sources.createFromUrl(mixed);
}

// `hours` is required, and `null` (follow the team default) is a value.
export async function retention(client: FishAudioClient) {
    await client.agents.dataRetention.update("a", { hours: null });
    await client.agents.dataRetention.update("a", { hours: 24 });
    // @ts-expect-error an update names the hours, null for the team default
    await client.agents.dataRetention.update("a", {});
}

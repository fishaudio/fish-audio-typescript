// Compiles only when code written for the released knowledge source upload
// still compiles (the file required), and a web page address goes through a
// second overload that cannot be mixed with a file.
import type { agents, FishAudioClient } from "../../src/index.js";

// Code written for the file-only upload.
export function upload(client: FishAudioClient, p: agents.KnowledgeSourcesCreateParams) {
    return client.agents.knowledge.sources.create({ ...p, name: p.source.name });
}
export const fileName = (p: agents.KnowledgeSourcesCreateParams): string => p.source.name;

export async function both(client: FishAudioClient, file: File) {
    const sources = client.agents.knowledge.sources;
    await sources.create({ source: file, name: "FAQ" });
    await sources.create({ url: "https://example.com", refresh_frequency: "daily" });

    // @ts-expect-error neither a file nor a web page address
    await sources.create();
    // @ts-expect-error neither a file nor a web page address
    await sources.create({});
    // @ts-expect-error a file and a web page address together
    await sources.create({ source: file, url: "https://example.com" });
    // @ts-expect-error an automatic refresh is only for a web page
    await sources.create({ source: file, refresh_frequency: "daily" });
}

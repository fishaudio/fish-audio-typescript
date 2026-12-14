import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { FishAudioClient, RealtimeEvents } from "../src/index.js";
import { startRealtimeServer } from "./realtimeServer.js";

const KEY = "sk-fake-printing-0123456789abcdef";

/**
 * Every object reachable from `start` through its own properties and the getters
 * of its classes (the client's resources are created on first read), so that a
 * resource added later is checked without being named here. A getter named with
 * `_` is left out: `_options` is the configuration itself, given to subclasses.
 */
function reachable(start: object): Map<object, string> {
    const found = new Map<object, string>();
    const visit = (value: unknown, path: string): void => {
        if (typeof value !== "object" || value === null || found.has(value)) {
            return;
        }
        found.set(value, path);
        const names = new Set<string | symbol>(Reflect.ownKeys(value));
        for (let proto = Object.getPrototypeOf(value); proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
            for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
                if (descriptor.get && !name.startsWith("_")) {
                    names.add(name);
                }
            }
        }
        for (const name of names) {
            let child: unknown;
            try {
                child = (value as Record<string | symbol, unknown>)[name];
            } catch {
                continue;
            }
            visit(child, `${path}.${String(name)}`);
        }
    };
    visit(start, "client");
    return found;
}

function printed(value: object): string[] {
    let json: string;
    try {
        json = JSON.stringify(value) ?? "";
    } catch (error) {
        json = String(error);
    }
    return [
        inspect(value),
        inspect(value, { depth: null, showHidden: true }),
        json,
        String(value),
        `${value as string}`,
    ];
}

describe("printing the client", () => {
    it("never shows the API key, for the client and every object reachable from it", () => {
        const client = new FishAudioClient({ apiKey: KEY });
        const objects = reachable(client);
        expect(objects.size).toBeGreaterThan(20); // the walk reached the resources and client.agents

        const leaks = [...objects].filter(([object]) => printed(object).some((text) => text.includes(KEY))).map(([, path]) => path);
        expect(leaks).toEqual([]);
    });

    it("never shows the API key for a realtime connection, while it opens and after a refusal", async () => {
        const server = await startRealtimeServer(() => {}, { refuse: { status: 401, body: '{"status":401,"message":"Invalid token"}' } });
        try {
            const connection = await new FishAudioClient({ apiKey: KEY, baseUrl: server.url }).textToSpeech.convertRealtime({ text: "" }, ["Hi."]);
            const shown: object[] = [connection];
            const closed = new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
            connection.on(RealtimeEvents.ERROR, (error) => shown.push(error));
            const opening = printed(connection); // the socket still holds its handshake request
            await closed;
            expect(shown).toHaveLength(2);
            expect([...opening, ...shown.flatMap(printed)].filter((text) => text.includes(KEY))).toEqual([]);
        } finally {
            await server.close();
        }
    });
});

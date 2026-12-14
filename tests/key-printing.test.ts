import net from "node:net";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { FishAudioClient, RealtimeEvents } from "../src/index.js";

const KEY = "sk-fake-printing-0123456789abcdef";

/**
 * Every object reachable from `start` through its own properties and the getters
 * of its classes (the client's resources are created on first read), so that a
 * resource added later is checked without being named here.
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
                if (descriptor.get) {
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
        inspect(value, { depth: null, showHidden: true, getters: true }),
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

    it("never shows the API key for a realtime connection, while it opens, while a refusal arrives, and after", async () => {
        const body = '{"status":401,"message":"Invalid token"}';
        let refusing!: () => void;
        const headersSent = new Promise<void>((resolve) => (refusing = resolve));
        // A refusal whose body arrives in two parts, so the connection holds the response for a while.
        const server = net.createServer((socket) => {
            socket.once("data", () => {
                socket.write(`HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 10)}`, () => refusing());
                setTimeout(() => socket.end(body.slice(10)), 100);
            });
            socket.on("error", () => {});
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address() as net.AddressInfo;
        try {
            const client = new FishAudioClient({ apiKey: KEY, baseUrl: `http://127.0.0.1:${port}` });
            const connection = await client.textToSpeech.convertRealtime({ text: "" }, ["Hi."]);
            const errors: Error[] = [];
            const closed = new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
            connection.on(RealtimeEvents.ERROR, (error) => errors.push(error));
            const shown = printed(connection); // opening: the socket holds its handshake request
            await headersSent;
            await new Promise((resolve) => setTimeout(resolve, 30));
            shown.push(...printed(connection)); // the refusal's body is still arriving
            await closed;
            expect(errors).toHaveLength(1);
            shown.push(...printed(connection), ...printed(errors[0]!));
            expect(shown.filter((text) => text.includes(KEY))).toEqual([]);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });
});

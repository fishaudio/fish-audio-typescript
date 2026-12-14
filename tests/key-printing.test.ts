import { createServer } from "node:http";
import net from "node:net";
import type WebSocket from "ws";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { FishAudioClient, RealtimeEvents } from "../src/index.js";

const KEY = "sk-fake-printing-0123456789abcdef";
const AUTH = "fake-authorization-header-value";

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
    const json = JSON.stringify(value) ?? "";
    return [
        inspect(value),
        inspect(value, { depth: null, showHidden: true }),
        inspect(value, { depth: null, showHidden: true, getters: true }),
        inspect(value, { depth: null, showHidden: true, customInspect: false }),
        json,
        String(value),
        `${value as string}`,
    ];
}

describe("printing the client", () => {
    it("never shows the API key, for the client and every object reachable from it", () => {
        const client = new FishAudioClient({ apiKey: KEY, headers: { Authorization: AUTH, "X-Shown": "yes" } });
        const objects = reachable(client);
        expect(objects.size).toBeGreaterThan(20); // the walk reached the resources and client.agents
        expect([...objects.values()]).toEqual(expect.arrayContaining(["client.auth.tokens", "client.duplex"]));

        const leaks = [...objects].filter(([object]) => printed(object).some((text) => text.includes(KEY) || text.includes(AUTH))).map(([, path]) => path);
        expect(leaks).toEqual([]);
        expect(JSON.stringify(client)).toContain("X-Shown"); // the other options are still shown
    });

    it("never shows the API key for a realtime connection, while it opens, while a refusal arrives, and after", async () => {
        const server = net.createServer((socket) => socket.on("error", () => {}));
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address() as net.AddressInfo;
        const body = '{"status":401,"message":"Invalid token"}';
        let peer!: net.Socket;
        const requested = new Promise<void>((resolve) => {
            server.once("connection", (socket) => socket.once("data", () => ((peer = socket), resolve())));
        });
        try {
            const client = new FishAudioClient({ apiKey: KEY, baseUrl: `http://127.0.0.1:${port}` });
            const connection = await client.textToSpeech.convertRealtime({ text: "" }, ["Hi."]);
            const errors: Error[] = [];
            const closed = new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
            connection.on(RealtimeEvents.ERROR, (error) => errors.push(error));
            await requested;
            const shown = printed(connection); // opening: the socket holds its handshake request
            const refused = new Promise((resolve) => (connection as unknown as { websocket: () => WebSocket }).websocket().once("unexpected-response", resolve));
            // The refusal's headers and the start of its body; the rest only once it is printed.
            peer.write(`HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 10)}`);
            await refused;
            shown.push(...printed(connection)); // the connection holds the refusal while its body arrives
            peer.end(body.slice(10));
            await closed;
            expect(errors).toHaveLength(1);
            shown.push(...printed(connection), ...printed(errors[0]!));
            expect(shown.filter((text) => text.includes(KEY))).toEqual([]);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });
});

describe("a Proxy around the client", () => {
    it("works for one request of every resource reached through it, and for realtime connections", async () => {
        const seen: string[] = [];
        const server = createServer((request, response) => {
            seen.push(String(request.headers.authorization));
            request.resume();
            response.writeHead(200, { "Content-Type": "application/json" }).end("{}");
        });
        server.on("upgrade", (request, socket) => {
            seen.push(String(request.headers.authorization));
            socket.end("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address() as net.AddressInfo;
        try {
            const client = new FishAudioClient({ apiKey: KEY, baseUrl: `http://127.0.0.1:${port}`, maxRetries: 0 });
            const wrap = <T extends object>(target: T): T => new Proxy(target, {});
            const proxied = wrap(client);
            const missed: string[] = [];
            let resources = 0;
            const reached: string[] = [];
            // Each resource as a caller reaches it: through the proxied client, itself wrapped again.
            for (const [object, path] of reachable(proxied)) {
                const methods = ["list", "get", "search", "get_api_credit", "create", "request"].filter(
                    (name) => typeof (object as Record<string, unknown>)[name] === "function",
                );
                if (methods.length === 0 || object.constructor.name === "HttpClient") continue;
                resources++;
                reached.push(path);
                const resource = wrap(object) as Record<string, (...args: unknown[]) => Promise<unknown>>;
                const before = seen.length;
                for (const args of [[], ["x"], ["x", "x"], [{ title: "x", voices: [new Blob(["x"])] }], ["GET", "/x"]]) {
                    await Promise.resolve()
                        .then(() => resource[methods[0]!]!(...args))
                        .catch((error: Error) => expect(error.message).not.toMatch(/private member|Illegal invocation/));
                    if (seen.length > before) break;
                }
                if (seen.length === before) missed.push(`${path}.${methods[0]}`);
            }
            const tts = await wrap(proxied.textToSpeech).convertRealtime({ text: "" }, ["Hi."]);
            await new Promise<void>((resolve) => {
                tts.on(RealtimeEvents.ERROR, () => {});
                tts.on(RealtimeEvents.CLOSE, () => resolve());
            });
            await expect(async () => {
                for await (const _event of wrap(proxied.speechToText).convertRealtime({}, [new Uint8Array(640)])) {
                    // refused
                }
            }).rejects.toThrow("401");
            await expect(async () => {
                for await (const _event of wrap(proxied.duplex).converse({ audio: { encoding: "pcm_s16le", sample_rate: 16000 } }, [new Uint8Array(640)])) {
                    // refused
                }
            }).rejects.toThrow("401");

            expect(missed).toEqual([]);
            expect(resources).toBeGreaterThan(25); // the walk reached client.agents and its resources
            expect(reached).toEqual(expect.arrayContaining(["client.auth.tokens"]));
            expect(seen.length).toBe(resources + 3); // one request each, and the three handshakes
            expect(new Set(seen)).toEqual(new Set([`Bearer ${KEY}`]));
        } finally {
            server.closeAllConnections();
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it("lets a subclass change the options it holds, as before, without showing the key", async () => {
        const seen: string[] = [];
        const server = createServer((request, response) => {
            seen.push(`${request.headers.authorization} ${request.headers["x-tenant"]} ${request.headers["x-new"]} ${request.headers["x-old"]}`);
            response.writeHead(200, { "Content-Type": "application/json" }).end("{}");
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address() as net.AddressInfo;
        class Rotating extends FishAudioClient {
            rotate(key: string, tenant: string): void {
                this._options.apiKey = key;
                this._options.headers!["X-Tenant"] = tenant;
                this._options.headers!["X-New"] = "added";
                delete this._options.headers!["X-Old"];
            }
        }
        try {
            const client = new Rotating({ apiKey: "first", baseUrl: `http://127.0.0.1:${port}`, headers: { "X-Tenant": "a", "X-Old": "gone" } });
            client.rotate(KEY, "b");
            await client.user.get_api_credit();
            expect(seen).toEqual([`Bearer ${KEY} b added undefined`]);
            expect(printed(client).some((text) => text.includes(KEY))).toBe(false);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });
});

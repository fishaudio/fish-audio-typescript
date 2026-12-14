import { createServer } from "node:http";
import net from "node:net";
import type WebSocket from "ws";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { FishAudioClient, RealtimeEvents } from "../src/index.js";

const KEY = "sk-fake-printing-0123456789abcdef";
const AUTH = "fake-authorization-header-value";

/**
 * Every object a logger can reach from `start`: its enumerable own properties (what
 * `Object.keys`, spreading and `JSON.stringify` follow), at any depth, and the getters of
 * its classes (the client's resources are created on first read), so that a resource added
 * later is checked without being named here. `strings` collects every string value met.
 */
function reachable(start: object, strings: string[] = []): Map<object, string> {
    const found = new Map<object, string>();
    const visit = (value: unknown, path: string): void => {
        if (typeof value === "string") {
            strings.push(`${path}=${value}`);
            return;
        }
        if (typeof value !== "object" || value === null || found.has(value)) {
            return;
        }
        found.set(value, path);
        const names = new Set<string>(Object.keys(value));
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
                child = (value as Record<string, unknown>)[name];
            } catch {
                continue;
            }
            visit(child, `${path}.${name}`);
        }
    };
    visit(start, "client");
    return found;
}

/**
 * What the PR promises: `console.log` (which is `util.inspect` with default options), `util.inspect`
 * at any depth, `JSON.stringify`, `String()` and template strings. Not `showHidden`.
 */
function printed(value: object): string[] {
    return [inspect(value), inspect(value, { depth: null }), JSON.stringify(value) ?? "", String(value), `${value as string}`];
}

describe("printing the client", () => {
    it("never shows the API key, for the client and every object reachable from it", () => {
        const client = new FishAudioClient({ apiKey: KEY, headers: { Authorization: AUTH, "X-Shown": "yes" } });
        const strings: string[] = [];
        const objects = reachable(client, strings);
        expect(objects.size).toBeGreaterThan(20); // the walk reached the resources and client.agents
        expect([...objects.values()]).toEqual(expect.arrayContaining(["client.auth.tokens", "client.duplex"]));

        const leaks = [...objects].filter(([object]) => printed(object).some((text) => text.includes(KEY) || text.includes(AUTH))).map(([, path]) => path);
        expect(leaks).toEqual([]);
        expect(strings.filter((text) => text.includes(KEY) || text.includes(AUTH))).toEqual([]);
        expect(JSON.stringify(new FishAudioClient({ apiKey: KEY, baseUrl: "https://example.test" }))).toBe('{"baseUrl":"https://example.test"}');
        expect(inspect(client.voices)).toBe("Voices {}");
        // A key in the base URL's query is not shown either.
        expect(inspect(new FishAudioClient({ apiKey: KEY, baseUrl: `https://example.test/v1?key=${KEY}` }), { depth: 0 })).toBe(
            "FishAudioClient { baseUrl: 'https://example.test/v1' }",
        );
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
            const refused = new Promise((resolve) => (connection as unknown as { websocket: WebSocket }).websocket.once("unexpected-response", resolve));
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
            // What the calls gave (pages, responses, streams, errors): printed, none shows the key.
            const results: unknown[] = [];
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
                        .then((result) => results.push(result))
                        .catch((error: Error) => {
                            results.push(error);
                            expect(error.message).not.toMatch(/private member|Illegal invocation/);
                        });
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
                const stream = wrap(proxied.speechToText).convertRealtime({}, [new Uint8Array(640)]);
                results.push(stream);
                for await (const _event of stream) {
                    // refused
                }
            }).rejects.toThrow("401");
            await expect(async () => {
                const call = wrap(proxied.duplex).converse({ audio: { encoding: "pcm_s16le", sample_rate: 16000 } }, [new Uint8Array(640)]);
                results.push(call);
                for await (const _event of call) {
                    // refused
                }
            }).rejects.toThrow("401");

            expect(missed).toEqual([]);
            const shown = results.filter((result) => typeof result === "object" && result !== null).flatMap((result) => printed(result as object));
            expect(results.map((result) => (result as object)?.constructor?.name)).toEqual(expect.arrayContaining(["RealtimeSTTStream", "DuplexStream"]));
            expect(shown.filter((text) => text.includes(KEY))).toEqual([]);
            expect(resources).toBeGreaterThan(25); // the walk reached client.agents and its resources
            expect(reached).toEqual(expect.arrayContaining(["client.auth.tokens"]));
            expect(seen.length).toBe(resources + 3); // one request each, and the three handshakes
            expect(new Set(seen)).toEqual(new Set([`Bearer ${KEY}`]));
        } finally {
            server.closeAllConnections();
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });
});

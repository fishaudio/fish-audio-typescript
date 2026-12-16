import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type WebSocket from "ws";
import { format, inspect } from "node:util";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { FishAudioClient, FishAudioConnectionError, FishAudioTimeoutError, RealtimeEvents, UnauthorizedError } from "../src/index.js";

const KEY = "sk-fish-LEAKTEST0123456789";
const CALL_KEY = "ek-fish-LEAKTOKEN0123456789";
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

function printed(value: unknown): string[] {
    const shown = [
        inspect(value),
        inspect(value, { depth: Infinity }),
        inspect(value, { depth: Infinity, showHidden: true }),
        format("%o", value),
        format("%O", value),
        String(value),
        `${value}`,
    ];
    try {
        shown.push(JSON.stringify(value) ?? "");
    } catch {
        // A circular object cannot be serialized.
    }
    return shown;
}

function leaks(text: string): boolean {
    return text.includes(KEY) || text.includes(CALL_KEY) || text.includes(AUTH);
}

async function failure(request: Promise<unknown>): Promise<Error> {
    try {
        await request;
    } catch (error) {
        if (error instanceof Error) return error;
        throw error;
    }
    throw new Error("the request did not fail");
}

function checkError(error: Error): void {
    const shown = [error, error.stack, error.cause, ...Object.values(error)].flatMap(printed);
    expect(shown.filter(leaks)).toEqual([]);
}

async function listen(server: Server): Promise<string> {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    onTestFinished(async () => {
        if (!server.listening) return;
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("printing the client", () => {
    afterEach(() => vi.unstubAllEnvs());

    it.each([
        ["direct key", { apiKey: KEY }],
        ["supplier", { apiKey: () => KEY }],
        ["environment", {}],
        ["Authorization header", { apiKey: KEY, headers: { Authorization: AUTH, "X-Shown": "yes" } }],
    ] as const)("never shows credentials on reachable objects (%s)", (source, options) => {
        if (source === "environment") vi.stubEnv("FISH_API_KEY", KEY);
        const client = new FishAudioClient(options);
        const strings: string[] = [];
        const objects = reachable(client, strings);
        expect(objects.size).toBeGreaterThan(20); // the walk reached the resources and client.agents
        expect([...objects.values()]).toEqual(expect.arrayContaining(["client.auth.tokens", "client.duplex"]));

        const paths = [...objects].filter(([object]) => printed(object).some(leaks)).map(([, path]) => path);
        expect(paths).toEqual([]);
        expect(strings.filter(leaks)).toEqual([]);
    });

    it("prints only the destination for clients", () => {
        const client = new FishAudioClient({ apiKey: KEY });
        const duplex = new FishAudioClient({ apiKey: KEY, baseUrl: "https://example.test" }).duplex;
        expect(inspect(duplex)).toBe("DuplexClient { baseUrl: 'https://example.test' }");
        // No toJSON on the duplex client: its options are not listed, so JSON shows nothing.
        expect(JSON.stringify(duplex)).toBe("{}");
        expect(JSON.stringify(new FishAudioClient({ apiKey: KEY, baseUrl: "https://example.test" }))).toBe('{"baseUrl":"https://example.test"}');
        expect(inspect(client.voices)).toBe("Voices {}");
        // A key in the base URL's query is not shown either.
        expect(inspect(new FishAudioClient({ apiKey: KEY, baseUrl: `https://example.test/v1?key=${KEY}` }), { depth: 0 })).toBe(
            "FishAudioClient { baseUrl: 'https://example.test/v1' }",
        );
    });

    it("sends FISH_API_KEY on HTTP and realtime without adding it to the caller's options", async () => {
        const seen: (string | undefined)[] = [];
        const server = createServer((request, response) => {
            seen.push(request.headers.authorization);
            response.end("{}");
        });
        server.on("upgrade", (request, socket) => {
            seen.push(request.headers.authorization);
            socket.end("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
        });
        const baseUrl = await listen(server);
        const options = { baseUrl };
        vi.stubEnv("FISH_API_KEY", KEY);
        const client = new FishAudioClient(options);
        vi.unstubAllEnvs();
        await client.voices.get("voice");
        const connection = await client.textToSpeech.convertRealtime({ text: "" }, []);
        connection.on(RealtimeEvents.ERROR, () => {});
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
        expect(seen).toEqual([`Bearer ${KEY}`, `Bearer ${KEY}`]);
        expect(options).not.toHaveProperty("apiKey");
        expect(options).toStrictEqual({ baseUrl });
        expect(printed(options).filter(leaks)).toEqual([]);
    });
});

describe.each(["client", "per-call"])("printing with a %s key", (source) => {
    const key = source === "client" ? KEY : CALL_KEY;
    const options = source === "client" ? {} : { headers: { Authorization: `Bearer ${key}` } };

    it("hides credentials on HTTP 401, connection failure and timeout errors", async () => {
        const seen: (string | undefined)[] = [];
        const server = createServer((request, response) => {
            seen.push(request.headers.authorization);
            if (request.url === "/refused") response.writeHead(401).end('{"message":"Invalid token"}');
        });
        const baseUrl = await listen(server);
        const client = new FishAudioClient({ apiKey: KEY, baseUrl, maxRetries: 0 });
        const offline = new FishAudioClient({ apiKey: KEY, baseUrl: "http://127.0.0.1:1", maxRetries: 0 });
        const call = source === "client" ? {} : { apiKey: CALL_KEY };
        const refused = await failure(client.request("GET", "/refused", {}, call));
        expect(refused).toBeInstanceOf(UnauthorizedError);
        checkError(refused);
        const connection = await failure(offline.request("GET", "/", {}, call));
        expect(connection).toBeInstanceOf(FishAudioConnectionError);
        checkError(connection);
        const timeout = await failure(client.request("GET", "/timeout", {}, { ...call, timeoutInSeconds: 0.2 }));
        expect(timeout).toBeInstanceOf(FishAudioTimeoutError);
        checkError(timeout);

        // Node's fetch blocks port 1 before connecting. Also try a real TCP refusal.
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
        const closed = await failure(client.request("GET", "/", {}, call));
        expect(closed).toBeInstanceOf(FishAudioConnectionError);
        checkError(closed);
        expect(seen).toEqual([`Bearer ${key}`, `Bearer ${key}`]);
    });

    it.each(["TTS", "STT", "duplex"])("hides credentials on %s while connecting, refused and closed", async (kind) => {
        const server = createServer();
        const client = new FishAudioClient({ apiKey: KEY, baseUrl: await listen(server) });
        const upgrade = once(server, "upgrade");
        const body = '{"status":401,"message":"Invalid token"}';
        const head = `HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n`;
        if (kind === "TTS") {
            const connection = await client.textToSpeech.convertRealtime({ text: "" }, ["Hi."], "s3-pro", options);
            const errors: Error[] = [];
            const closed = new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
            connection.on(RealtimeEvents.ERROR, (error) => errors.push(error));
            const [request, peer] = await upgrade;
            const opening = printed(connection);
            const { websocket } = connection as unknown as { websocket: WebSocket };
            const refused = once(websocket, "unexpected-response");
            // Print while the refusal still holds the handshake request.
            peer.write(head + body.slice(0, 10));
            await refused;
            const reading = printed(connection);
            peer.end(body.slice(10));
            await closed;
            const ended = printed(connection);
            connection.close();
            expect(request.headers.authorization).toBe(`Bearer ${key}`);
            expect(errors).toHaveLength(1);
            expect(errors[0]).toBeInstanceOf(UnauthorizedError);
            checkError(errors[0]!);
            const phases = { opening, reading, ended, closed: printed(connection) };
            const exposed = Object.entries(phases).filter(([, texts]) => texts.some(leaks));
            expect(exposed.map(([phase]) => phase)).toEqual([]);
            expect(inspect(connection)).toBe("RealtimeConnection { streaming: false }");
        } else {
            const stream =
                kind === "STT"
                    ? client.speechToText.convertRealtime({}, [], options)
                    : client.duplex.converse({ audio: { encoding: "pcm_s16le", sample_rate: 16000 } }, [], options);
            const pending = failure(stream.next());
            const [request, peer] = await upgrade;
            const opening = printed(stream);
            peer.end(head + body);
            const error = await pending;
            const ended = printed(stream);
            await stream.close();
            expect(request.headers.authorization).toBe(`Bearer ${key}`);
            expect(error).toBeInstanceOf(UnauthorizedError);
            checkError(error);
            expect([...opening, ...ended, ...printed(stream)].filter(leaks)).toEqual([]);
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
        const { port } = server.address() as AddressInfo;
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
            expect(shown.filter(leaks)).toEqual([]);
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

describe("constructor", () => {
    it("reads a given apiKey three times and does not copy a non-listed one", async () => {
        let reads = 0;
        const options = {
            get apiKey() {
                reads += 1;
                return KEY;
            },
        };
        new FishAudioClient(options);
        // handleRejectionsLater, the key itself, and the copy of the options.
        expect(reads).toBe(3);
        const hidden = Object.defineProperty({ headers: { Authorization: AUTH } }, "apiKey", { value: KEY, writable: true });
        const seen: string[] = [];
        const original = globalThis.fetch;
        globalThis.fetch = (async (_url: unknown, init: { headers: Record<string, string> }) => {
            seen.push(new Headers(init.headers).get("authorization") ?? "");
            return new Response("{}", { headers: { "content-type": "application/json" } });
        }) as typeof fetch;
        try {
            await new FishAudioClient(hidden as never).request("GET", "/v1/x");
        } finally {
            globalThis.fetch = original;
        }
        // 0.16.0 sent the caller's Authorization header here: the non-listed key was not copied.
        expect(seen).toEqual([AUTH]);
    });
});

describe("constructor with a promise getter", () => {
    it("leaves no unhandled rejection from a read it does not keep", async () => {
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown): void => {
            unhandled.push(reason);
        };
        process.on("unhandledRejection", onUnhandled);
        try {
            new FishAudioClient({
                baseUrl: "http://127.0.0.1:1",
                get apiKey() {
                    const rejected = Promise.reject(new Error("vault offline"));
                    return rejected;
                },
            });
            await new Promise((resolve) => setTimeout(resolve, 50));
        } finally {
            process.off("unhandledRejection", onUnhandled);
        }
        expect(unhandled).toEqual([]);
    });
});

describe("constructor with a key the spread does not copy", () => {
    it("still sends a non-listed or inherited key, as 0.16.0 did", async () => {
        const seen: string[] = [];
        const original = globalThis.fetch;
        globalThis.fetch = (async (_url: unknown, init: { headers: Record<string, string> }) => {
            seen.push(new Headers(init.headers).get("authorization") ?? "");
            return new Response("{}", { headers: { "content-type": "application/json" } });
        }) as typeof fetch;
        try {
            await new FishAudioClient(Object.defineProperty({}, "apiKey", { value: KEY, writable: true }) as never).request("GET", "/v1/x");
            await new FishAudioClient(Object.create({ apiKey: KEY }) as never).request("GET", "/v1/x");
        } finally {
            globalThis.fetch = original;
        }
        expect(seen).toEqual([`Bearer ${KEY}`, `Bearer ${KEY}`]);
    });
});

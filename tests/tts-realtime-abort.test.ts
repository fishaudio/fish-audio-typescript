/// <reference types="node" />
import { encode } from "@msgpack/msgpack";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { FishAudioClient, RealtimeEvents, type RealtimeConnection } from "../src/index.js";
import { startRealtimeServer, type FakeConnection, type FakeServer } from "./realtimeServer.js";

const servers: FakeServer[] = [];

afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function serve(handler: (connection: FakeConnection) => void | Promise<void>): Promise<FakeServer> {
    const server = await startRealtimeServer(handler);
    servers.push(server);
    return server;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The events of a connection in order, the ERROR values, and the audio after the abort. */
function watch(connection: RealtimeConnection) {
    const seen = { events: [] as string[], errors: [] as unknown[], audio: 0 };
    const closed = new Promise<void>((resolve) => {
        connection.on(RealtimeEvents.AUDIO_CHUNK, () => {
            seen.audio++;
            seen.events.push("audio");
        });
        connection.on(RealtimeEvents.ERROR, (error) => {
            seen.events.push("error");
            seen.errors.push(error);
        });
        connection.on(RealtimeEvents.CLOSE, () => {
            seen.events.push("close");
            resolve();
        });
    });
    return { seen, closed };
}

describe("abortSignal on realtime text to speech", () => {
    it("rejects with the signal's reason, calls no supplier and connects nowhere when already aborted", async () => {
        const server = await serve(() => {});
        let keyCalls = 0;
        const client = new FishAudioClient({
            apiKey: () => {
                keyCalls++;
                return "test-key";
            },
            baseUrl: server.url,
        });
        const controller = new AbortController();
        const reason = new Error("caller hung up");
        controller.abort(reason);

        const failure = await client.textToSpeech
            .convertRealtime({ text: "" }, ["Hello."], "s3-pro", { abortSignal: controller.signal })
            .then(() => "resolved", (error: unknown) => error);

        expect(failure).toBe(reason);
        expect(keyCalls).toBe(0);
        await sleep(50);
        expect(server.connections).toHaveLength(0);
    });

    it("rejects at once with the signal's reason while the key function has not answered, and connects nowhere, also when another listener stops the event", async () => {
        const server = await serve(() => {});
        const client = new FishAudioClient({ apiKey: () => new Promise<string>(() => {}), baseUrl: server.url });
        const controller = new AbortController();
        // Another listener of the same signal stops the event; the SDK still sees the abort.
        controller.signal.addEventListener("abort", (event) => event.stopImmediatePropagation());
        setTimeout(() => controller.abort(), 50);

        const failure = await client.textToSpeech
            .convertRealtime({ text: "" }, ["Hello."], "s3-pro", { abortSignal: controller.signal })
            .then(() => "resolved", (error: unknown) => error);

        expect(failure).toBeInstanceOf(DOMException);
        expect((failure as DOMException).name).toBe("AbortError");
        expect(server.connections).toHaveLength(0);
    });

    it("ends with ERROR (the reason) and CLOSE, and drops the socket, when aborted during the handshake", async () => {
        let dropped!: () => void;
        let accepted!: () => void;
        const socketClosed = new Promise<void>((resolve) => (dropped = resolve));
        const socketAccepted = new Promise<void>((resolve) => (accepted = resolve));
        const silent = net.createServer((socket) => {
            accepted();
            socket.resume();
            socket.on("error", () => {});
            socket.once("close", dropped);
        });
        await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
        const { port } = silent.address() as net.AddressInfo;
        try {
            const controller = new AbortController();
            const client = new FishAudioClient({ apiKey: "test-key", baseUrl: `http://127.0.0.1:${port}` });
            const connection = await client.textToSpeech.convertRealtime({ text: "" }, ["Hello."], "s3-pro", {
                abortSignal: controller.signal,
            });
            const { seen, closed } = watch(connection);
            await socketAccepted;
            const reason = new Error("page closed");
            controller.abort(reason);
            await closed;
            await sleep(50);

            expect(seen.events).toEqual(["error", "close"]);
            expect(seen.errors[0]).toBe(reason);
            await socketClosed;
        } finally {
            await new Promise<void>((resolve) => silent.close(() => resolve()));
        }
    });

    it("stops a running stream: ERROR (the reason), CLOSE, no audio after it, and the server sees the connection end", async () => {
        const controller = new AbortController();
        let serverConnection!: FakeConnection;
        const server = await serve(async (connection) => {
            serverConnection = connection;
            await connection.next();
            // Audio keeps coming until the client goes away.
            const timer = setInterval(() => {
                if (connection.socket.readyState === connection.socket.OPEN) {
                    connection.socket.send(encode({ event: "audio", audio: new Uint8Array(32) }));
                }
            }, 5);
            await connection.closed;
            clearInterval(timer);
        });
        const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
        const connection = await client.textToSpeech.convertRealtime(
            { text: "" },
            (async function* () {
                yield "Hello.";
                await new Promise(() => {});
            })(),
            "s3-pro",
            { abortSignal: controller.signal },
        );
        const { seen, closed } = watch(connection);
        await new Promise<void>((resolve) => connection.on(RealtimeEvents.AUDIO_CHUNK, () => resolve()));

        controller.abort();
        await closed;
        const audioAtClose = seen.audio;
        await sleep(100);

        expect(seen.events.slice(-2)).toEqual(["error", "close"]);
        expect((seen.errors[0] as DOMException).name).toBe("AbortError");
        expect(seen.audio).toBe(audioAtClose);
        expect(seen.events.filter((event) => event === "close")).toHaveLength(1);
        await serverConnection.closed;
    });

    it("reports an abort made while the connection is handed over to listeners attached right after await", async () => {
        const server = await serve(() => {});
        const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
        const controller = new AbortController();

        const pending = client.textToSpeech.convertRealtime({ text: "" }, ["Hello."], "s3-pro", {
            abortSignal: controller.signal,
        });
        // Runs before the caller's `await` resumes: no listener is attached yet.
        void pending.then(() => controller.abort("hung up"));
        const connection = await pending;
        const { seen, closed } = watch(connection);
        await closed;

        expect(seen.events).toEqual(["error", "close"]);
        expect((seen.errors[0] as Error).cause).toBe("hung up");
    });

    it("closes a connection that waits for its next stream without events", async () => {
        const controller = new AbortController();
        let serverConnection!: FakeConnection;
        const server = await serve(async (connection) => {
            serverConnection = connection;
            await connection.next();
            connection.socket.send(encode({ event: "finish", reason: "stop" }));
        });
        const client = new FishAudioClient({ apiKey: "test-key", baseUrl: server.url });
        const connection = await client.textToSpeech.convertRealtime({ text: "" }, ["Hello."], "s3-pro", {
            abortSignal: controller.signal,
        });
        const { seen, closed } = watch(connection);
        await closed;

        controller.abort();
        await serverConnection.closed;
        await sleep(50);

        expect(seen.events).toEqual(["close"]);
    });
});

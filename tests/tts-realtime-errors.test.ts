/// <reference types="node" />
import { encode } from "@msgpack/msgpack";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
    FishAudioClient,
    FishAudioError,
    RealtimeEvents,
    RealtimeTTSError,
    UnauthorizedError,
    type RealtimeConnection,
} from "../src/index.js";
import { startRealtimeServer, type FakeConnection, type FakeServer } from "./realtimeServer.js";

const servers: FakeServer[] = [];

afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function serve(
    handler: (connection: FakeConnection) => void | Promise<void>,
    options?: { refuse?: { status: number; body?: string } },
): Promise<FakeServer> {
    const server = await startRealtimeServer(handler, options);
    servers.push(server);
    return server;
}

function client(baseUrl: string): FishAudioClient {
    return new FishAudioClient({ apiKey: "test-key", baseUrl });
}

/** The ERROR events of a realtime TTS stream, once its CLOSE has arrived. */
async function errorsOf(connection: RealtimeConnection): Promise<{ errors: Error[]; events: string[] }> {
    const errors: Error[] = [];
    const events: string[] = [];
    await new Promise<void>((resolve) => {
        connection.on(RealtimeEvents.ERROR, (error) => {
            events.push("error");
            errors.push(error);
        });
        connection.on(RealtimeEvents.CLOSE, () => {
            events.push("close");
            resolve();
        });
    });
    // Long enough for a second ERROR or CLOSE that should not come.
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { errors, events };
}

async function ttsError(baseUrl: string): Promise<Error> {
    const connection = await client(baseUrl).textToSpeech.convertRealtime({ text: "" }, ["Hello."]);
    const { errors, events } = await errorsOf(connection);
    expect(events).toEqual(["error", "close"]);
    return errors[0]!;
}

async function sttError(baseUrl: string): Promise<FishAudioError> {
    try {
        for await (const _event of client(baseUrl).speechToText.convertRealtime({}, [new Uint8Array(1280)])) {
            // No events are expected.
        }
    } catch (error) {
        return error as FishAudioError;
    }
    throw new Error("the handshake was not refused");
}

describe("a refused realtime text-to-speech handshake", () => {
    it("emits UnauthorizedError for 401, with the API's reason, status, body and trace id", async () => {
        const server = await serve(() => {}, {
            refuse: { status: 401, body: '{"status":401,"message":"Invalid Token"}' },
        });

        const error = await ttsError(server.url);

        expect(error).toBeInstanceOf(UnauthorizedError);
        expect(error).toBeInstanceOf(FishAudioError);
        const refused = error as UnauthorizedError;
        expect(refused.name).toBe("UnauthorizedError");
        expect(refused.message).toBe("HTTP 401: Invalid Token");
        expect(refused.statusCode).toBe(401);
        expect(refused.body).toEqual({ status: 401, message: "Invalid Token" });
        expect(refused.rawResponse?.status).toBe(401);
        expect(refused.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-123");
        expect(refused.rawResponse?.headers.get("x-fish-error-code")).toBe("invalid_api_key");
    });

    // One mapping for both realtime clients: the same refusal gives the same error.
    it.each([400, 401, 402, 403, 404, 422, 429, 500, 503])(
        "maps %i exactly as realtime speech-to-text does",
        async (status) => {
            const body = JSON.stringify({ status, message: `reason ${status}` });
            const server = await serve(() => {}, { refuse: { status, body } });

            const tts = (await ttsError(server.url)) as FishAudioError;
            const stt = await sttError(server.url);

            expect(tts.constructor).toBe(stt.constructor);
            expect(tts.name).toBe(stt.name);
            expect(tts.message).toBe(stt.message);
            expect(tts.message).toBe(`HTTP ${status}: reason ${status}`);
            expect(tts.statusCode).toBe(status);
            expect(tts.body).toEqual(stt.body);
            expect(tts.rawResponse?.status).toBe(stt.rawResponse?.status);
            expect(tts.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-123");
        },
    );

    it("emits CLOSE alone when the caller closes while the refusal is being read", async () => {
        const server = await serve(() => {}, { refuse: { status: 401, body: '{"message":"Invalid Token"}' } });
        const connection = await client(server.url).textToSpeech.convertRealtime({ text: "" }, ["Hello."]);
        connection.close();

        const { events } = await errorsOf(connection);
        expect(events).toEqual(["close"]);
    });

    it("emits CLOSE alone when the caller closes after the refusal's headers, while its body is still coming", async () => {
        // Sends the refusal's status and headers at once, and its body never.
        const holding = net.createServer((socket) => {
            socket.once("data", () =>
                socket.write(
                    "HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: 40\r\n\r\n",
                ),
            );
            socket.on("error", () => {});
        });
        await new Promise<void>((resolve) => holding.listen(0, "127.0.0.1", resolve));
        const { port } = holding.address() as net.AddressInfo;
        try {
            const connection = await client(`http://127.0.0.1:${port}`).textToSpeech.convertRealtime(
                { text: "" },
                ["Hello."],
            );
            const result = errorsOf(connection);
            await new Promise((resolve) => setTimeout(resolve, 200));
            connection.close();

            const { events } = await result;
            // The refusal read ends without its body (up to one second): nothing may follow CLOSE.
            await new Promise((resolve) => setTimeout(resolve, 1100));
            expect(events).toEqual(["close"]);
        } finally {
            await new Promise<void>((resolve) => holding.close(() => resolve()));
        }
    });
});

describe("a failed realtime text-to-speech stream", () => {
    it("emits RealtimeTTSError for the server's error message, with its text and the handshake's trace id", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            connection.socket.send(encode({ event: "error", error: "Reference not found" }));
        });

        const error = await ttsError(server.url);

        expect(error).toBeInstanceOf(RealtimeTTSError);
        expect(error).toBeInstanceOf(FishAudioError);
        const failed = error as RealtimeTTSError;
        expect(failed.name).toBe("RealtimeTTSError");
        expect(failed.message).toBe("Reference not found");
        expect(failed.statusCode).toBeUndefined();
        expect(failed.closeCode).toBeUndefined();
        expect(failed.rawResponse?.status).toBe(101);
        expect(failed.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-123");
    });

    it("emits RealtimeTTSError for a finish with reason error", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            connection.socket.send(encode({ event: "finish", reason: "error", message: "Synthesis failed" }));
        });

        const error = await ttsError(server.url);

        expect(error).toBeInstanceOf(RealtimeTTSError);
        expect(error.message).toBe("Synthesis failed");
    });

    it("emits RealtimeTTSError with the close code when the connection closes before the stream finished", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            connection.socket.close(1011, "internal");
        });

        const error = await ttsError(server.url);

        expect(error).toBeInstanceOf(RealtimeTTSError);
        expect(error.message).toBe("WebSocket closed before the stream finished (code 1011)");
        expect((error as RealtimeTTSError).closeCode).toBe(1011);
        expect((error as RealtimeTTSError).rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-123");
    });

    it("emits RealtimeTTSError for a frame that cannot be decoded, with the decoder's error as cause", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            connection.socket.send(Buffer.from([0xc1]));
        });

        const error = await ttsError(server.url);

        expect(error).toBeInstanceOf(RealtimeTTSError);
        expect((error as RealtimeTTSError).cause).toBeInstanceOf(Error);
        expect(error.message).toBe(((error as RealtimeTTSError).cause as Error).message);
    });

    it("emits RealtimeTTSError for a refused connection, with the socket's message and its error as cause", async () => {
        const closed = net.createServer();
        await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
        const { port } = closed.address() as net.AddressInfo;
        await new Promise<void>((resolve) => closed.close(() => resolve()));

        const error = await ttsError(`http://127.0.0.1:${port}`);

        expect(error).toBeInstanceOf(RealtimeTTSError);
        const cause = (error as RealtimeTTSError).cause as NodeJS.ErrnoException;
        expect(cause.code).toBe("ECONNREFUSED");
        // The message is the one the socket error had before.
        expect(error.message).toBe(cause.message);
        expect((error as RealtimeTTSError).rawResponse).toBeUndefined();
    });

    it("keeps the socket error's code, errno, syscall, address and port readable on the error, as before", async () => {
        const closed = net.createServer();
        await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
        const { port } = closed.address() as net.AddressInfo;
        await new Promise<void>((resolve) => closed.close(() => resolve()));

        const error = (await ttsError(`http://127.0.0.1:${port}`)) as RealtimeTTSError;
        const cause = error.cause as NodeJS.ErrnoException & { address?: string; port?: number };

        // A check written for 0.6.0, `error.code === "ECONNREFUSED"`, still matches.
        expect(error.code).toBe("ECONNREFUSED");
        expect(cause.code).toBe("ECONNREFUSED");
        expect(error.errno).toBe(cause.errno);
        expect(error.syscall).toBe("connect");
        expect(error.address).toBe("127.0.0.1");
        expect(error.port).toBe(port);
    });

    it("has no socket fields on a failure that is not a socket error", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            connection.socket.send(encode({ event: "error", error: "Reference not found" }));
        });

        const error = (await ttsError(server.url)) as RealtimeTTSError;

        expect("code" in error).toBe(false);
        expect("errno" in error).toBe(false);
        expect("syscall" in error).toBe(false);
    });

    it("still passes a text source's own error on as it is", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
        });
        const own = new Error("source failed");
        async function* source(): AsyncGenerator<string> {
            yield "Hello.";
            throw own;
        }
        const connection = await client(server.url).textToSpeech.convertRealtime({ text: "" }, source());

        const { errors } = await errorsOf(connection);
        expect(errors).toEqual([own]);
        expect(errors[0]).toBe(own);
    });
});

/// <reference types="node" />
import { decode, encode } from "@msgpack/msgpack";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
    BadRequestError,
    FishAudioClient,
    APIError,
    FishAudioError,
    ForbiddenError,
    NotFoundError,
    PaymentRequiredError,
    RealtimeEvents,
    RealtimeTTSError,
    ServerError,
    TooEarlyError,
    TooManyRequestsError,
    UnauthorizedError,
    UnprocessableEntityError,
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

async function sttError(baseUrl: string, options?: { timeoutInSeconds: number }): Promise<FishAudioError> {
    try {
        for await (const _event of client(baseUrl).speechToText.convertRealtime({}, [new Uint8Array(1280)], options)) {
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
        expect(refused.traceId).toBe("trace-123");
        expect(refused.errorCode).toBe("invalid_api_key");
    });

    it("does not give the API key as the trace id or the code, on both clients", async () => {
        const body = '{"reason":"trace-123"}';
        for (const refuse of [{ status: 403, body }, undefined]) {
            const server = await serve((connection) => connection.socket.terminate(), refuse ? { refuse } : undefined);
            for (const apiKey of ["trace-123", "invalid_api_key"]) {
                const fish = new FishAudioClient({ apiKey, baseUrl: server.url });
                const tts = (await errorsOf(await fish.textToSpeech.convertRealtime({ text: "" }, ["Hello."]))).errors[0] as FishAudioError;
                const stt = await (async () => {
                    for await (const _event of fish.speechToText.convertRealtime({}, [new Uint8Array(1280)])) {
                        // No events are expected.
                    }
                })().catch((error: unknown) => error as FishAudioError);
                for (const error of [tts, stt as FishAudioError]) {
                    expect(error).toBeInstanceOf(FishAudioError);
                    expect(error.traceId).toBe(apiKey === "trace-123" ? undefined : error.rawResponse?.headers.get("x-fish-trace-id") ?? undefined);
                    expect(error.errorCode).not.toBe(apiKey);
                }
            }
        }
    });

    // One mapping for HTTP requests and both realtime clients: the class of the
    // status, whichever way the API was called.
    it.each([
        [400, BadRequestError],
        [401, UnauthorizedError],
        [402, PaymentRequiredError],
        [403, ForbiddenError],
        [404, NotFoundError],
        [418, APIError],
        [422, UnprocessableEntityError],
        [425, TooEarlyError],
        [429, TooManyRequestsError],
        [500, ServerError],
        [503, ServerError],
    ])(
        "maps %i to its class, exactly as realtime speech-to-text does",
        async (status, errorClass) => {
            const body = JSON.stringify({ status, message: `reason ${status}` });
            const server = await serve(() => {}, { refuse: { status, body } });

            const tts = (await ttsError(server.url)) as FishAudioError;
            const stt = await sttError(server.url);

            expect(tts.constructor).toBe(errorClass);
            expect(stt.constructor).toBe(errorClass);
            expect(tts.name).toBe(stt.name);
            expect(tts.message).toBe(stt.message);
            expect(tts.message).toBe(`HTTP ${status}: reason ${status}`);
            expect(tts.statusCode).toBe(status);
            expect(tts.body).toEqual(stt.body);
            expect(tts.rawResponse?.status).toBe(stt.rawResponse?.status);
            expect(tts.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-123");
        },
    );

    it("emits CLOSE alone when the caller closes before the server answers", async () => {
        const server = await serve(() => {}, { refuse: { status: 401, body: '{"message":"Invalid Token"}' } });
        const connection = await client(server.url).textToSpeech.convertRealtime({ text: "" }, ["Hello."]);
        connection.close();

        const { events } = await errorsOf(connection);
        expect(events).toEqual(["close"]);
    });

    it("emits CLOSE alone when the caller closes while a refusal's body is coming, and nothing after it", async () => {
        // Sends the refusal's status and headers at once, and its body never.
        const holding = await holdingRefusal();
        const uncaught: unknown[] = [];
        const onUncaught = (error: unknown) => uncaught.push(error);
        const listeners = process.listeners("uncaughtException");
        process.removeAllListeners("uncaughtException");
        process.on("uncaughtException", onUncaught);
        try {
            const connection = await client(holding.url).textToSpeech.convertRealtime({ text: "" }, ["Hello."]);
            const events: string[] = [];
            const onError = () => events.push("error");
            connection.on(RealtimeEvents.ERROR, onError);
            connection.on(RealtimeEvents.CLOSE, () => events.push("close"));
            await new Promise((resolve) => setTimeout(resolve, 200));
            // A caller that stops and cleans up its listeners, as 0.6.0 allowed.
            connection.close();
            connection.off(RealtimeEvents.ERROR, onError);

            // Wait out the SDK's one-second wait for the body.
            await new Promise((resolve) => setTimeout(resolve, 1300));
            expect(events).toEqual(["close"]);
            expect(uncaught).toEqual([]);
        } finally {
            process.off("uncaughtException", onUncaught);
            for (const listener of listeners) process.on("uncaughtException", listener);
            await holding.close();
        }
    });

    it("reports a refusal once, with what was read, when the connection is reset while its body is coming", async () => {
        const partial = '{"status":401,"mess';
        const resetting = net.createServer((socket) => {
            socket.once("data", () => {
                socket.write(
                    "HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: 40\r\n" +
                        "x-fish-trace-id: trace-123\r\n\r\n" +
                        partial,
                );
                setTimeout(() => socket.resetAndDestroy(), 100);
            });
            socket.on("error", () => {});
        });
        await new Promise<void>((resolve) => resetting.listen(0, "127.0.0.1", resolve));
        const { port } = resetting.address() as net.AddressInfo;
        try {
            const connection = await client(`http://127.0.0.1:${port}`).textToSpeech.convertRealtime(
                { text: "" },
                ["Hello."],
            );
            const { errors, events } = await errorsOf(connection);

            expect(events).toEqual(["error", "close"]);
            expect(errors[0]).toBeInstanceOf(UnauthorizedError);
            const refused = errors[0] as UnauthorizedError;
            // The body did not arrive whole: the message is the status phrase, `body` what arrived.
            expect(refused.message).toBe("HTTP 401: Unauthorized");
            expect(refused.body).toBe(partial);
            expect(refused.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-123");
        } finally {
            await new Promise<void>((resolve) => resetting.close(() => resolve()));
        }
    });

    it("throws a refusal that has no ERROR listener as an uncaught exception, not an unhandled rejection, and still emits CLOSE", async () => {
        const server = await serve(() => {}, { refuse: { status: 401, body: '{"message":"Invalid Token"}' } });
        const uncaught: unknown[] = [];
        const rejected: unknown[] = [];
        const onUncaught = (error: unknown) => uncaught.push(error);
        const onRejected = (error: unknown) => rejected.push(error);
        const uncaughtListeners = process.listeners("uncaughtException");
        const rejectionListeners = process.listeners("unhandledRejection");
        process.removeAllListeners("uncaughtException");
        process.removeAllListeners("unhandledRejection");
        process.on("uncaughtException", onUncaught);
        process.on("unhandledRejection", onRejected);
        try {
            const connection = await client(server.url).textToSpeech.convertRealtime({ text: "" }, ["Hello."]);
            await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
            await new Promise((resolve) => setTimeout(resolve, 50));

            expect(rejected).toEqual([]);
            expect(uncaught).toHaveLength(1);
            expect(uncaught[0]).toBeInstanceOf(UnauthorizedError);
        } finally {
            process.off("uncaughtException", onUncaught);
            process.off("unhandledRejection", onRejected);
            for (const listener of uncaughtListeners) process.on("uncaughtException", listener);
            for (const listener of rejectionListeners) process.on("unhandledRejection", listener);
        }
    });
});

describe("a realtime text-to-speech connection that does not open", () => {
    // A proxy that accepts the connection and never answers the upgrade.
    it("emits RealtimeTTSError at the limit, then CLOSE, and drops the socket", async () => {
        let dropped!: () => void;
        const socketClosed = new Promise<void>((resolve) => (dropped = resolve));
        const silent = net.createServer((socket) => {
            socket.resume();
            socket.on("error", () => {});
            socket.once("close", dropped);
        });
        await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
        const { port } = silent.address() as net.AddressInfo;
        try {
            const connection = await client(`http://127.0.0.1:${port}`).textToSpeech.convertRealtime(
                { text: "" },
                ["Hello."],
                "s3-pro",
                { timeoutInSeconds: 0.2 },
            );

            const { errors, events } = await errorsOf(connection);

            expect(events).toEqual(["error", "close"]);
            expect(errors[0]).toBeInstanceOf(RealtimeTTSError);
            expect(errors[0]!.message).toBe("The realtime connection timed out: it did not open within 0.2 s.");
            await socketClosed;
        } finally {
            await new Promise<void>((resolve) => silent.close(() => resolve()));
        }
    });

    // An API key fetched from the caller's secret service that never answers.
    it("rejects with RealtimeTTSError at the limit while the key function has not answered, and connects nowhere", async () => {
        const server = await serve(() => {});
        const hanging = new FishAudioClient({ apiKey: () => new Promise<string>(() => {}), baseUrl: server.url });

        const failure = await hanging.textToSpeech
            .convertRealtime({ text: "" }, ["Hello."], "s3-pro", { timeoutInSeconds: 0.2 })
            .then(() => "resolved", (error: unknown) => error);

        expect(failure).toBeInstanceOf(RealtimeTTSError);
        expect((failure as Error).message).toBe("The realtime connection timed out: it did not open within 0.2 s.");
        expect(server.connections).toHaveLength(0);
    });

    it("ignores a key that answers after the limit: no connection, no unhandled rejection", async () => {
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);
        process.on("unhandledRejection", onUnhandled);
        try {
            const server = await serve(() => {});
            const late = new FishAudioClient({
                apiKey: () => new Promise<string>((resolve) => setTimeout(() => resolve("test-key"), 300)),
                baseUrl: server.url,
            });

            const failure = await late.textToSpeech
                .convertRealtime({ text: "" }, ["Hello."], "s3-pro", { timeoutInSeconds: 0.1 })
                .then(() => "resolved", (error: unknown) => error);
            await new Promise((resolve) => setTimeout(resolve, 400));

            expect(failure).toBeInstanceOf(RealtimeTTSError);
            expect(server.connections).toHaveLength(0);
            expect(unhandled).toEqual([]);
        } finally {
            process.off("unhandledRejection", onUnhandled);
        }
    });

    it("does not limit a stream whose connection opened in time", async () => {
        const server = await serve(async (connection) => {
            await connection.next();
            await new Promise((resolve) => setTimeout(resolve, 400));
            connection.socket.send(encode({ event: "finish", reason: "stop" }));
        });
        const connection = await client(server.url).textToSpeech.convertRealtime({ text: "" }, ["Hello."], "s3-pro", {
            timeoutInSeconds: 0.2,
        });

        const { events } = await errorsOf(connection);
        connection.close();

        expect(events).toEqual(["close"]);
    });

    it("reports a refusal, not the limit, when the limit passes while the refusal's body is coming", async () => {
        const holding = await holdingRefusal();
        try {
            const connection = await client(holding.url).textToSpeech.convertRealtime({ text: "" }, ["Hello."], "s3-pro", {
                timeoutInSeconds: 0.5,
            });

            const { errors, events } = await errorsOf(connection);

            expect(events).toEqual(["error", "close"]);
            expect(errors[0]).toBeInstanceOf(UnauthorizedError);
            expect(await sttError(holding.url, { timeoutInSeconds: 0.5 })).toBeInstanceOf(UnauthorizedError);
        } finally {
            await holding.close();
        }
    });
});

/** A server that answers the handshake with 401 headers and never sends the body. */
async function holdingRefusal(): Promise<{ url: string; close(): Promise<void> }> {
    const holding = net.createServer((socket) => {
        socket.once("data", () =>
            socket.write("HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: 40\r\n\r\n"),
        );
        socket.on("error", () => {});
    });
    await new Promise<void>((resolve) => holding.listen(0, "127.0.0.1", resolve));
    const { port } = holding.address() as net.AddressInfo;
    return {
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise<void>((resolve) => holding.close(() => resolve())),
    };
}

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

    it("passes on the decoder's own error for a frame that cannot be decoded, as before", async () => {
        const server = await serve(async (connection) => {
            await connection.next(); // start
            connection.socket.send(Buffer.from([0xc1]));
        });
        let expected: unknown;
        try {
            decode(Buffer.from([0xc1]));
        } catch (error) {
            expected = error;
        }

        const error = await ttsError(server.url);

        expect(error).not.toBeInstanceOf(FishAudioError);
        expect(error.constructor).toBe((expected as Error).constructor);
        expect(error.message).toBe((expected as Error).message);
    });

    it("passes on the socket's own error for a refused connection: the very object ws emitted, as before", async () => {
        const closed = net.createServer();
        await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
        const { port } = closed.address() as net.AddressInfo;
        await new Promise<void>((resolve) => closed.close(() => resolve()));

        const connection = await client(`http://127.0.0.1:${port}`).textToSpeech.convertRealtime(
            { text: "" },
            ["Hello."],
        );
        let fromWs: unknown;
        (connection as unknown as { websocket: { on(event: "error", listener: (error: Error) => void): void } })
            .websocket.on("error", (error) => {
                fromWs = error;
            });
        const { errors, events } = await errorsOf(connection);

        expect(events).toEqual(["error", "close"]);
        expect(errors[0]).toBe(fromWs);
        expect(errors[0]).not.toBeInstanceOf(FishAudioError);
        expect((errors[0] as NodeJS.ErrnoException).code).toBe("ECONNREFUSED");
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

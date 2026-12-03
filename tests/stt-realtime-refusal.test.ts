/// <reference types="node" />
/**
 * A refused realtime handshake whose body is not plain text: the status class
 * and the response stay, and the message falls back to the status text.
 */
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { FishAudioClient, FishAudioError, ServerError, UnauthorizedError } from "../src/index.js";

const servers: Server[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.destroy();
    for (const server of servers.splice(0)) await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** Answers the handshake with `head` (status line and headers) and `body`, then ends or cuts the connection. */
async function refuse(head: string, body: Buffer, end: "end" | "cut" = "end"): Promise<string> {
    const server = createServer((socket) => {
        sockets.push(socket);
        socket.on("error", () => {});
        socket.once("data", () => {
            socket.write(`${head}\r\n\r\n`);
            socket.write(body);
            if (end === "end") socket.end();
            else setTimeout(() => socket.destroy(), 20);
        });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function refusal(baseUrl: string): Promise<FishAudioError> {
    const fish = new FishAudioClient({ apiKey: "test-key", baseUrl });
    try {
        for await (const _event of fish.speechToText.convertRealtime({}, [new Uint8Array(1280)])) {
            // drain
        }
    } catch (error) {
        return error as FishAudioError;
    }
    throw new Error("the session did not fail");
}

describe("refused realtime STT handshake with a body that is not plain text", () => {
    it("uses the status text for a compressed body, without decoding it", async () => {
        const body = gzipSync(JSON.stringify({ message: "upstream down" }));
        const url = await refuse(
            "HTTP/1.1 502 Bad Gateway\r\nContent-Type: application/json\r\nContent-Encoding: gzip\r\n" +
                `X-Fish-Trace-Id: trace-9\r\nContent-Length: ${body.length}\r\nConnection: close`,
            body,
        );
        const error = await refusal(url);
        expect(error).toBeInstanceOf(ServerError);
        expect(error.statusCode).toBe(502);
        expect(error.message).toBe("HTTP 502: Bad Gateway");
        expect(error.body).toBeUndefined();
        expect(error.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-9");
    });

    it("uses the status text for bytes that are not UTF-8", async () => {
        const body = Buffer.from([0xff, 0xfe, 0x00, 0x81]);
        const url = await refuse(
            `HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\nContent-Length: ${body.length}\r\nConnection: close`,
            body,
        );
        const error = await refusal(url);
        expect(error).toBeInstanceOf(UnauthorizedError);
        expect(error.message).toBe("HTTP 401: Unauthorized");
        expect(error.body).toBeUndefined();
    });

    it("keeps a body that ended early, with the read failure as cause", async () => {
        const url = await refuse(
            "HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/plain\r\nContent-Length: 100\r\nConnection: close",
            Buffer.from("Overloaded"),
            "cut",
        );
        const error = await refusal(url);
        expect(error).toBeInstanceOf(ServerError);
        expect(error.statusCode).toBe(503);
        expect(error.message).toBe("HTTP 503: Overloaded");
        expect(error.cause).toBeInstanceOf(Error);
    });
});

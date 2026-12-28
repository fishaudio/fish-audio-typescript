/// <reference types="node" />
// The message of an HTTP error: the rule shared with the Python and Go SDKs.
// Cases follow the Python SDK's tests/unit/test_error_message.py and the
// "Error body shapes" inventory; every request goes through the client and a
// local server, so headers and reason phrases are real. Unlike Python and Go,
// the body's text is never shown, and the message reads the `body` the SDK
// parsed (see httpErrorMessage.ts).
import { createServer, type OutgoingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { APIError, FishAudioClient, FishAudioError, UnprocessableEntityError, NotFoundError, ForbiddenError } from "../src/index.js";
import { httpErrorMessage } from "../src/errors/httpErrorMessage.js";

const SECRET = "my private script text";
const LIMIT = 300;

interface Reply {
    status: number;
    body: string | Buffer;
    headers?: OutgoingHttpHeaders | [string, string][];
    reason?: string;
}

let server: Server;
let client: FishAudioClient;
let reply: Reply;

beforeAll(async () => {
    server = createServer((request, response) => {
        request.resume();
        request.on("end", () => {
            const headers = reply.headers ?? { "Content-Type": "application/json" };
            if (Array.isArray(headers)) {
                response.statusCode = reply.status;
                if (reply.reason !== undefined) {
                    response.statusMessage = reply.reason;
                }
                // Repeated headers are sent as separate lines.
                const flat: string[] = headers.flat();
                response.writeHead(reply.status, reply.reason ?? "", flat);
            } else if (reply.reason !== undefined) {
                response.writeHead(reply.status, reply.reason, headers);
            } else {
                response.writeHead(reply.status, headers);
            }
            response.end(reply.body);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    client = new FishAudioClient({ apiKey: "key", baseUrl: `http://127.0.0.1:${port}` });
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function errorFor(next: Reply): Promise<FishAudioError> {
    reply = next;
    try {
        await client.voices.get("v", { maxRetries: 0 });
    } catch (error) {
        return error as FishAudioError;
    }
    throw new Error("the request did not fail");
}

/** The call `errorFor` makes, which a message that is the status phrase alone names after it. */
const CALLED = " on GET /model/{voice_id}";

/** The part of the message after `HTTP 422: `, without the call that follows a status phrase. */
function reason(error: FishAudioError): string {
    const text = error.message.slice(error.message.indexOf(": ") + 2);
    return text.endsWith(CALLED) ? text.slice(0, -CALLED.length) : text;
}

async function json(body: unknown, status = 422): Promise<FishAudioError> {
    return errorFor({ status, body: JSON.stringify(body) });
}

async function raw(status: number, body: string | Buffer, contentType?: string, why?: string): Promise<FishAudioError> {
    return errorFor({
        status,
        body,
        headers: contentType === undefined ? {} : { "Content-Type": contentType },
        ...(why !== undefined ? { reason: why } : {}),
    });
}

/** The UTF-8 length of a value as JSON. */
function bytes(value: unknown): number {
    return Buffer.byteLength(JSON.stringify(value));
}

function oneLine(error: FishAudioError): void {
    expect(error.message.split("\n")).toHaveLength(1);
    expect(String(error).split("\n")).toHaveLength(1);
    expect([...reason(error)].length).toBeLessThanOrEqual(LIMIT);
}

function inputFree(error: FishAudioError): void {
    expect(error.message).not.toContain(SECRET);
    expect(String(error)).not.toContain(SECRET);
}

describe("the inventory of error body shapes", () => {
    it.each([
        ["1 status and message", 401, '{"status":401,"message":"Invalid token"}', "application/json", "Invalid token. Check your API key: the SDK reads it from the apiKey option or the FISH_API_KEY environment variable."],
        ["2 unhandled", 500, '{"status":500,"message":"Internal Server Error"}', "application/json", "Internal Server Error"],
        [
            "3 validation with message",
            422,
            JSON.stringify({
                status: 422,
                message: "limit: Must be an integer (and 1 more)",
                errors: [
                    { field: "limit", in: "query", code: "invalid_type", message: "Must be an integer" },
                    { field: "page", in: "query", code: "out_of_range", message: "Must be at least 1" },
                ],
            }),
            "application/json",
            "limit: Must be an integer (and 1 more)",
        ],
        [
            "4 code and message",
            403,
            '{"code":"api_key_scope_forbidden","message":"This API key is limited to its scopes and cannot call this endpoint."}',
            "application/json",
            "This API key is limited to its scopes and cannot call this endpoint.",
        ],
        ["4b code alone", 403, '{"code":"account_pending_closure"}', "application/json", "account_pending_closure"],
        [
            "5 code, message and name",
            400,
            '{"code":"protected_name","message":"\\"X\\" is a protected trademark. Rename your voice.","name":"X"}',
            "application/json",
            '"X" is a protected trademark. Rename your voice.',
        ],
        ["6 plain text (text never shown)", 401, "No permission -- see authorization schemes", "text/plain; charset=utf-8", "Unauthorized"],
        ["7 empty", 405, "", "text/plain", "Method Not Allowed"],
        ["8 gateway", 404, '{"status":404,"message":"no route serves this path"}', "application/json", "no route serves this path"],
        ["9 error", 400, '{"error":"audio_too_long"}', "application/json", "audio_too_long"],
        ["10 detail object", 400, '{"detail":{"code":"audio_too_long","message":"Maximum 10 hours"}}', "application/json", "Maximum 10 hours"],
        ["pydantic detail list", 422, '{"detail":[{"loc":["body","text"],"msg":"Field required","input":{"secret":1}}]}', "application/json", "body.text: Field required"],
        // Node's test server sends "unknown" as the reason phrase for 524.
        ["13 CDN HTML (text never shown)", 524, "<!DOCTYPE html>\n<html><head><title>524: A timeout occurred</title>", "text/html; charset=UTF-8", "unknown"],
        ["L11 live plain text (text never shown)", 404, "Nothing matches the given URI", "text/plain; charset=utf-8", "Not Found"],
        ["L13 live empty HTML", 405, "", "text/html", "Method Not Allowed"],
    ] as const)("%s", async (_name, status, body, contentType, message) => {
        const error = await raw(status, body, contentType);
        expect(reason(error)).toBe(message);
        expect(error.statusCode).toBe(status);
        oneLine(error);
    });
});

describe("known fields", () => {
    it.each([
        [
            "the live 422: string message wins",
            { status: 422, message: "page_size: Must be at least 1", errors: [{ loc: ["page_size"], msg: "x", input: SECRET }] },
            "page_size: Must be at least 1",
        ],
        ["one entry", { detail: [{ loc: ["page_size"], msg: "Must be at least 1" }] }, "page_size: Must be at least 1"],
        [
            "FastAPI entries without input",
            {
                detail: [
                    { type: "missing", loc: ["body", "text"], msg: "Field required", input: { reference_id: SECRET } },
                    {
                        type: "greater_than_equal",
                        loc: ["query", "page_size"],
                        msg: "Input should be greater than or equal to 1",
                        input: SECRET,
                        ctx: { ge: 1 },
                    },
                ],
            },
            "body.text: Field required; query.page_size: Input should be greater than or equal to 1",
        ],
        ["numeric location", { detail: [{ loc: ["body", "references", 0, "audio"], msg: "bad" }] }, "body.references.0.audio: bad"],
        ["no location", { detail: [{ msg: "no location" }, { loc: [], msg: "empty location" }] }, "no location; empty location"],
        ["location not a list of names", { detail: [{ loc: "body.text", msg: "a" }, { loc: [{ x: 1 }], msg: "b" }] }, "a; b"],
        ["a boolean is not a location", { detail: [{ loc: [true], msg: "a" }] }, "a"],
        ["entries in message", { message: [{ loc: ["voice"], msg: "unknown" }] }, "voice: unknown"],
        ["string detail beats structured message", { message: { code: 7 }, detail: "from detail" }, "from detail"],
        ["unrecognised object", { detail: { code: 7, reason: "café", input: SECRET } }, "Unprocessable Entity"],
        ["number", { detail: 42 }, "Unprocessable Entity"],
        ["items that are not entries are left out", { detail: [{ msg: "ok" }, "plain", { input: SECRET }] }, "ok"],
        ["msg not a string: location only", { detail: [{ loc: ["a"], msg: 5, input: SECRET }] }, "a"],
        ["control characters escaped", { detail: [{ loc: ["a\nb", 0], msg: "x\r\ny\u001b[31m z" }] }, "a\\nb.0: x\\r\\ny\\u001b[31m\\u2028z"],
        ["top-level list", [{ type: "missing", loc: ["text"], msg: "Field required", input: SECRET }], "text: Field required"],
        ["entries under errors", { status: 422, errors: [{ loc: ["text"], msg: "Field required", input: SECRET }] }, "text: Field required"],
        ["string message wins over errors entries", { message: "page_size: Must be at least 1", errors: [{ msg: "x" }] }, "page_size: Must be at least 1"],
        ["the API's own errors items are not entries", { status: 422, errors: [{ field: "page_size", code: "x" }] }, "Unprocessable Entity"],
        [
            "empty entries in message fall through to detail",
            { message: [{ loc: [], msg: "", input: SECRET }], detail: [{ loc: ["page_size"], msg: "Field required" }] },
            "page_size: Field required",
        ],
        [
            "the status phrase only when no place shows anything",
            { message: [{ loc: [], msg: "" }], detail: [{ msg: null, input: SECRET }], errors: [{ loc: [""], input: SECRET }] },
            "Unprocessable Entity",
        ],
        ["entries come before code", { detail: [{ loc: ["text"], msg: "Field required" }], code: "invalid_request" }, "text: Field required"],
        ["detail.message, then detail.code", { detail: { code: "audio_too_long" } }, "audio_too_long"],
        ["status only", { status: 400 }, "Unprocessable Entity"],
        ["a list of numbers", [1, 2], "Unprocessable Entity"],
        ["null", null, "Unprocessable Entity"],
        ["a scalar", 42, "Unprocessable Entity"],
        ["a JSON string", "a string body", "Unprocessable Entity"],
        ["entry msg not a string, no location", { detail: [{ loc: ["text"], msg: { x: 1 }, input: SECRET }] }, "text"],
        ["keys match exactly", { Message: "no", MESSAGE: "no", detail: { Message: "no" } }, "Unprocessable Entity"],
        ["fixed paths only", { data: { message: "nested" }, errors: { message: "not a list" } }, "Unprocessable Entity"],
    ] as const)("%s", async (_name, body, message) => {
        const error = await json(body);
        expect(reason(error)).toBe(message);
        expect(error).toBeInstanceOf(UnprocessableEntityError);
        inputFree(error);
        oneLine(error);
    });

    it("follows the documented source order, each source against every later one", async () => {
        const sources: [string, unknown][] = [
            ["message", { message: "S1" }],
            ["detail", { detail: "S2" }],
            ["entries", { errors: [{ msg: "S3" }] }],
            ["detail.message", { detail: { message: "S4" } }],
            ["detail.code", { detail: { code: "S5" } }],
            ["error", { error: "S6" }],
            ["code", { code: "S7" }],
        ];
        for (let i = 0; i < sources.length; i++) {
            for (let j = i + 1; j < sources.length; j++) {
                const a = sources[i]![1] as Record<string, unknown>;
                const b = sources[j]![1] as Record<string, unknown>;
                // detail as a string and detail as an object cannot both be present.
                if ("detail" in a && "detail" in b) {
                    continue;
                }
                const error = await json({ ...b, ...a });
                expect([sources[i]![0], sources[j]![0], reason(error)]).toEqual([sources[i]![0], sources[j]![0], `S${i + 1}`]);
            }
        }
    });

    it.each([
        [{ code: "account_pending_closure" }, "account_pending_closure"],
        [{ code: "plan_empty", message: "No plan" }, "No plan"],
        [{ code: "plan_empty", detail: "No plan" }, "No plan"],
        [{ code: "", detail: "" }, "Forbidden"],
        [{ code: 4031 }, "Forbidden"],
        [{ code: "line\nbreak" }, "line\\nbreak"],
        [{ code: "c".repeat(400) }, `${"c".repeat(LIMIT - 1)}…`],
    ])("code is the API's identifier: %j", async (body, message) => {
        expect(reason(await json(body, 403))).toBe(message);
    });

    it.each([
        [{ detail: { message: "  ", code: "audio_too_long" } }, "audio_too_long"],
        [{ message: " \n\t", detail: "No plan" }, "No plan"],
        [{ detail: "   ", error: "audio_too_long" }, "audio_too_long"],
        [{ error: " ", code: "c" }, "c"],
        [{ message: "　", code: "c" }, "c"],
        [{ code: "  " }, "Bad Request"],
        [{ detail: [{ msg: "  " }], code: "c" }, "c"],
        [{ detail: [{ loc: [" "], msg: " " }], code: "c" }, "c"],
        [{ detail: [{ loc: ["body", "text"], msg: "  " }] }, "body.text"],
        [{ detail: [{ msg: " " }, { msg: "Field required" }] }, "Field required"],
    ])("blank candidates are skipped: %j", async (body, message) => {
        expect(reason(await json(body, 400))).toBe(message);
    });

    it.each([
        [{ message: `${" ".repeat(310)}Insufficient credit` }, "Insufficient credit"],
        [{ message: `Insufficient credit${" ".repeat(310)}` }, "Insufficient credit"],
        [{ detail: "\n\t No plan \r\n" }, "No plan"],
        [{ detail: { message: `${" ".repeat(400)}Maximum 10 hours` } }, "Maximum 10 hours"],
        [{ error: "  audio_too_long  " }, "audio_too_long"],
        [{ code: "　c　" }, "c"],
        [{ detail: [{ loc: ["body", "text"], msg: `${" ".repeat(400)}Field required` }] }, "body.text: Field required"],
        [{ message: "  two  words  " }, "two  words"],
    ])("candidates are trimmed before they are bounded: %j", async (body, message) => {
        expect(reason(await json(body, 402))).toBe(message);
    });
});

describe("validation entries", () => {
    it("bounds hundreds of entries and counts the rest", async () => {
        const one = "Input should be a valid integer, unable to parse string as an integer";
        const entries = Array.from({ length: 250 }, (_, i) => ({ type: "int_parsing", loc: [i], msg: one, input: SECRET }));
        const error = await json({ detail: entries });
        const shown = reason(error).split(" (and ")[0]!.split("; ");
        expect(shown[0]).toBe(`0: ${one}`);
        expect(reason(error).endsWith(` (and ${250 - shown.length} more)`)).toBe(true);
        inputFree(error);
        oneLine(error);
        expect(error.body).toEqual({ detail: entries });
    });

    it("cuts one long entry and counts the rest", async () => {
        const error = await json([{ loc: ["a"], msg: "m".repeat(1000) }, { loc: ["b"], msg: "short" }]);
        expect(reason(error).endsWith("… (and 1 more)")).toBe(true);
        expect(reason(error).startsWith("a: mmm")).toBe(true);
        expect([...reason(error)]).toHaveLength(LIMIT);
    });

    it("shows every entry that fits", async () => {
        const entries = Array.from({ length: 5 }, (_, i) => ({ loc: [`f${i}`], msg: "bad" }));
        expect(reason(await json(entries))).toBe(entries.map((_, i) => `f${i}: bad`).join("; "));
    });

    it("adds the counter only when something is left out", async () => {
        const message = reason(await json([{ msg: "m".repeat(288) }, { msg: "y" }]));
        expect(message).toBe(`${"m".repeat(288)}; y`);
    });

    it("takes back whole entries to make room for the counter", async () => {
        const entries = [{ msg: "m".repeat(285) }, { msg: "n".repeat(5) }, { msg: "z".repeat(400) }];
        expect(reason(await json(entries))).toBe(`${"m".repeat(285)} (and 2 more)`);
    });

    it("stops at the second entry when it does not fit, and counts the rest", async () => {
        const entries = [{ loc: ["a"], msg: "short", input: SECRET }, { loc: ["b"], msg: "é你".repeat(4_000), input: SECRET }];
        for (let i = 0; i < 300; i++) {
            entries.push({ loc: ["body", String(i)], msg: "Field required", input: SECRET });
        }
        const error = await json({ detail: entries });
        expect(reason(error)).toBe("a: short (and 301 more)");
    });

    it("keeps a field name with a newline on one line", async () => {
        const error = await json({ detail: [{ type: "extra_forbidden", loc: ["two\nlines"], msg: "Extra inputs are not permitted", input: SECRET }] });
        expect(reason(error)).toBe("two\\nlines: Extra inputs are not permitted");
        oneLine(error);
        inputFree(error);
    });

    it("keeps a msg that quotes a rejected value, as sent", async () => {
        const msg = "Input tag 'fish-secret' found using 'kind' does not match any of the expected tags: 'cat', 'dog'";
        expect(reason(await json({ detail: [{ loc: [], msg }] }))).toBe(msg);
    });

    it.each([
        [["a".repeat(100)], "a".repeat(100)],
        [["a".repeat(101)], `…${"a".repeat(99)}`],
        [["body", "b".repeat(200)], `…${"b".repeat(99)}`],
        [["x".repeat(98), 7], `${"x".repeat(98)}.7`],
        [["x".repeat(99), 7], `…${"x".repeat(97)}.7`],
        [["\u0001".repeat(100)], `…${"\\u0001".repeat(16)}`],
    ])("location rule: %j", async (loc, shown) => {
        expect(reason(await json({ detail: [{ loc, msg: "bad" }] }))).toBe(`${shown}: bad`);
    });

    it("keeps the end of a long location and the reason after it", async () => {
        const key = `${" ".repeat(350)}credits`;
        const error = await json({ detail: [{ type: "int_parsing", loc: [key], msg: "Input should be a valid integer", input: "many" }] });
        expect(reason(error)).toBe(`…${key.slice(-99)}: Input should be a valid integer`);
    });
});

describe("escaping and bounds", () => {
    it("cuts a long string message to one bounded line", async () => {
        const error = await json({ message: "x".repeat(5000) }, 400);
        expect(reason(error)).toBe(`${"x".repeat(LIMIT - 1)}…`);
        oneLine(error);
    });

    it("keeps a message with line breaks on one line", async () => {
        const error = await json({ message: "first\nsecond" }, 400);
        expect(reason(error)).toBe("first\\nsecond");
        oneLine(error);
    });

    it("escapes lone surrogates and never splits a character", async () => {
        const error = await errorFor({
            status: 400,
            body: JSON.stringify({ message: "bad \ud800 value 😀" }).replace("\\ud800", "\\ud800"),
        });
        expect(reason(error)).toBe("bad \\ud800 value 😀");
        const cut = await json({ message: "😀".repeat(400) }, 400);
        expect(reason(cut)).toBe(`${"😀".repeat(LIMIT - 1)}…`);
    });

    it("never splits an escape at the cut", async () => {
        for (let pad = 290; pad <= 300; pad++) {
            const message = reason(await json({ message: `${"a".repeat(pad)}${"\u0001".repeat(10)}` }, 400));
            expect([...message].length).toBeLessThanOrEqual(LIMIT);
            expect(message.endsWith("…")).toBe(true);
            // What is left before the ellipsis is whole escapes.
            expect(message.slice(pad, -1).length % 6).toBe(0);
        }
    });

    it("keeps a message at the limit whole", async () => {
        expect(reason(await json({ message: "t".repeat(LIMIT) }, 503))).toBe("t".repeat(LIMIT));
        expect(reason(await json({ message: "t".repeat(LIMIT + 1) }, 503))).toBe(`${"t".repeat(LIMIT - 1)}…`);
    });

    it("trims a candidate whole before it is bounded", async () => {
        expect(reason(await json({ message: `No credit${" ".repeat(800)}` }, 402))).toBe("No credit");
        expect(reason(await json({ message: `${" \r\n".repeat(200)}No credit${"\n".repeat(500)}` }, 402))).toBe("No credit");
    });
});

describe("the status phrase", () => {
    it("uses the reason the server sent", async () => {
        expect((await raw(529, JSON.stringify([{ loc: [], msg: "" }]), "application/json", "Upstream overloaded")).message).toBe(
            "HTTP 529: Upstream overloaded on GET /model/{voice_id}",
        );
        expect(reason(await raw(529, '{"x": 1}', "application/json", "Upstream overloaded"))).toBe("Upstream overloaded");
    });

    it.each([
        [529, "", "Error"],
        [529, "   ", "Error"],
        [503, "", "Service Unavailable"],
        [400, "Bad\tThing", "Bad\\tThing"],
        [400, "x".repeat(400), `${"x".repeat(LIMIT - 1)}…`],
    ])("is never blank and is bounded: %i %j", async (status, why, message) => {
        const error = await raw(status, "{}", "application/json", why);
        expect(reason(error)).toBe(message);
        oneLine(error);
    });

    it("uses the standard phrase when the error is built without a response", () => {
        expect(new NotFoundError({ x: 1 }).message).toBe("HTTP 404: Not Found");
        expect(httpErrorMessage(599, undefined)).toBe("HTTP 599: Error");
    });
});

describe("the body's text is never shown", () => {
    // The TypeScript SDK's rule: the message comes from the API's JSON fields
    // or is the status phrase; a non-JSON body is only in `error.body`.
    it.each([
        ["text/plain", "upstream unavailable"],
        ["text/plain; charset=utf-8", "Nothing matches the given URI"],
        ["text/html; charset=UTF-8", "<!DOCTYPE html>\n<html><head><title>524</title>"],
        ["TEXT/Plain", "upstream unavailable"],
        ["text/plain; charset=utf-16; charset=utf-8", "upstream unavailable"],
        ['text/plain; note="west,east"', "Queue full. Retry in 10 seconds."],
        ["text/csv", `input,${SECRET}`],
        ["text/event-stream", `event: error\ndata: {"detail": [{"loc": ["text"], "msg": "x", "input": "${SECRET}"`],
        ["application/octet-stream", SECRET],
        ["application/msgpack", Buffer.concat([Buffer.from([0x81, 0xa5]), Buffer.from("input"), Buffer.from([0xb6]), Buffer.from(SECRET)])],
    ])("gives the status phrase for a %s body, and keeps the body", async (contentType, body) => {
        const error = await raw(503, body, contentType);
        expect(reason(error)).toBe("Service Unavailable");
        inputFree(error);
        expect(error.body).toBe(Buffer.isBuffer(body) ? body.toString("utf8") : body);
    });

    it("gives the status phrase for a body without a Content-Type", async () => {
        const error = await errorFor({ status: 422, body: `input=${SECRET}`, headers: {} });
        expect(reason(error)).toBe("Unprocessable Entity");
        expect(error.body).toBe(`input=${SECRET}`);
    });

    it("keeps a long HTML page whole in body, and the message one line", async () => {
        const html = `<!DOCTYPE html>\n<html>\n${"<div>filler</div>\n".repeat(400)}</html>`;
        const error = await raw(502, html, "text/html; charset=UTF-8");
        expect(error.message).toBe("HTTP 502: Bad Gateway on GET /model/{voice_id}");
        expect(error.body).toBe(html);
    });

    it.each([
        ['"Queue full"', "a bare JSON string"],
        ["42", "a bare JSON number"],
        ["true", "a bare JSON boolean"],
        ["null", "JSON null"],
        ["9".repeat(66_000), "a 66,000-digit number"],
        [`{"message": "oops", "input": "${SECRET}`, "JSON that does not parse"],
        ["[upstream] queue is full; retry after 10 s", "text that starts like JSON"],
    ])("gives the status phrase for %s", async (body) => {
        for (const contentType of ["application/json", "text/plain"]) {
            const error = await raw(503, body, contentType);
            expect([contentType, reason(error)]).toEqual([contentType, "Service Unavailable"]);
            inputFree(error);
        }
    });

    it("reads the JSON the SDK parsed into body, and never a text body", async () => {
        expect(reason(await raw(400, '﻿{"message":"after a mark"}', "application/json"))).toBe("after a mark");
        expect(reason(await raw(400, '{"message":"unlabelled"}'))).toBe("unlabelled");
        // A text type keeps the body as text, so its JSON is not read.
        const text = await raw(400, '{"message":"from text"}', "text/plain");
        expect(text.body).toBe('{"message":"from text"}');
        expect(reason(text)).toBe("Bad Request");
    });

    it.each(["\n", " \r\n\t", "\f", " ", "　", "﻿\f"])("never shows input after leading whitespace %j", async (lead) => {
        const body = `${lead}${JSON.stringify({ detail: [{ type: "missing", loc: ["text"], msg: "Field required", input: SECRET }] })}`;
        for (const contentType of ["text/plain", "application/json"]) {
            const error = await raw(422, body, contentType);
            inputFree(error);
            expect(["text: Field required", "Unprocessable Entity"]).toContain(reason(error));
        }
    });

    it.each([
        [["Content-Type", "text/plain"], ["Content-Type", "application/msgpack"]],
        [["Content-Type", "application/msgpack"], ["Content-Type", "text/plain"]],
        [["Content-Type", "text/plain"], ["Content-Type", "text/plain"]],
        [["Content-Type", "text/plain, application/msgpack"]],
    ] as [string, string][][])("gives the status phrase under repeated or combined headers %j", async (...headers) => {
        const error = await errorFor({ status: 422, body: `input=${SECRET}`, headers });
        expect(reason(error)).toBe("Unprocessable Entity");
        inputFree(error);
    });
});

describe("UTF-8 and size are judged on the bytes", () => {
    it("shows a literal replacement character from valid UTF-8 JSON", async () => {
        const error = await raw(400, Buffer.from('{"message":"Unsupported character � in text"}', "utf8"), "application/json");
        expect(reason(error)).toBe("Unsupported character � in text");
    });

    it("reads JSON with an invalid UTF-8 byte as the runtime decoded it", async () => {
        // Unlike Python and Go, which give the status phrase: the message
        // follows `body`, which holds the replacement character as before.
        const bytesWithInvalid = Buffer.concat([Buffer.from('{"message":"Unsupported '), Buffer.from([0xff]), Buffer.from('"}')]);
        const error = await raw(400, bytesWithInvalid, "application/json");
        expect(error.body).toEqual({ message: "Unsupported �" });
        expect(reason(error)).toBe("Unsupported �");
    });

    it("gives the status phrase for a plain-text body with a literal replacement character", async () => {
        expect(reason(await raw(400, "Unsupported character � in text", "text/plain"))).toBe("Bad Request");
    });

    it("reads a JSON body of any size, as the SDK parses it whole", async () => {
        // Unlike Python and Go, which read at most 64 KiB for the message.
        const body = { message: "超出限额", pad: "你".repeat(22_998) };
        expect(bytes(body)).toBe(69_029);
        const error = await json(body, 400);
        expect(reason(error)).toBe("超出限额");
        expect(error.body).toEqual(body);
    });
});

describe("a refused realtime transcription handshake", () => {
    let refusal: {
        status: number;
        reason: string;
        headers: [string, string][];
        body: Buffer | string;
        /** A Content-Length other than the body's, for a body cut short. */
        declared?: number;
        /** Keep the connection open after the body, so only the SDK's timer ends the read. */
        hold?: boolean;
    };
    let refuser: Server;
    let realtime: FishAudioClient;
    const held = new Set<Duplex>();

    beforeAll(async () => {
        refuser = createServer();
        refuser.on("upgrade", (_request, socket: Duplex) => {
            const body = Buffer.from(refusal.body);
            const response = Buffer.concat([
                Buffer.from(
                    `HTTP/1.1 ${refusal.status} ${refusal.reason}\r\n` +
                        refusal.headers.map(([name, value]) => `${name}: ${value}\r\n`).join("") +
                        `Content-Length: ${refusal.declared ?? body.length}\r\nConnection: close\r\n\r\n`,
                ),
                body,
            ]);
            if (refusal.hold) {
                held.add(socket);
                socket.on("close", () => held.delete(socket));
                socket.write(response);
            } else {
                socket.end(response);
            }
        });
        await new Promise<void>((resolve) => refuser.listen(0, "127.0.0.1", resolve));
        const { port } = refuser.address() as AddressInfo;
        realtime = new FishAudioClient({ apiKey: "key", baseUrl: `http://127.0.0.1:${port}` });
    });

    afterAll(async () => {
        for (const socket of held) {
            socket.destroy();
        }
        refuser.closeAllConnections();
        await new Promise<void>((resolve) => refuser.close(() => resolve()));
    });

    async function refused(next: typeof refusal): Promise<FishAudioError> {
        refusal = next;
        try {
            for await (const _event of realtime.speechToText.convertRealtime({}, [new Uint8Array(1280)])) {
                // No events are expected.
            }
        } catch (error) {
            return error as FishAudioError;
        }
        throw new Error("the handshake was not refused");
    }

    it("gives the same message as HTTP for a JSON string sent as text/plain", async () => {
        const headers: [string, string][] = [["Content-Type", "text/plain"]];
        const viaRealtime = await refused({ status: 401, reason: "Unauthorized", headers, body: '"Queue full"' });
        const viaHttp = await errorFor({ status: 401, reason: "Unauthorized", body: '"Queue full"', headers });
        expect(viaRealtime.message).toBe("HTTP 401: Unauthorized");
        expect(viaHttp.message).toBe("HTTP 401: Unauthorized on GET /model/{voice_id}");
        expect(viaRealtime.body).toBe("Queue full");
    });

    it("gives the status phrase under two Content-Type headers, on both paths", async () => {
        const headers: [string, string][] = [
            ["Content-Type", "text/plain"],
            ["Content-Type", "application/octet-stream"],
        ];
        const viaRealtime = await refused({ status: 401, reason: "Unauthorized", headers, body: "Queue full" });
        const viaHttp = await errorFor({ status: 401, reason: "Unauthorized", body: "Queue full", headers });
        expect(viaRealtime.message).toBe("HTTP 401: Unauthorized");
        expect(viaHttp.message).toBe("HTTP 401: Unauthorized on GET /model/{voice_id}");
    });

    it("reads a JSON refusal by its known fields, and not one the SDK cut at 64 KiB", async () => {
        const headers: [string, string][] = [["Content-Type", "application/json"]];
        const json = await refused({ status: 403, reason: "Forbidden", headers, body: '{"code":"account_pending_closure"}' });
        expect(json.message).toBe("HTTP 403: account_pending_closure");
        // The refusal reader keeps at most 64 KiB, so a longer body was not
        // received whole and is not read, even when its start parses.
        const padded = `{"message":"never shown"}${" ".repeat(70_000)}`;
        const cut = await refused({ status: 403, reason: "Forbidden", headers, body: padded });
        expect(cut.message).toBe("HTTP 403: Forbidden");
    });

    it("reads JSON with an invalid UTF-8 byte as HTTP does", async () => {
        const headers: [string, string][] = [["Content-Type", "application/json"]];
        const body = Buffer.concat([Buffer.from('{"message":"Unsupported '), Buffer.from([0xff]), Buffer.from('"}')]);
        const error = await refused({ status: 400, reason: "Bad Request", headers, body });
        expect(error.message).toBe("HTTP 400: Unsupported �");
    });

    const validation = JSON.stringify({
        detail: [{ loc: ["body", "text"], msg: "Field required", input: SECRET, type: "missing" }],
    });

    it.each([
        [422, "Unprocessable Entity"],
        [429, "Too Many Requests"],
    ])("gives %i the same one-line message as HTTP, without the input", async (status, phrase) => {
        const headers: [string, string][] = [["Content-Type", "application/json"]];
        const viaRealtime = await refused({ status, reason: phrase, headers, body: validation });
        const viaHttp = await errorFor({ status, reason: phrase, body: validation, headers });
        expect(viaRealtime.message).toBe(`HTTP ${status}: body.text: Field required`);
        expect(viaHttp.message).toBe(viaRealtime.message);
        expect(viaRealtime.message).not.toContain(SECRET);
        expect(viaRealtime.constructor).toBe(viaHttp.constructor);
        expect(viaRealtime.statusCode).toBe(status);
        expect(viaRealtime.body).toEqual(JSON.parse(validation));
        expect(viaRealtime.rawResponse?.status).toBe(status);
    });

    it("gives the status phrase for a body closed before its Content-Length", async () => {
        const headers: [string, string][] = [["Content-Type", "application/json"]];
        const error = await refused({ status: 403, reason: "Forbidden", headers, body: '{"message":"partial"}', declared: 90_000 });
        expect(error).toBeInstanceOf(ForbiddenError);
        expect(error.message).toBe("HTTP 403: Forbidden");
        expect(error.body).toEqual({ message: "partial" });
    });

    it("gives the status phrase for a body still open when the timer ends the read", async () => {
        const headers: [string, string][] = [["Content-Type", "application/json"]];
        const error = await refused({
            status: 403,
            reason: "Forbidden",
            headers,
            body: '{"message":"partial"}',
            declared: 90_000,
            hold: true,
        });
        expect(error.message).toBe("HTTP 403: Forbidden");
        expect(error.body).toEqual({ message: "partial" });
    });

    // The base (fc1f9cd) decodes a refusal with Buffer, which keeps every
    // byte order mark, then takes its JSON when it parses.
    it.each([
        ["JSON", Buffer.from('{"message":"reason"}'), { message: "reason" }],
        ["one BOM", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"message":"reason"}')]), '\ufeff{"message":"reason"}'],
        [
            "two BOMs",
            Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf]), Buffer.from('{"message":"reason"}')]),
            '\ufeff\ufeff{"message":"reason"}',
        ],
        ["malformed JSON", Buffer.from("{broken"), "{broken"],
        ["empty", Buffer.from(""), undefined],
        ["invalid UTF-8", Buffer.concat([Buffer.from('{"message":"a'), Buffer.from([0xff]), Buffer.from('"}')]), { message: "a\ufffd" }],
        ["plain text", Buffer.from("Nothing matches the given URI"), "Nothing matches the given URI"],
    ])("keeps error.body as the base gives it: %s", async (_name, bytes, expected) => {
        const error = await refused({ status: 403, reason: "Forbidden", headers: [["Content-Type", "application/json"]], body: bytes });
        expect(error.body).toEqual(expected);
    });

    it.each([
        ["cut before its Content-Length", '{"reason":"a_reason"}', 90_000, undefined],
        ["over 64 KiB", '{"reason":"a_reason"}'.padEnd(70_000), undefined, undefined],
        ["whole", '{"reason":"a_reason"}', undefined, "a_reason"],
    ])("gives the error code only of a body received whole: %s", async (_name, body, declared, code) => {
        const error = await refused({ status: 403, reason: "Forbidden", headers: [], body, ...(declared === undefined ? {} : { declared }) });
        expect(error.statusCode).toBe(403);
        expect(error.errorCode).toBe(code);
    });

    it("says the connection was refused for a 200 with no reason phrase, with the standard one", async () => {
        const error = await refused({ status: 200, reason: "", headers: [], body: "" });
        expect(error.message).toBe("The realtime connection was refused. HTTP 200: OK");
    });

    it("says the connection was refused for a 200 page, without the page", async () => {
        const page = "<!DOCTYPE html><html><body>Sign in</body></html>";
        const error = await refused({ status: 200, reason: "OK", headers: [["Content-Type", "text/html"]], body: page });
        expect(error.constructor).toBe(APIError);
        expect(error.message).toBe("The realtime connection was refused. HTTP 200: OK");
        expect(error.statusCode).toBe(200);
        expect(error.body).toBe(page);
    });

    it("says the connection was refused for a redirect, with its phrase when none was sent", async () => {
        const headers: [string, string][] = [["Location", "https://example.com/login"]];
        const error = await refused({ status: 302, reason: "", headers, body: '{"message":"never shown"}' });
        expect(error.message).toBe("The realtime connection was refused. HTTP 302: Found");
        expect(error.statusCode).toBe(302);
        expect(error.rawResponse?.headers.get("location")).toBe("https://example.com/login");
    });

    it("parses a refusal's body once", async () => {
        const headers: [string, string][] = [["Content-Type", "application/json"]];
        const body = '{"message":"parsed once"}';
        const parse = vi.spyOn(JSON, "parse");
        try {
            const viaRealtime = await refused({ status: 403, reason: "Forbidden", headers, body });
            expect(viaRealtime.message).toBe("HTTP 403: parsed once");
            expect(parse.mock.calls.filter(([text]) => text === body)).toHaveLength(1);
            parse.mockClear();
            const viaHttp = await errorFor({ status: 403, reason: "Forbidden", body, headers });
            expect(viaHttp.message).toBe("HTTP 403: parsed once");
            expect(parse.mock.calls.filter(([text]) => text === body)).toHaveLength(1);
            // A JSON body that does not parse is tried once too.
            parse.mockClear();
            await errorFor({ status: 403, reason: "Forbidden", body: "{broken", headers });
            expect(parse.mock.calls.filter(([text]) => text === "{broken")).toHaveLength(1);
        } finally {
            parse.mockRestore();
        }
    });
});

describe("a fetch whose response is not the global Response", () => {
    it("gives the body and the API's reason, with Response undefined (node-fetch)", async () => {
        const nodeFetch = (await import("node-fetch")).default;
        vi.stubGlobal("fetch", nodeFetch);
        vi.stubGlobal("Response", undefined);
        try {
            const notFound = await errorFor({ status: 404, body: '{"message":"Voice unavailable"}' });
            expect(notFound.message).toBe("HTTP 404: Voice unavailable");
            expect(notFound.body).toEqual({ message: "Voice unavailable" });
            expect(notFound.cause).toBeUndefined();
            const text = await errorFor({ status: 404, reason: "Not Found", body: "Nothing matches", headers: { "Content-Type": "text/plain" } });
            expect(text.message).toBe("HTTP 404: Not Found on GET /model/{voice_id}");
            expect(text.body).toBe("Nothing matches");
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

// The baseline is origin/main at fc1f9cd, the base of this change, with the
// runtime's own fetch: `body` there is the expected value in each row. (The
// v0.5.0 tag differs: it threw malformed JSON without a status or body.)
describe("error.body is what the base (fc1f9cd) gives for the same bytes", () => {
    const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
    const cases: [string, number, Buffer, string | undefined, unknown][] = [
        ["JSON", 403, Buffer.from('{"message":"reason"}'), "application/json", { message: "reason" }],
        ["one BOM", 403, Buffer.concat([BOM, Buffer.from('{"message":"reason"}')]), "application/json", { message: "reason" }],
        ["malformed JSON", 403, Buffer.from("{broken"), "application/json", "{broken"],
        ["malformed JSON, 422", 422, Buffer.from("{broken"), "application/json", "{broken"],
        ["empty JSON", 403, Buffer.from(""), "application/json", undefined],
        ["JSON string", 403, Buffer.from('"Queue full"'), "application/json", "Queue full"],
        [
            "invalid UTF-8",
            403,
            Buffer.concat([Buffer.from('{"message":"a'), Buffer.from([0xff]), Buffer.from('"}')]),
            "application/json",
            { message: "a\ufffd" },
        ],
        ["plain text", 403, Buffer.from("Nothing matches the given URI"), "text/plain", "Nothing matches the given URI"],
        ["JSON as text", 403, Buffer.from('{"message":"reason"}'), "text/plain", '{"message":"reason"}'],
        ["empty text", 403, Buffer.from(""), "text/plain", ""],
        ["no type", 403, Buffer.from('{"message":"reason"}'), undefined, { message: "reason" }],
        ["over 64 KiB", 403, Buffer.from(`{"message":"m"}${" ".repeat(70_000)}`), "application/json", { message: "m" }],
    ];

    it.each(cases)("over HTTP: %s", async (_name, status, bytes, contentType, expected) => {
        const error = await errorFor({
            status,
            body: bytes,
            headers: contentType === undefined ? {} : { "Content-Type": contentType },
        });
        expect(error.statusCode).toBe(status);
        expect(error.body).toEqual(expected);
    });

    it("builds the message from whatever body the decoder gave two BOMs", async () => {
        // Decoders differ here: Node's fetch drops both marks, node-fetch one.
        // The message follows `body` either way.
        const error = await errorFor({
            status: 403,
            reason: "Forbidden",
            body: Buffer.concat([BOM, BOM, Buffer.from('{"message":"reason"}')]),
            headers: { "Content-Type": "application/json" },
        });
        if (typeof error.body === "string") {
            expect(error.body).toBe('\ufeff{"message":"reason"}');
            expect(error.message).toBe("HTTP 403: Forbidden on GET /model/{voice_id}");
        } else {
            expect(error.body).toEqual({ message: "reason" });
            expect(error.message).toBe("HTTP 403: reason");
        }
    });
});

describe("size and failures", () => {
    it("never throws in place of the error", () => {
        const hostile = new Proxy(
            {},
            {
                get() {
                    throw new Error("boom");
                },
                has() {
                    throw new Error("boom");
                },
                getOwnPropertyDescriptor() {
                    throw new Error("boom");
                },
            },
        );
        const error = new UnprocessableEntityError(hostile as never);
        expect(error.message).toBe("HTTP 422: Unprocessable Entity");
        expect(error.body).toBe(hostile);
    });

    const revoked = (target: object = {}): never => {
        const { proxy, revoke } = Proxy.revocable(target, {});
        revoke();
        return proxy as never;
    };
    const FIELDS = ["message", "detail", "errors", "error", "reason", "code", "retry_after", "request_id"];
    const body = () => ({ reason: "a_reason", code: "a_code", errors: [{ field: "f" }], retry_after: 15, request_id: "r" });

    it.each([
        ["object", revoked()],
        ["list", revoked([])],
    ])("a revoked Proxy as the body still gives the error: %s", (_name, hostile) => {
        for (const error of [
            new APIError(400, hostile),
            new APIError(400, hostile, undefined, "mine"),
            new UnprocessableEntityError(hostile),
            new FishAudioError({ message: "mine", body: hostile }),
        ]) {
            expect(error).toBeInstanceOf(FishAudioError);
            expect(error.body === hostile).toBe(true);
            expect(error.message).toMatch(/^(HTTP 4\d\d: \w+|mine)/);
        }
    });

    it.each(["message", "detail", "errors", "error"])("a list in %s revoked while another field is read costs only itself", (name) => {
        for (const later of ["code", "retry_after", "request_id"]) {
            const { proxy, revoke } = Proxy.revocable([], {});
            const { errors: _errors, ...rest } = body();
            const hostile = Object.defineProperty({ ...rest, [name]: proxy }, later, {
                enumerable: true,
                get: () => {
                    revoke();
                    return (rest as Record<string, unknown>)[later];
                },
            });
            for (const error of [new NotFoundError(hostile as never), new APIError(404, hostile)]) {
                expect(error.message).toBe("HTTP 404: a_code");
                expect([error.reason, error.errorCode, error.retryAfter, error.requestId]).toEqual(["a_reason", "a_reason", 15, "r"]);
                expect("errors" in error).toBe(false);
            }
        }
    });

    it.each(FIELDS)("a failed read of %s costs only that field", (name) => {
        const throwing = Object.defineProperty(body(), name, {
            enumerable: true,
            get() {
                throw new Error("boom");
            },
        });
        for (const hostile of [throwing, { ...body(), [name]: revoked() }, { ...body(), [name]: revoked([]) }]) {
            for (const message of [undefined, "mine"]) {
                const error = new APIError(400, hostile, undefined, message);
                expect(error.message).toBe(message ?? (name === "code" ? "HTTP 400: Bad Request" : "HTTP 400: a_code"));
                expect(error.reason).toBe(name === "reason" ? "a_code" : "a_reason");
                expect(error.errorCode).toBe(error.reason);
                expect(error.errors).toEqual(name === "errors" ? undefined : [{ field: "f" }]);
                expect(error.retryAfter).toBe(name === "retry_after" ? undefined : 15);
                expect(error.requestId).toBe(name === "request_id" ? undefined : "r");
            }
        }
    });

    it("a failed read inside detail or an entry leaves the other sources of the message", () => {
        const throwing = {
            get message() {
                throw new Error("boom");
            },
            get msg() {
                throw new Error("boom");
            },
            code: "detail_code",
        };
        expect(new APIError(400, { detail: throwing }).message).toBe("HTTP 400: detail_code");
        expect(new APIError(400, { errors: [throwing], code: "a_code" }).message).toBe("HTTP 400: a_code");
        expect(new APIError(400, { errors: [revoked()], code: "a_code" }).message).toBe("HTTP 400: a_code");
    });

    it("reads each field once, with a message given or not, so message and fields agree", () => {
        for (const message of [undefined, "mine"]) {
            const reads: Record<string, number> = {};
            const counted = {};
            for (const name of ["reason", "code", "errors"]) {
                Object.defineProperty(counted, name, {
                    enumerable: true,
                    get() {
                        reads[name] = (reads[name] ?? 0) + 1;
                        return name === "errors" ? [] : `${name}_${reads[name]}`;
                    },
                });
            }
            const error = new APIError(400, counted, undefined, message);
            expect(reads).toEqual({ reason: 1, code: 1, errors: 1 });
            expect(error.message).toBe(message ?? "HTTP 400: code_1");
            expect(error.errorCode).toBe("reason_1");
        }
    });

    it("keeps the class, statusCode and body unchanged", async () => {
        const body = { detail: [{ loc: ["text"], msg: "Field required", input: SECRET }] };
        const error = await json(body);
        expect(error).toBeInstanceOf(UnprocessableEntityError);
        expect(error.name).toBe("UnprocessableEntityError");
        expect(error.statusCode).toBe(422);
        expect(error.body).toEqual(body);
    });
});

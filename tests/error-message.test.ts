/// <reference types="node" />
// The message of an HTTP error: the rule shared with the Python and Go SDKs.
// Cases follow the Python SDK's tests/unit/test_error_message.py and the
// "Error body shapes" inventory; every request goes through the client and a
// local server, so headers and reason phrases are real.
import { createServer, type OutgoingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FishAudioClient, FishAudioError, UnprocessableEntityError, NotFoundError } from "../src/index.js";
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

/** The part of the message after `HTTP 422: `. */
function reason(error: FishAudioError): string {
    return error.message.slice(error.message.indexOf(": ") + 2);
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
        ["1 status and message", 401, '{"status":401,"message":"Invalid token"}', "application/json", "Invalid token"],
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
        ["6 plain text", 401, "No permission -- see authorization schemes", "text/plain; charset=utf-8", "No permission -- see authorization schemes"],
        ["7 empty", 405, "", "text/plain", "Method Not Allowed"],
        ["8 gateway", 404, '{"status":404,"message":"no route serves this path"}', "application/json", "no route serves this path"],
        ["9 error", 400, '{"error":"audio_too_long"}', "application/json", "audio_too_long"],
        ["10 detail object", 400, '{"detail":{"code":"audio_too_long","message":"Maximum 10 hours"}}', "application/json", "Maximum 10 hours"],
        ["pydantic detail list", 422, '{"detail":[{"loc":["body","text"],"msg":"Field required","input":{"secret":1}}]}', "application/json", "body.text: Field required"],
        [
            "13 CDN HTML",
            524,
            "<!DOCTYPE html>\n<html><head><title>524: A timeout occurred</title>",
            "text/html; charset=UTF-8",
            "<!DOCTYPE html>\\n<html><head><title>524: A timeout occurred</title>",
        ],
        ["L11 live plain text", 404, "Nothing matches the given URI", "text/plain; charset=utf-8", "Nothing matches the given URI"],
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
        // 400 entries stay under the 64 KiB the message reads; see "size and failures".
        const entries = Array.from({ length: 400 }, (_, i) => ({ type: "int_parsing", loc: [i], msg: one, input: SECRET }));
        const error = await json({ detail: entries });
        const shown = reason(error).split(" (and ")[0]!.split("; ");
        expect(shown[0]).toBe(`0: ${one}`);
        expect(reason(error).endsWith(` (and ${400 - shown.length} more)`)).toBe(true);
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
        const entries = [{ loc: ["a"], msg: "short", input: SECRET }, { loc: ["b"], msg: "é你".repeat(10_000), input: SECRET }];
        for (let i = 0; i < 400; i++) {
            entries.push({ loc: ["body", String(i)], msg: "Field required", input: SECRET });
        }
        const error = await json({ detail: entries });
        expect(reason(error)).toBe("a: short (and 401 more)");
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

    it("keeps text at the limit whole", async () => {
        expect(reason(await raw(503, "t".repeat(LIMIT), "text/plain"))).toBe("t".repeat(LIMIT));
        expect(reason(await raw(503, "t".repeat(LIMIT + 1), "text/plain"))).toBe(`${"t".repeat(LIMIT - 1)}…`);
    });

    it("cuts a long HTML page to one line, and keeps the body whole", async () => {
        const html = `<!DOCTYPE html>\n<html>\n<head><title>524: A timeout occurred</title></head>\n<body>\n${"<div>filler</div>\n".repeat(400)}</body></html>`;
        const error = await raw(524, html, "text/html; charset=UTF-8");
        expect(reason(error).startsWith("<!DOCTYPE html>\\n<html>\\n")).toBe(true);
        expect(reason(error).endsWith("…")).toBe(true);
        oneLine(error);
        expect(error.body).toBe(html);
    });

    it("trims plain text before it is bounded", async () => {
        const text = `${" \r\n".repeat(200)}upstream unavailable${"\n".repeat(50)}`;
        const error = await raw(503, text, "text/plain");
        expect(reason(error)).toBe("upstream unavailable");
        expect(error.body).toBe(text);
    });
});

describe("the status phrase", () => {
    it("uses the reason the server sent", async () => {
        expect((await raw(529, JSON.stringify([{ loc: [], msg: "" }]), "application/json", "Upstream overloaded")).message).toBe(
            "HTTP 529: Upstream overloaded",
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

describe("which bodies are shown as text", () => {
    it.each(["text/plain", "text/plain; charset=utf-8", "text/html; charset=UTF-8", "TEXT/Plain", "text/plain; charset=us-ascii"])(
        "shows text declared as %s",
        async (contentType) => {
            expect(reason(await raw(503, "upstream unavailable", contentType))).toBe("upstream unavailable");
        },
    );

    it.each([
        ['{"detail": [{"input": "x"', "text/plain"],
        ["[upstream] queue is full; retry after 10 s", "text/plain"],
        ['"quoted"', "text/plain"],
        ["42", "text/plain"],
        ["-1.5e3", "text/plain"],
        ["true", "text/plain"],
        ["null", "text/html"],
        [" \r\n\t ", "text/plain"],
        ["a\u0000b", "text/plain"],
        ["a﻿b", "text/plain"],
    ])("gives the status phrase for %j as %s", async (body, contentType) => {
        expect(reason(await raw(503, body, contentType))).toBe("Service Unavailable");
    });

    it("gives the status phrase for invalid UTF-8 and a declared legacy charset with non-ASCII text", async () => {
        expect(reason(await raw(503, Buffer.from([0x68, 0xff, 0x69]), "text/plain"))).toBe("Service Unavailable");
        expect(reason(await raw(402, Buffer.from('Crédit épuisé', "latin1"), "text/plain; charset=latin-1"))).toBe(
            "Payment Required",
        );
        expect(reason(await raw(503, "plain ascii", "text/plain; charset=iso-8859-1"))).toBe("plain ascii");
        expect(reason(await raw(503, "plain ascii", "text/plain; charset=utf-16"))).toBe("Service Unavailable");
    });

    it.each(["\n", "\f", "\v", "\u001c", " ", " ", " ", "　", "\f \n", "  \f\r\n　", "﻿\f", "\f﻿ "])(
        "never shows input after leading whitespace %j",
        async (lead) => {
            const body = `${lead}${JSON.stringify({ detail: [{ type: "missing", loc: ["text"], msg: "Field required", input: SECRET }] })}`;
            for (const contentType of ["text/plain", "text/html; charset=utf-8"]) {
                const error = await raw(422, body, contentType);
                inputFree(error);
                expect(["text: Field required", "Unprocessable Entity"]).toContain(reason(error));
            }
        },
    );

    it("reads JSON sent as text by its known fields", async () => {
        expect(reason(await raw(400, '{"message":"from text"}', "text/plain"))).toBe("from text");
        expect(reason(await raw(400, '﻿{"message":"after a mark"}', "text/plain"))).toBe("after a mark");
    });

    it.each([
        ["application/msgpack", Buffer.concat([Buffer.from([0x81, 0xa5]), Buffer.from("input"), Buffer.from([0xb6]), Buffer.from(SECRET)])],
        ["application/x-msgpack", Buffer.from(`\u0081${SECRET}`)],
        ["application/octet-stream", Buffer.from(SECRET)],
        ["text/event-stream", `event: error\ndata: ${JSON.stringify({ detail: [{ loc: ["text"], msg: "x", input: SECRET }] }).slice(0, -2)}\n\n`],
        ["text/csv", `input,${SECRET}`],
        ["text/xml", `<input>${SECRET}</input>`],
        ["text/markdown", SECRET],
        ["text/plainx", SECRET],
    ])("does not show a %s body", async (contentType, body) => {
        const error = await raw(422, body, contentType);
        expect(reason(error)).toBe("Unprocessable Entity");
        inputFree(error);
        expect(String(error.body)).toContain(SECRET.slice(0, 10));
    });

    it("does not show a body without a Content-Type", async () => {
        const error = await errorFor({ status: 422, body: `input=${SECRET}`, headers: {} });
        expect(reason(error)).toBe("Unprocessable Entity");
        expect(error.body).toBe(`input=${SECRET}`);
    });

    it("does not show JSON that does not parse, whatever its JSON type", async () => {
        for (const contentType of ["application/json", "application/problem+json", "application/custom+json"]) {
            const error = await raw(400, `{"message": "oops", "input": "${SECRET}`, contentType);
            expect(reason(error)).toBe("Bad Request");
            inputFree(error);
        }
    });

    it.each([
        [["Content-Type", "text/plain"], ["Content-Type", "application/msgpack"]],
        [["Content-Type", "application/msgpack"], ["Content-Type", "text/plain"]],
        [["Content-Type", "text/plain"], ["Content-Type", "text/plain"]],
        [["Content-Type", "text/plain, application/msgpack"]],
        [["Content-Type", "text/html; charset=utf-8, application/msgpack"]],
    ] as [string, string][][])("does not show a body under ambiguous headers %j", async (...headers) => {
        const error = await errorFor({ status: 422, body: `input=${SECRET}`, headers });
        expect(reason(error)).toBe("Unprocessable Entity");
        inputFree(error);
    });

    it.each([
        'text/plain; note="west,east"',
        'text/plain; note="a\\",b"',
        'text/html; charset=utf-8; note=",,"',
        'text/plain; note=""',
        "text/plain ; charset=utf-8 ",
        'text/plain; a=b ;c="d"',
    ])("reads %s as one type", async (contentType) => {
        expect(reason(await raw(503, "Queue full. Retry in 10 seconds.", contentType))).toBe("Queue full. Retry in 10 seconds.");
    });

    it.each([
        'text/plain; note="west", application/msgpack',
        'text/plain; note="a\\"", application/msgpack',
        'text/plain; note="never closed, application/msgpack',
        "text/plain, text/html",
        'text/plain; note=west", application/json, east"',
        'text/plain; note=we"st',
        'text/plain; note="a"b"',
        "text/plain; note=",
        "text/plain; =x",
        "text/plain; note",
        "text/plain; charset = utf-8",
        "text/plain/x",
        "text",
        "text/plain;;charset=utf-8",
        "text/plain;",
        "text/plain; ;",
        `text/plain; note="${"a".repeat(300)}"`,
    ])("does not read %s as one readable type", async (contentType) => {
        expect(reason(await raw(503, "Queue full.", contentType))).toBe("Service Unavailable");
    });

    it("checks a long adversarial Content-Type in linear time", () => {
        const values = [
            `text/plain${" ".repeat(100_000)}x`,
            `text/plain;${" a=b;".repeat(50_000)}`,
            `text/plain; a="${"\\\\".repeat(50_000)}`,
            `${"a".repeat(100_000)}/`,
        ];
        for (const value of values) {
            const start = performance.now();
            const message = httpErrorMessage(503, "Queue full.", {
                headers: new Headers({ "content-type": value }),
                redirected: false,
                status: 503,
                statusText: "",
                type: "basic",
                url: "",
            });
            expect(message).toBe("HTTP 503: Service Unavailable");
            expect(performance.now() - start).toBeLessThan(50);
        }
    });
});

describe("size and failures", () => {
    it("does not read a JSON body above 64 KiB", async () => {
        const body = { message: "found", pad: "x".repeat(70 * 1024) };
        const error = await json(body, 400);
        expect(reason(error)).toBe("Bad Request");
        expect(error.body).toEqual(body);
        const small = await json({ message: "found", pad: "x".repeat(60 * 1024) }, 400);
        expect(reason(small)).toBe("found");
    });

    it("does not parse a text body above 64 KiB, and still checks it for JSON", async () => {
        const json70k = JSON.stringify({ message: "never", pad: "x".repeat(70 * 1024) });
        expect(reason(await raw(503, json70k, "text/plain"))).toBe("Service Unavailable");
        const text70k = `upstream unavailable ${"x".repeat(70 * 1024)}`;
        expect(reason(await raw(503, text70k, "text/plain")).startsWith("upstream unavailable")).toBe(true);
    });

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
        const badHeaders = {
            get headers(): Headers {
                throw new Error("boom");
            },
            redirected: false,
            status: 503,
            statusText: "Unavailable",
            type: "basic" as const,
            url: "",
        };
        expect(httpErrorMessage(503, "x", badHeaders)).toBe("HTTP 503: Unavailable");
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

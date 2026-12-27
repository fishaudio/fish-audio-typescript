/// <reference types="node" />
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
    APIError,
    BadRequestError,
    FishAudioClient,
    FishAudioError,
    FishAudioTimeoutError,
    ForbiddenError,
    NotFoundError,
    PaymentRequiredError,
    ServerError,
    TooManyRequestsError,
    UnauthorizedError,
    UnprocessableEntityError,
    TooEarlyError,
} from "../src/index.js";
import { gzipSync } from "node:zlib";

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

const servers: Server[] = [];

afterEach(async () => {
    for (const server of servers.splice(0)) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
});

async function serve(handler: Handler): Promise<FishAudioClient> {
    const server = createServer((request, response) => {
        // Read the request body first, so the client never sees a reset.
        request.resume();
        request.on("end", () => handler(request, response));
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return new FishAudioClient({ apiKey: "key", baseUrl: `http://127.0.0.1:${port}` });
}

function answer(status: number, body: string, contentType = "application/json"): Handler {
    return (_request, response) => {
        response.writeHead(status, { "Content-Type": contentType, "X-Fish-Trace-Id": "trace-1" });
        response.end(body);
    };
}

/** The error a request rejects with. */
async function failure(promise: Promise<unknown>): Promise<FishAudioError> {
    try {
        await promise;
    } catch (error) {
        return error as FishAudioError;
    }
    throw new Error("the request did not fail");
}

const NO_RETRY = { maxRetries: 0 };

describe("HTTP status errors", () => {
    it.each([
        [400, BadRequestError, { message: "Reference not found", status: 400 }, "HTTP 400: Reference not found"],
        [401, UnauthorizedError, { status: 401, message: "Invalid token" }, "HTTP 401: Invalid token. Check your API key: the SDK reads it from the apiKey option or the FISH_API_KEY environment variable."],
        [402, PaymentRequiredError, { status: 402, message: "Insufficient API credit" }, "HTTP 402: Insufficient API credit"],
        [403, ForbiddenError, { status: 403, message: "Forbidden" }, "HTTP 403: Forbidden"],
        [404, NotFoundError, { status: 404, message: "Model not found" }, "HTTP 404: Model not found"],
        [
            422,
            UnprocessableEntityError,
            {
                status: 422,
                message: "page_size: Must be at least 1",
                errors: [{ field: "page_size", in: "query", code: "out_of_range", message: "Must be at least 1" }],
            },
            "HTTP 422: page_size: Must be at least 1",
        ],
        [429, TooManyRequestsError, { status: 429, message: "Too many requests" }, "HTTP 429: Too many requests"],
        [500, ServerError, { message: "Internal error" }, "HTTP 500: Internal error"],
        [503, ServerError, { message: "Unavailable" }, "HTTP 503: Unavailable"],
    ] as const)("%i is a %O with the API's reason", async (status, cls, body, message) => {
        const fish = await serve(answer(status, JSON.stringify(body)));
        const error = await failure(fish.voices.get("abc", NO_RETRY));

        expect(error).toBeInstanceOf(cls);
        expect(error).toBeInstanceOf(APIError);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error.message).toBe(message);
        expect(error.name).toBe(cls.name);
        expect(error.statusCode).toBe(status);
        expect(error.body).toEqual(body);
        expect(error.rawResponse?.status).toBe(status);
        expect(error.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
    });

    it("uses `detail` when the body has no `message`", async () => {
        const fish = await serve(answer(400, JSON.stringify({ detail: "Bad text" })));
        expect((await failure(fish.voices.get("abc"))).message).toBe("HTTP 400: Bad text");
    });

    it("lists a validation `detail` list by field", async () => {
        const body = { detail: [{ loc: ["body", "voices"], msg: "Field required", type: "missing" }, { loc: [], msg: "Other" }] };
        const fish = await serve(answer(422, JSON.stringify(body)));
        const error = await failure(fish.voices.get("abc"));
        expect(error).toBeInstanceOf(UnprocessableEntityError);
        expect(error.message).toBe("HTTP 422: body.voices: Field required; Other");
    });

    it("prefers `message` to `detail`", async () => {
        const fish = await serve(answer(400, JSON.stringify({ message: "From message", detail: "From detail" })));
        expect((await failure(fish.voices.get("abc"))).message).toBe("HTTP 400: From message");
    });

    it("gives `error` when the body has no `message` or `detail`, and the status phrase for other JSON", async () => {
        const fish = await serve(answer(400, JSON.stringify({ error: "x" })));
        expect((await failure(fish.voices.get("abc"))).message).toBe("HTTP 400: x");
        const other = await serve(answer(400, JSON.stringify({ status: 400 })));
        expect((await failure(other.voices.get("abc"))).message).toBe("HTTP 400: Bad Request on GET /model/{voice_id}");
    });

    it("keeps a text body in body, gives the status phrase, and another status as APIError", async () => {
        const fish = await serve(answer(415, "Entity body in unsupported format", "text/plain; charset=utf-8"));
        const error = await failure(fish.voices.get("abc"));
        expect(error.constructor).toBe(APIError);
        expect(error.name).toBe("APIError");
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error.message).toBe("HTTP 415: Unsupported Media Type on GET /model/{voice_id}");
        expect(error.statusCode).toBe(415);
        expect(error.body).toBe("Entity body in unsupported format");
    });

    it("gives the status text for an empty body", async () => {
        const fish = await serve(answer(500, ""));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error).toBeInstanceOf(ServerError);
        expect(error.message).toBe("HTTP 500: Internal Server Error on GET /model/{voice_id}");
    });

    it("keeps the status of a JSON response whose body does not parse", async () => {
        const fish = await serve(answer(502, "<html>Bad gateway</html>"));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error).toBeInstanceOf(ServerError);
        expect(error.statusCode).toBe(502);
        expect(error.body).toBe("<html>Bad gateway</html>");
        expect(error.message).toBe("HTTP 502: Bad Gateway on GET /model/{voice_id}");
    });

    it("names the call when the answer is a page that is not the API's, as from a wrong baseUrl", async () => {
        const page = "<!DOCTYPE html>\n<html><head><title>404</title></head><body>Cannot GET /api/fsh/model</body></html>";
        const fish = await serve(answer(404, page, "text/html; charset=utf-8"));
        const calls: Array<[string, () => Promise<unknown>]> = [
            ["GET /model", () => fish.voices.search({ title: "x" }, NO_RETRY)],
            ["GET /model/{voice_id}", () => fish.voices.get("abc", NO_RETRY)],
            ["GET /wallet/self/api-credit", () => fish.user.get_api_credit(NO_RETRY)],
            ["POST /v1/tts", () => fish.textToSpeech.convert({ text: "Hi" }, "s2.1-pro", NO_RETRY)],
            ["DELETE /model/{voice_id}", () => fish.voices.delete("abc", NO_RETRY)],
        ];
        for (const [endpoint, call] of calls) {
            const error = await failure(call());
            // Same class and fields as before; only the message names the call.
            expect([endpoint, error.constructor, error.message]).toEqual([endpoint, NotFoundError, `HTTP 404: Not Found on ${endpoint}`]);
            expect(error.statusCode).toBe(404);
            expect(error.body).toBe(page);
        }
        // A path the caller gives client.request() stays on one bounded line.
        const odd = await failure(fish.request("GET", `/model\n/x${"y".repeat(300)}`, { maxRetries: 0 }));
        expect(odd.message).toMatch(/^HTTP 404: Not Found on GET \/model\\u000a\/xy+…$/);
        expect(odd.message.length).toBeLessThan(260);
        // The API's own reason is not changed.
        const api = await serve(answer(404, JSON.stringify({ status: 404, message: "Model not found" })));
        expect((await failure(api.voices.get("abc", NO_RETRY))).message).toBe("HTTP 404: Model not found");
    });

    it("maps every HTTP method the same way", async () => {
        const fish = await serve(answer(404, JSON.stringify({ status: 404, message: "Model not found" })));
        const audio = new File([new Uint8Array(1)], "a.wav");
        const calls: Array<[string, () => Promise<unknown>]> = [
            ["voices.search", () => fish.voices.search({})],
            ["voices.get", () => fish.voices.get("abc")],
            ["voices.delete", () => fish.voices.delete("abc")],
            ["voices.update", () => fish.voices.update("abc", { title: "x" })],
            ["voices.ivc.create", () => fish.voices.ivc.create({ title: "x", voices: [audio] })],
            ["textToSpeech.convert", () => fish.textToSpeech.convert({ text: "hi" }, "s2.1-pro")],
            ["speechToText.convert", () => fish.speechToText.convert({ audio, model: "transcribe-2-pro" })],
            ["user.get_api_credit", () => fish.user.get_api_credit()],
            ["user.get_package", () => fish.user.get_package()],
        ];
        for (const [name, call] of calls) {
            const error = await failure(call());
            expect([name, error instanceof NotFoundError, error.message]).toEqual([name, true, "HTTP 404: Model not found"]);
        }
    });

    it("still retries 429 and 5xx twice by default", async () => {
        let requests = 0;
        const fish = await serve((request, response) => {
            requests++;
            answer(503, JSON.stringify({ message: "Unavailable" }))(request, response);
        });
        const error = await failure(fish.voices.get("abc"));
        expect(error).toBeInstanceOf(ServerError);
        expect(requests).toBe(3);
    }, 15_000);
});

describe("timeouts", () => {
    /** A server that accepts requests and never answers. */
    const silent: Handler = () => {};

    it("throws FishAudioTimeoutError on a timeout", async () => {
        const fish = await serve(silent);
        const error = await failure(fish.voices.search({}, { timeoutInSeconds: 0.2, maxRetries: 0 }));
        expect(error).toBeInstanceOf(FishAudioTimeoutError);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error.name).toBe("TimeoutError");
        expect(error.message).toBe("GET /model did not answer within 0.2 s. Pass a larger timeoutInSeconds to wait longer.");
        // The placeholder for a request without a response, as before the move to the shared core.
        expect(error.rawResponse?.status).toBe(499);
    });
});

describe("what the SDK classifies itself", () => {
    it("reports a header function's own TimeoutError as that error, not as a request timeout", async () => {
        let requests = 0;
        const fish = await serve((request, response) => {
            requests++;
            answer(200, "{}")(request, response);
        });
        const error = await failure(
            fish.voices.get("abc", {
                headers: {
                    "X-Token": () => {
                        throw new DOMException("The token service timed out.", "TimeoutError");
                    },
                },
            }),
        );
        expect(error).not.toBeInstanceOf(FishAudioTimeoutError);
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error.message).toBe("The token service timed out.");
        expect(requests).toBe(0);
    });
});

describe("error bodies", () => {
    it("keeps the status, headers and read error when the body cannot be read", async () => {
        const fish = await serve((_request, response) => {
            response.writeHead(502, { "Content-Type": "application/json", "Content-Encoding": "gzip", "X-Fish-Trace-Id": "trace-1" });
            // Valid gzip header, then garbage.
            response.end(Buffer.concat([gzipSync("{}").subarray(0, 10), Buffer.from("not gzip at all")]));
        });
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error).toBeInstanceOf(ServerError);
        expect(error.statusCode).toBe(502);
        expect(error.body).toBeUndefined();
        expect(error.cause).toBeInstanceOf(Error);
        expect(error.message).toBe("HTTP 502: Bad Gateway on GET /model/{voice_id}");
        expect(error.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
    });

    it("reads an unlabelled text body as text, and gives the status phrase as its message", async () => {
        const fish = await serve((_request, response) => {
            response.writeHead(502);
            response.end("Bad gateway");
        });
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error).toBeInstanceOf(ServerError);
        expect(error.body).toBe("Bad gateway");
        expect(error.message).toBe("HTTP 502: Bad Gateway on GET /model/{voice_id}");
    });

    it("reads an unlabelled JSON body as JSON", async () => {
        const fish = await serve((_request, response) => {
            response.writeHead(404);
            response.end('{"message":"Model not found"}');
        });
        const error = await failure(fish.voices.get("abc"));
        expect(error.body).toEqual({ message: "Model not found" });
        expect(error.message).toBe("HTTP 404: Model not found");
    });

    it.each(["application/custom+json", "application/vnd.fish+json", "application/problem+json"])(
        "reads a %s body as JSON",
        async (contentType) => {
            const fish = await serve(answer(400, JSON.stringify({ message: "reason" }), contentType));
            const error = await failure(fish.voices.get("abc"));
            expect(error.body).toEqual({ message: "reason" });
            expect(error.message).toBe("HTTP 400: reason");
        },
    );

    it("keeps a +json body that does not parse as text", async () => {
        const fish = await serve(answer(502, "<html>down</html>", "application/custom+json"));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error).toBeInstanceOf(ServerError);
        expect(error.body).toBe("<html>down</html>");
    });

    it("throws TooEarlyError for 425", async () => {
        const fish = await serve(answer(425, JSON.stringify({ message: "Too early" })));
        const error = await failure(fish.voices.get("abc"));
        expect(error).toBeInstanceOf(TooEarlyError);
        expect(error.message).toBe("HTTP 425: Too early");
    });
});

describe("error classes", () => {
    it("can be subclassed", () => {
        class AppQuota extends TooManyRequestsError {}
        class AppError extends FishAudioError {}
        class AppTimeout extends FishAudioTimeoutError {}
        class AppServer extends ServerError {}

        const quota = new AppQuota({ message: "slow down" });
        expect(quota).toBeInstanceOf(AppQuota);
        expect(quota).toBeInstanceOf(TooManyRequestsError);
        expect(quota).toBeInstanceOf(FishAudioError);
        expect(quota.message).toBe("HTTP 429: slow down");
        expect(new AppError({ message: "x" })).toBeInstanceOf(AppError);
        expect(new AppTimeout("x")).toBeInstanceOf(AppTimeout);
        expect(new AppServer(503)).toBeInstanceOf(AppServer);
    });

    it("builds the message from the reason without serializing the body", () => {
        const body = {
            message: "Model not found",
            toJSON(): never {
                throw new Error("the body was serialized");
            },
        };
        const error = new NotFoundError(body);
        expect(error.message).toBe("HTTP 404: Model not found");
        expect(error.body).toBe(body);
        expect(error.statusCode).toBe(404);
    });
});

describe("odd bodies never cost the error", () => {
    it.each([
        ["an object in loc", { detail: [{ loc: ["body", { x: 1 }], msg: "Field required" }] }, "HTTP 422: Field required"],
        ["errors that is not an array", { status: 422, message: "Bad page", errors: "nope" }, "HTTP 422: Bad page"],
        ["message that is an object", { message: { text: "x" } }, "HTTP 422: Unprocessable Entity on GET /model/{voice_id}"],
        ["detail of mixed items", { detail: [null, 3, "plain", { msg: 5 }] }, "HTTP 422: Unprocessable Entity on GET /model/{voice_id}"],
    ])("keeps the 422 class, status and trace header with %s", async (_name, body, message) => {
        const fish = await serve(answer(422, JSON.stringify(body)));
        const error = await failure(fish.voices.get("abc"));
        expect(error).toBeInstanceOf(UnprocessableEntityError);
        expect(error.statusCode).toBe(422);
        expect(error.message).toBe(message);
        expect(error.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
    });
});

describe("retries", () => {
    it("waits and retries after a 429", async () => {
        let requests = 0;
        const fish = await serve((_request, response) => {
            requests++;
            response.writeHead(requests === 1 ? 429 : 200, { "Content-Type": "application/json", "Retry-After": "1" });
            response.end(JSON.stringify(requests === 1 ? { message: "slow down" } : { _id: "abc" }));
        });
        const started = Date.now();
        const voice = await fish.voices.get("abc", { abortSignal: new AbortController().signal });
        expect(voice._id).toBe("abc");
        expect(requests).toBe(2);
        expect(Date.now() - started).toBeGreaterThanOrEqual(950);
    });

    it.each([
        ["a header of 400 digits, with a wait in the body", "9".repeat(400), '{"retry_after":0}', 0],
        ["a header of 400 digits alone", "9".repeat(400), "{}", undefined],
        ["1e999 in the body", undefined, '{"retry_after":1e999}', undefined],
    ])("a wait too large for a number is ignored, and the read is sent again: %s", async (_name, header, body, expected) => {
        let requests = 0;
        let ok = false;
        const fish = await serve((_request, response) => {
            requests++;
            response.writeHead(ok ? 200 : 503, { "Content-Type": "application/json", ...(header ? { "Retry-After": header } : {}) });
            response.end(ok ? '{"_id":"abc"}' : body);
            ok = true;
        });
        expect((await fish.voices.get("abc"))._id).toBe("abc");
        expect(requests).toBe(2);
        ok = false;
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error.retryAfter).toBe(expected);
    });

    it("nor does an X-RateLimit-Reset too large for a number next to it stop the resend", async () => {
        const headers = { "Retry-After": "9".repeat(400), "X-RateLimit-Reset": "9".repeat(400) };
        let requests = 0;
        const fish = await serve((_request, response) => {
            requests++;
            response.writeHead(requests === 2 ? 200 : 503, { "Content-Type": "application/json", ...(requests === 2 ? {} : headers) });
            response.end(requests === 2 ? '{"_id":"abc"}' : "{}");
        });
        expect((await fish.voices.get("abc"))._id).toBe("abc");
        expect(requests).toBe(2);
        expect((await failure(fish.voices.get("abc", NO_RETRY))).retryAfter).toBeUndefined();
    });

    it("text to speech is sent again too after a Retry-After too large for a number", async () => {
        let requests = 0;
        const fish = await serve((_request, response) => {
            requests++;
            response.writeHead(requests === 1 ? 503 : 200, requests === 1 ? { "Retry-After": "9".repeat(400) } : { "Content-Type": "audio/mpeg" });
            response.end(requests === 1 ? undefined : "audio");
        });
        await fish.textToSpeech.convert({ text: "hi" }, "s3-pro");
        expect(requests).toBe(2);
    });
});

/** Answers with a JSON body and only the given headers. */
function answerWith(status: number, body: unknown, headers: Record<string, string | string[]>): Handler {
    return (_request, response) => {
        response.writeHead(status, { "Content-Type": "application/json", ...headers });
        response.end(JSON.stringify(body));
    };
}

describe("the trace id and the error code", () => {
    it.each([
        ["the header", { status: 401, message: "Invalid Token" }, { "X-Fish-Error-Code": "invalid_api_key" }, "invalid_api_key"],
        ["the header before the body", { code: "body_code" }, { "X-Fish-Error-Code": "header_code" }, "header_code"],
        ["`code` in the body", { code: "invalid_audio", message: "Could not decode" }, {}, "invalid_audio"],
        ["`reason` in the body", { reason: "concurrency_limit", message: "x" }, {}, "concurrency_limit"],
        ["`reason` before `code`, as `reason` does", { reason: "a_reason", code: "a_code" }, {}, "a_reason"],
        ["`code` when `reason` is empty", { reason: "", code: "a_code" }, {}, "a_code"],
        ["the body when the header is empty", { code: "a_code" }, { "X-Fish-Error-Code": "" }, "a_code"],
        ["`code` when `reason` is not a plain token", { reason: "denied\nBearer x", code: "a_code" }, {}, "a_code"],
        ["not a lone surrogate", { reason: "\ud800" }, {}, undefined],
        ["not a code with a line break after it", { code: "a_code\n" }, {}, undefined],
        ["at most 64 characters", { code: "a".repeat(64) }, {}, "a".repeat(64)],
        ["not longer", { code: "a".repeat(65) }, {}, undefined],
        ["the body when the header is not a plain token", { code: "a_code" }, { "X-Fish-Error-Code": "two words" }, "a_code"],
        ["the body when it is not labelled JSON", { reason: "a_reason" }, { "Content-Type": "text/plain" }, "a_reason"],
    ])("errorCode is %s", async (_name, body, headers, expected) => {
        const fish = await serve(answerWith(400, body, { "X-Fish-Trace-Id": "trace-1", ...headers }));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error.errorCode).toBe(expected);
        expect(error.traceId).toBe("trace-1");
    });

    it.each([
        ["a trailing space", "trace-1 ", "invalid_api_key "],
        ["a trailing tab", "trace-1\t", "invalid_api_key\t"],
        ["spaces and tabs on both sides", " \ttrace-1 \t", "\t invalid_api_key\t "],
    ])("a trace id and code header with %s are read without it, as Python and Go do", async (_name, traceId, code) => {
        const fish = await serve(answerWith(401, {}, { "X-Fish-Trace-Id": traceId, "X-Fish-Error-Code": code }));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect([error.traceId, error.errorCode]).toEqual(["trace-1", "invalid_api_key"]);
    });

    it("a header sent twice, the second time with only a tab, counts as missing", () => {
        // A fetch of your own may keep that tab; Node's does not.
        const rawResponse = { headers: { get: () => "trace-1, \t" } } as never;
        expect(new FishAudioError({ rawResponse }).traceId).toBeUndefined();
    });

    it("a trace id and code header sent twice, the second time empty, count as missing", async () => {
        const fish = await serve(answerWith(401, {}, { "X-Fish-Trace-Id": ["trace-1", ""], "X-Fish-Error-Code": ["a_code", ""] }));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect([error.traceId, error.errorCode]).toEqual([undefined, undefined]);
    });

    it("a long run of spaces inside a header is refused in linear time", () => {
        const spaces = " ".repeat(200_000);
        const started = performance.now();
        for (const value of [`a${spaces}b`, `${spaces}a b${spaces}`, spaces]) {
            const rawResponse = { headers: { get: () => value } } as unknown as ConstructorParameters<typeof FishAudioError>[0]["rawResponse"];
            expect(new FishAudioError({ message: "m", rawResponse }).traceId).toBeUndefined();
        }
        expect(performance.now() - started).toBeLessThan(2_000);
    });

    it("a JSON body labelled text keeps its body, message and reason as they were", async () => {
        const fish = await serve(answerWith(403, { reason: "a_reason", message: "m" }, { "Content-Type": "text/plain" }));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect([error.body, error.reason]).toEqual(['{"reason":"a_reason","message":"m"}', undefined]);
        expect(error.message).toBe("HTTP 403: Forbidden on GET /model/{voice_id}");
        expect(error.errorCode).toBe("a_reason");
    });

    it.each([["too long", "t".repeat(129)], ["sent twice", ["a", "b"]]])("a trace id or code header that is %s is not one", async (_name, value) => {
        const fish = await serve(answerWith(400, {}, { "X-Fish-Trace-Id": value, "X-Fish-Error-Code": value } as never));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect("traceId" in error || "errorCode" in error).toBe(false);
    });

    it("an error built by hand reads each field of its body once, and one that throws costs no other", () => {
        const reads: string[] = [];
        const error = new NotFoundError({
            message: "bad",
            get reason() {
                reads.push("reason");
                if (reads.length > 1) throw new Error("again");
                return "missing";
            },
            get code() {
                throw new Error("never");
            },
            request_id: "r",
            retry_after: 15,
        } as never);
        expect(reads).toEqual(["reason"]);
        expect([error.reason, error.errorCode, error.requestId, error.retryAfter]).toEqual(["missing", "missing", "r", 15]);
    });

    it("neither is a field of an error whose response has none", async () => {
        const fish = await serve(answerWith(404, { status: 404, message: "Model not found", code: 7 }, {}));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error).toBeInstanceOf(NotFoundError);
        expect("errorCode" in error).toBe(false);
        expect("traceId" in error).toBe(false);
    });

    it("the trace id is set on a success whose body is not what the call returns", async () => {
        const fish = await serve(answer(200, "[1]"));
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error.constructor).toBe(APIError);
        expect(error.statusCode).toBe(200);
        expect(error.traceId).toBe("trace-1");
    });

    it("an error without a response has neither, and is not an APIError", async () => {
        const fish = new FishAudioClient({ apiKey: "key", baseUrl: "http://127.0.0.1:1" });
        const error = await failure(fish.voices.get("abc", NO_RETRY));
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error).not.toBeInstanceOf(APIError);
        expect("traceId" in error).toBe(false);
        expect("errorCode" in error).toBe(false);
    });
});

// Code written before APIError, traceId and errorCode: every line of it is one a user has today.
it("code that catches the classes and reads the fields from before still works", async () => {
    const fish = await serve(answerWith(401, { message: "Invalid Token" }, { "X-Fish-Trace-Id": "t", "X-Fish-Error-Code": "c" }));
    const seen: string[] = [];
    try {
        await fish.voices.get("abc", NO_RETRY);
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            seen.push(error.name, String(error.statusCode), JSON.stringify(error.body));
        }
        if (error instanceof FishAudioError && !(error instanceof FishAudioTimeoutError)) {
            seen.push(error.rawResponse!.headers.get("x-fish-trace-id")!, error.rawResponse!.headers.get("x-fish-error-code")!);
        }
        seen.push((error as Error).message);
    }
    expect(seen).toEqual(["UnauthorizedError", "401", '{"message":"Invalid Token"}', "t", "c", "HTTP 401: Invalid Token"]);
    // The classes are still made by hand, for a caller's own tests.
    expect(new UnauthorizedError({ message: "x" }).message).toBe("HTTP 401: x");
    expect(new NotFoundError({ message: "x" }).statusCode).toBe(404);
    expect(new ServerError(503, { message: "x" }).statusCode).toBe(503);
    expect(new FishAudioError({ message: "x", statusCode: 418 }).name).toBe("Error");
});

it("an empty `reason` stays as it was, so what is sent again does not change", async () => {
    let requests = 0;
    const fish = await serve((request, response) => {
        requests++;
        answerWith(409, { reason: "", code: "idempotency_key_conflict", retry_after: 0 }, {})(request, response);
    });
    const error = await failure(fish.agents.calls.create({ agent_id: "a", to: "+1" } as never));
    expect(requests).toBe(1);
    expect(error.reason).toBe("");
    expect(error.errorCode).toBe("idempotency_key_conflict");
});

it("headers that cannot give the error code do not cost the error its other fields", () => {
    const headers = new Headers({ "x-fish-trace-id": "t", "retry-after": "3" });
    const get = headers.get.bind(headers);
    headers.get = (name) => {
        if (name === "x-fish-error-code") throw new Error("unreadable");
        return get(name);
    };
    const error = new APIError(409, { reason: "r", request_id: "q" }, { headers, status: 409, statusText: "" } as never);
    expect([error.reason, error.requestId, error.retryAfter, error.traceId, error.errorCode]).toEqual(["r", "q", 3, "t", "r"]);
});

describe("a caller's abort, reported as before", () => {
    /** The error every caller's abort has always given: a plain FishAudioError with the fetcher's placeholder response. */
    function expectUserAbort(error: FishAudioError): void {
        expect(error.constructor).toBe(FishAudioError);
        expect(error.name).toBe("Error");
        expect(error.message).toBe("The user aborted a request");
        expect(error.statusCode).toBeUndefined();
        expect(error.rawResponse?.status).toBe(499);
    }

    it("while waiting for the response", async () => {
        const fish = await serve(() => {});
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 50);
        expectUserAbort(await failure(fish.voices.get("abc", { abortSignal: controller.signal, ...NO_RETRY })));
    });

    it("while a success body is read", async () => {
        const controller = new AbortController();
        const fish = await serve((_request, response) => {
            response.writeHead(200, { "Content-Type": "application/json" });
            response.write('{"items": [');
            setTimeout(() => controller.abort(), 20);
        });
        expectUserAbort(await failure(fish.voices.search({}, { abortSignal: controller.signal })));
    });

    it.each([
        ["a frozen Error", () => Object.freeze(new Error("user left"))],
        ["NaN", () => NaN],
        ["no reason", () => undefined],
    ])("with %s as the reason", async (_name, reason) => {
        const fish = await serve(answer(200, "{}"));
        const signal = AbortSignal.abort(reason());
        expectUserAbort(await failure(fish.voices.get("abc", { abortSignal: signal })));
    });

    it("from the caller's own AbortSignal.timeout, which is not the SDK's timeout", async () => {
        const fish = await serve(() => {});
        const error = await failure(fish.voices.get("abc", { abortSignal: AbortSignal.timeout(50), ...NO_RETRY }));
        expect(error).not.toBeInstanceOf(FishAudioTimeoutError);
        expectUserAbort(error);
    });

    it("when a header function aborts and then throws", async () => {
        const fish = await serve(answer(200, "{}"));
        const controller = new AbortController();
        const error = await failure(
            fish.voices.get("abc", {
                abortSignal: controller.signal,
                headers: {
                    "X-Token": () => {
                        controller.abort();
                        throw new Error("no token");
                    },
                },
            }),
        );
        expectUserAbort(error);
    });

    it("during a retry wait, after the wait", async () => {
        let requests = 0;
        const fish = await serve((_request, response) => {
            requests++;
            response.writeHead(429, { "Content-Type": "application/json", "Retry-After": "1" });
            response.end(JSON.stringify({ message: "slow down" }));
        });
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 100);
        expectUserAbort(await failure(fish.voices.get("abc", { abortSignal: controller.signal })));
        expect(requests).toBe(1);
    });
});

describe("a failed response stays a failed response", () => {
    it("keeps the 502 when the caller aborts after its body broke", async () => {
        const controller = new AbortController();
        const fish = await serve((_request, response) => {
            response.writeHead(502, { "Content-Type": "application/json", "Content-Length": "100", "X-Fish-Trace-Id": "trace-1" });
            response.write('{"mess');
            setTimeout(() => {
                response.socket?.destroy();
                setImmediate(() => controller.abort());
            }, 20);
        });
        const error = await failure(fish.voices.get("abc", { abortSignal: controller.signal, ...NO_RETRY }));
        expect(error).toBeInstanceOf(ServerError);
        expect(error.statusCode).toBe(502);
        expect(error.message).toBe("HTTP 502: Bad Gateway on GET /model/{voice_id}");
        expect(error.body).toBeUndefined();
        expect(error.cause).toBeDefined();
        expect(error.rawResponse?.headers.get("x-fish-trace-id")).toBe("trace-1");
    });

    it("keeps the 502 when the caller aborts while its body arrives", async () => {
        const controller = new AbortController();
        const fish = await serve((_request, response) => {
            response.writeHead(502, { "Content-Type": "application/json", "Content-Length": "100" });
            response.write('{"mess');
            setTimeout(() => controller.abort(), 20);
        });
        const error = await failure(fish.voices.get("abc", { abortSignal: controller.signal, ...NO_RETRY }));
        expect(error).toBeInstanceOf(ServerError);
        expect(error.statusCode).toBe(502);
        // The abort is the cause.
        expect(error.cause).toBe(controller.signal.reason);
    });
});

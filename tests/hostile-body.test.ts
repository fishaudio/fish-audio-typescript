import { describe, expect, it } from "vitest";
import { statusError } from "../src/api/errors/toFishAudioError.js";
import * as sdk from "../src/index.js";

// The body and the response of an error a caller builds can do anything when they
// are read. Here every object in them is a Proxy, and every operation on one (each
// trap that `Reflect` names) is an access point: at each in turn it throws or
// revokes.

type Act = "throw once" | "throw from here on" | "revoke this" | "revoke all";
const ACTS: Act[] = ["throw once", "throw from here on", "revoke this", "revoke all"];

/** `value` with every object in it behind a Proxy that does `act` at access number `at`. */
function hostile(value: unknown, at: number, act: Act): { body: unknown; accesses: () => number } {
    let count = 0;
    const revokes: (() => void)[] = [];
    const made = new WeakMap<object, object>();
    const wrap = (target: unknown): unknown => {
        if (target === null || typeof target !== "object") {
            return target;
        }
        const known = made.get(target);
        if (known !== undefined) {
            return known;
        }
        const step = (): void => {
            const now = count++;
            if (now === at || (now > at && act === "throw from here on")) {
                if (act === "revoke this") {
                    revoke();
                } else if (act === "revoke all") {
                    revokes.forEach((each) => each());
                } else {
                    throw new Error("hostile");
                }
            }
        };
        const traps: ProxyHandler<object> = {};
        for (const trap of Object.getOwnPropertyNames(Reflect) as (keyof typeof Reflect & keyof ProxyHandler<object>)[]) {
            traps[trap] = (...args: unknown[]) => {
                step();
                const result = (Reflect[trap] as (...all: unknown[]) => unknown)(...args);
                return trap === "get" ? wrap(result) : result;
            };
        }
        const { proxy, revoke } = Proxy.revocable(target, traps);
        revokes.push(revoke);
        made.set(target, proxy);
        return proxy;
    };
    return { body: wrap(value), accesses: () => count };
}

const FIELDS = ["message", "detail", "errors", "error", "reason", "code", "retry_after", "request_id"];
const ENTRIES = [{ loc: ["body", 0], msg: "bad" }, { field: "f", message: "m" }];
const VALUES: unknown[] = ["text", 15, ENTRIES, { message: "m", code: "c" }, { code: "c" }];
const BODIES: unknown[] = [
    ENTRIES,
    ...FIELDS.flatMap((name) => VALUES.map((value) => ({ [name]: value }))),
    ...VALUES.map((value) => Object.fromEntries(FIELDS.map((name) => [name, value]))),
    { errors: ENTRIES, reason: "a_reason", code: "a_code", retry_after: 15, request_id: "r" },
];

const STATUSES = [400, 401, 402, 403, 404, 409, 418, 422, 425, 429, 500];
const HEADERS = { "x-fish-trace-id": "t", "x-fish-error-code": "h", "x-request-id": "q", "retry-after": "3" };
const response = (status: number): sdk.RawResponse => ({
    headers: new Headers(HEADERS),
    redirected: false,
    status,
    statusText: "",
    type: "basic",
    url: "https://api.example",
});

type Fields = Partial<Record<"reason" | "errorCode" | "errors" | "retryAfter" | "requestId" | "message", unknown>>;
const fieldsOf = (error: sdk.FishAudioError): Fields => ({
    reason: error.reason,
    errorCode: error.errorCode,
    errors: error.errors,
    retryAfter: error.retryAfter,
    requestId: error.requestId,
    message: error.message,
});

/** Every way an error is built from a body, with what stays known whatever the body does. */
const BUILDS: { name: string; build: (body: unknown) => sdk.FishAudioError; known: Fields }[] = [
    ...STATUSES.map((status) => ({ name: `status ${status}`, build: (body: unknown) => statusError(status, body), known: {} })),
    { name: "a message given", build: (body) => new sdk.APIError(400, body, undefined, "mine"), known: { message: "mine" } },
    {
        name: "a response given",
        build: (body) => new sdk.APIError(400, body, response(400)),
        known: { errorCode: "h", retryAfter: 3, requestId: "q" },
    },
    { name: "FishAudioError", build: (body) => new sdk.FishAudioError({ message: "mine", body }), known: {} },
];

describe("an error is built whatever its body does", () => {
    it("the builds below cover every exported class of a status", () => {
        const classes = Object.values(sdk).filter((each) => typeof each === "function" && each.prototype instanceof sdk.APIError);
        expect(classes.length).toBeGreaterThan(5);
        expect(new Set(STATUSES.map((status) => statusError(status, {}).constructor))).toEqual(new Set([sdk.APIError, ...classes]));
    });

    it.each(BUILDS)("$name", ({ build, known }) => {
        let points = 0;
        for (const plain of BODIES) {
            const calm = hostile(plain, -1, "throw once");
            // Nothing happens at access -1: the proxies alone change nothing.
            const expected = build(calm.body);
            expect(JSON.stringify(fieldsOf(expected))).toBe(JSON.stringify(fieldsOf(build(plain))));
            for (let at = 0; at < calm.accesses(); at++) {
                for (const act of ACTS) {
                    points++;
                    const { body } = hostile(plain, at, act);
                    const where = `${JSON.stringify(plain)}, ${act} at access ${at}`;
                    let error: sdk.FishAudioError;
                    try {
                        error = build(body);
                    } catch (thrown) {
                        throw new Error(`The constructor threw ${String(thrown)} for ${where}`);
                    }
                    expect(error.constructor === expected.constructor, where).toBe(true);
                    expect(error.statusCode, where).toBe(expected.statusCode);
                    expect(error.body === body, where).toBe(true);
                    expect(error.message, where).toMatch(/^(HTTP \d{3}: .|mine)/);
                    for (const [name, value] of Object.entries(known)) {
                        expect(error[name as keyof sdk.FishAudioError], where).toEqual(value);
                    }
                }
            }
        }
        expect(points).toBeGreaterThan(1000);
    });

    // A response whose every property read, and every step inside `headers.get`, is an access point too.
    const plainResponse = () => ({
        headers: {
            sent: HEADERS as Record<string, string>,
            get(name: string): string | null {
                return this.sent[name] ?? null;
            },
            entries() {
                return Object.entries(this.sent)[Symbol.iterator]();
            },
        },
        redirected: false,
        status: 400,
        statusText: "Sent",
        type: "basic",
        url: "https://api.example",
    });
    const BODY = { errors: ENTRIES, reason: "a_reason", code: "a_code", retry_after: 15, request_id: "r" };

    it.each<[string, unknown, (response: sdk.RawResponse) => sdk.FishAudioError]>([
        ...STATUSES.flatMap((status) =>
            [BODY, undefined].map((body): [string, unknown, (response: sdk.RawResponse) => sdk.FishAudioError] => [
                `status ${status}, ${body === undefined ? "no body" : "a body"}`,
                body,
                (response) => statusError(status, body, response),
            ]),
        ),
        ["a message given", BODY, (response) => new sdk.APIError(400, BODY, response, "mine")],
        ["FishAudioError", undefined, (response) => new sdk.FishAudioError({ message: "mine", rawResponse: response })],
        ["FishAudioTimeoutError", undefined, (response) => new sdk.FishAudioTimeoutError("mine", response)],
    ])("whatever its response does: %s", (_name, body, build) => {
        const calm = hostile(plainResponse(), -1, "throw once");
        const expected = build(calm.body as sdk.RawResponse);
        expect(expected.traceId).toBe("t");
        expect(calm.accesses()).toBeGreaterThan(2);
        for (let at = 0; at < calm.accesses(); at++) {
            for (const act of ACTS) {
                const response = hostile(plainResponse(), at, act).body as sdk.RawResponse;
                const where = `${act} at access ${at}`;
                let error: sdk.FishAudioError;
                try {
                    error = build(response);
                } catch (thrown) {
                    throw new Error(`The constructor threw ${String(thrown)} for ${where}`);
                }
                expect(error.constructor === expected.constructor, where).toBe(true);
                expect(error.rawResponse === response, where).toBe(true);
                expect([undefined, "t"], where).toContain(error.traceId);
                // A header that cannot be read is absent, and the body is read as without it.
                expect([error.reason, error.errors], where).toEqual([expected.reason, expected.errors]);
                expect(body === undefined ? [undefined, "h"] : ["a_reason", "h"], where).toContain(error.errorCode);
                expect(body === undefined ? [undefined, 3] : [15, 3], where).toContain(error.retryAfter);
                expect(body === undefined ? [undefined, "q"] : ["r", "q"], where).toContain(error.requestId);
                if (body !== undefined) {
                    expect(error.message, where).toBe(expected.message);
                }
                expect(error.message, where).toMatch(/^(HTTP \d{3}: .|mine)/);
            }
        }
    });

    it("the headers are read before the body, which can break the response", () => {
        const { proxy, revoke } = Proxy.revocable(response(400), {});
        const body = {
            get message() {
                revoke();
                return "bad";
            },
        };
        const error = new sdk.APIError(400, body, proxy);
        expect([error.message, error.traceId, error.errorCode, error.requestId]).toEqual(["HTTP 400: bad", "t", "h", "q"]);
    });
});

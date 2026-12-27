import type * as core from "../core/index.js";
import { codeToken, errorCodeHeader, traceIdOf, type FishAudioError } from "./FishAudioError.js";

/**
 * Sets the response fields of an error that was built with its final message
 * only, so the message is made once.
 *
 * @param codeBody - The parsed body the error code is looked for in: `body`, unless that was cut or is text the SDK did not parse.
 */
export function withResponse<E extends FishAudioError>(
    error: E,
    statusCode: number,
    body: unknown,
    rawResponse: core.RawResponse | undefined,
    codeBody: unknown,
): E {
    const { fields } = readError(statusCode, body, codeBody, rawResponse, error.message);
    return Object.assign(error, { rawResponse, statusCode, body }, fields);
}

/** Sets the response an error belongs to, with its trace id. */
export function withRawResponse<E extends FishAudioError>(error: E, rawResponse: core.RawResponse | undefined): E {
    const traceId = traceIdOf(rawResponse);
    return Object.assign(error, { rawResponse, ...(traceId !== undefined ? { traceId } : {}) });
}

type ResponseFields = { -readonly [K in "traceId" | "reason" | "errorCode" | "errors" | "retryAfter" | "requestId"]?: FishAudioError[K] };

/**
 * The message of an error and the fields its response has, and no others. This
 * is the one place an `APIError` reads its body and response, and it never
 * throws: those of an error a caller builds can do anything when they are read,
 * such as revoke themselves. Then the error keeps what was read before that, and
 * always `message`. The headers are read first, and one that cannot be read is
 * absent.
 *
 * @param codeBody - As in `withResponse`.
 * @param message - The message, when it is not made from the status and the body. One that is made
 * from them, for a response that was received, also says what to do (`nextStep`).
 */
export function readError(
    statusCode: number,
    body: unknown,
    codeBody: unknown,
    rawResponse: core.RawResponse | undefined,
    message: string | undefined,
): { message: string; fields: ResponseFields } {
    const headers = orAbsent(() => rawResponse?.headers);
    const fields = headerFields(headers);
    const statusText = orAbsent(() => rawResponse?.statusText);
    let shown = message;
    try {
        const read = readBody(body);
        shown ??= httpErrorMessage(statusCode, read, statusText);
        addBodyFields(fields, read, codeBody === body ? read : readBody(codeBody));
        if (message === undefined && headers !== undefined) {
            shown = withSentence(shown, nextStep(statusCode, read, fields.errorCode, headers));
        }
    } catch {
        // What was read before stays.
    }
    return { message: shown ?? httpErrorMessage(statusCode, undefined, statusText), fields };
}

/** The codes of a 401 that is about the API key. Others are about a one-time `ek-fish-` token or the account. */
const API_KEY_CODES = ["invalid_api_key", "missing_api_key", "unauthorized"];

/**
 * What the API's reason leaves out. A 401 about the API key: where the SDK
 * takes the key from. It needs a reason from the API: a bare status phrase
 * comes from something else, such as a proxy. A 403: the scope the key or
 * token lacks.
 */
function nextStep(
    statusCode: number,
    body: unknown,
    errorCode: string | undefined,
    headers: Pick<Headers, "get">,
): string | undefined {
    if (statusCode === 401 && hasBodyReason(body) && (errorCode === undefined || API_KEY_CODES.includes(errorCode))) {
        return "Check your API key: it comes from the apiKey option or the FISH_API_KEY environment variable.";
    }
    const scope = missingScope(statusCode, headers);
    return scope !== undefined ? `Missing scope: ${scope}.` : undefined;
}

/** The scope a 403 says the API key or token lacks: the `x-fish-required-scope` header, when it is a short plain token. */
export function missingScope(statusCode: number | undefined, headers: Pick<Headers, "get"> | undefined): string | undefined {
    return statusCode === 403 ? codeToken(headerOrNone(headers, "x-fish-required-scope")?.trim()) : undefined;
}

function withSentence(message: string, sentence: string | undefined): string {
    if (sentence === undefined) {
        return message;
    }
    return `${message}${/[.!?…]$/.test(message) ? "" : "."} ${sentence}`;
}

function orAbsent<T>(read: () => T): T | undefined {
    try {
        return read();
    } catch {
        return undefined;
    }
}

function headerFields(headers: core.RawResponse["headers"] | undefined): ResponseFields {
    const traceId = headers !== undefined ? traceIdOf({ headers }) : undefined;
    const errorCode = errorCodeHeader(headers);
    const retryAfter = retryAfterSeconds(headerOrNone(headers, "retry-after"));
    const requestId = headerOrNone(headers, "x-request-id");
    return {
        ...(traceId !== undefined ? { traceId } : {}),
        ...(errorCode !== undefined ? { errorCode } : {}),
        ...(retryAfter !== undefined ? { retryAfter } : {}),
        ...(requestId !== undefined ? { requestId } : {}),
    };
}

/** Adds what the body has. A header that is there comes first. */
function addBodyFields(fields: ResponseFields, body: unknown, codeBody: unknown): void {
    // `reason` stays as sent, also when empty, since what is sent again depends on it.
    const reason = [field(body, "reason"), field(body, "code")].find((value) => typeof value === "string");
    if (typeof reason === "string") {
        fields.reason = reason;
    }
    const errorCode = fields.errorCode ?? codeToken(field(codeBody, "reason")) ?? codeToken(field(codeBody, "code"));
    if (errorCode !== undefined) {
        fields.errorCode = errorCode;
    }
    const errors = field(body, "errors");
    if (isList(errors)) {
        fields.errors = errors;
    }
    const retryAfter = fields.retryAfter ?? field(body, "retry_after");
    if (typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter >= 0) {
        fields.retryAfter = retryAfter;
    }
    const requestId = fields.requestId ?? field(body, "request_id");
    if (typeof requestId === "string") {
        fields.requestId = requestId;
    }
}

/**
 * The fields of a body an error reads, each read once, so that the message and
 * the error's fields agree. The body of an error a caller builds can have
 * getters or be a `Proxy`: a field whose read fails is absent. A body that is not an object is returned as it is.
 */
function readBody(body: unknown): unknown {
    if (body == null || typeof body !== "object") {
        return body;
    }
    if (isList(body)) {
        return body;
    }
    const read = readFields(body, ["message", "detail", "errors", "error", "reason", "code", "retry_after", "request_id"]);
    if (read.detail != null && typeof read.detail === "object" && !isList(read.detail)) {
        read.detail = readFields(read.detail, ["message", "code"]);
    }
    return read;
}

function readFields(data: object, keys: string[]): Record<string, unknown> {
    const read: Record<string, unknown> = {};
    for (const key of keys) {
        try {
            const value = field(data, key);
            Array.isArray(value); // throws for a revoked `Proxy`, which nothing can read
            read[key] = value;
        } catch {
            // Absent.
        }
    }
    return read;
}

/** `Array.isArray`, and `false` for a `Proxy` that was revoked, also after its field was read. */
function isList(value: unknown): value is any[] {
    try {
        return Array.isArray(value);
    } catch {
        return false;
    }
}

function headerOrNone(headers: Pick<Headers, "get"> | undefined, name: string): string | undefined {
    try {
        const value = headers?.get(name);
        return typeof value === "string" ? value : undefined;
    } catch {
        return undefined;
    }
}

/** `Retry-After` is a number of seconds or an HTTP date, which starts with the weekday. Anything else is ignored. */
export function retryAfterSeconds(value: string | null | undefined): number | undefined {
    const text = value?.trim() ?? "";
    if (/^\d+(\.\d+)?$/.test(text)) {
        const seconds = Number(text);
        return Number.isFinite(seconds) ? seconds : undefined; // hundreds of digits are Infinity: not a wait
    }
    // `Date.parse` alone reads "-1" as a day in 2001. An HTTP date is in GMT, also
    // the asctime form, which does not say so (`Wed Dec  9 07:31:53 2026`);
    // `Date.parse` would read that one as local time.
    const zoned = /(gmt|utc|z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text} GMT`;
    const date = /^(mon|tue|wed|thu|fri|sat|sun)/i.test(text) ? Date.parse(zoned) : NaN;
    return Number.isNaN(date) ? undefined : Math.max(0, (date - Date.now()) / 1000);
}

/** The most characters (code points) of a message after `HTTP 404: `, the ellipsis of a cut one included. */
const MESSAGE_LIMIT = 300;
/** The most characters a validation entry's location takes, so a long field name never hides the reason. */
const LOCATION_LIMIT = 100;

/**
 * The message of an error for an HTTP status: `HTTP 404: Model not found`.
 *
 * The part after `HTTP 404: ` is the first of these, in a `body` that is an
 * object or a list (the SDK parsed it as JSON), that is a string with
 * something besides whitespace, trimmed: `message`; `detail`; validation
 * entries (the body itself when it is a list, else the list in `message`,
 * `detail` or `errors`, the first that shows something); `detail.message`;
 * `detail.code`; `error`; `code`. Of a validation entry only `loc` and `msg`
 * are read, as `loc: msg`: its `input`, which holds what the caller sent, is
 * never shown. Entries are shown while they fit, then counted: `(and N more)`.
 *
 * Otherwise it is the status phrase: the reason the server sent, else the
 * standard one for the status, else `Error`. This is the TypeScript SDK's
 * rule: the message comes from the API's JSON fields or is the status
 * phrase; a body that is not JSON, such as plain text, is in `error.body`
 * and never in the message.
 *
 * It is one line of at most 300 characters: control characters, U+2028,
 * U+2029 and lone surrogates are escaped, and a cut message ends with `…`.
 * Building it never throws: on any failure of its own it is the status phrase.
 *
 * @param statusText - The reason phrase the server sent, if any.
 */
export function httpErrorMessage(statusCode: number, body: unknown, statusText?: string): string {
    return `HTTP ${statusCode}: ${reasonOf(statusCode, body, statusText)}`;
}

/** Whether the message of `httpErrorMessage` for this body comes from the body (the API's reason), not the status phrase. */
export function hasBodyReason(body: unknown): boolean {
    try {
        return body != null && typeof body === "object" && knownField(body) !== "";
    } catch {
        return false;
    }
}

function reasonOf(statusCode: number, body: unknown, statusText: string | undefined): string {
    try {
        const known = body != null && typeof body === "object" ? knownField(body) : "";
        return known !== "" ? known : statusPhrase(statusCode, statusText);
    } catch {
        // A body of a shape not foreseen here never costs the caller the error.
        try {
            return statusPhrase(statusCode, statusText);
        } catch {
            return "Error";
        }
    }
}

// --- Known fields -----------------------------------------------------------

function field(data: unknown, key: string): unknown {
    if (data == null || typeof data !== "object" || Array.isArray(data)) {
        return undefined;
    }
    return Object.prototype.hasOwnProperty.call(data, key) ? (data as Record<string, unknown>)[key] : undefined;
}

/** The message from a JSON body's known fields, in the order of `httpErrorMessage`; `""` when none gives text. */
function knownField(data: object): string {
    const detail = field(data, "detail");
    return (
        stringAt(field(data, "message")) ||
        stringAt(detail) ||
        validationEntries(data) ||
        stringAt(field(detail, "message")) ||
        stringAt(field(detail, "code")) ||
        stringAt(field(data, "error")) ||
        stringAt(field(data, "code"))
    );
}

/** A string value, trimmed and fitted; `""` if it is not a string or is blank. */
function stringAt(value: unknown): string {
    const text = shownPart(value);
    return text !== undefined ? fit(text, MESSAGE_LIMIT) : "";
}

function validationEntries(data: object): string {
    const places = Array.isArray(data) ? [data] : [field(data, "message"), field(data, "detail"), field(data, "errors")];
    for (const place of places) {
        if (isList(place)) {
            let line = "";
            try {
                line = entriesLine(place);
            } catch {
                // Entries that cannot be read show nothing.
            }
            if (line !== "") {
                return line;
            }
        }
    }
    return "";
}

/** Whether a validation entry shows something: a location or a `msg` that is not blank. Formats nothing. */
function entryShows(item: unknown): boolean {
    if (item == null || typeof item !== "object" || Array.isArray(item)) {
        return false;
    }
    const msg = field(item, "msg");
    return locationShows(field(item, "loc")) || (typeof msg === "string" && firstNonSpace(msg) !== -1);
}

/** The text of a validation entry that shows something: `loc: msg`, `loc` or `msg`. */
function entryText(item: unknown): string {
    const loc = locationShows(field(item, "loc")) ? locationLine(field(item, "loc") as unknown[]) : "";
    const msg = shownPart(field(item, "msg"));
    if (loc !== "" && msg !== undefined) {
        return `${loc}: ${msg}`;
    }
    return loc !== "" ? loc : (msg ?? "");
}

/** Whether `loc` is a non-empty list of strings and numbers, not all blank. */
function locationShows(loc: unknown): loc is unknown[] {
    if (!Array.isArray(loc) || loc.length === 0) {
        return false;
    }
    let shows = false;
    for (const part of loc) {
        if (typeof part === "number") {
            shows = true;
        } else if (typeof part === "string") {
            shows ||= firstNonSpace(part) !== -1;
        } else {
            return false;
        }
    }
    return shows;
}

/**
 * A location that shows something: its parts joined with `.` and escaped; if
 * that is over 100 characters, `…` and its last characters, as the end names
 * the field. Parts are read from the end, and reading stops once the tail is
 * over 100 characters, so a long location is never joined or escaped whole.
 */
function locationLine(loc: unknown[]): string {
    const reversed: string[] = [];
    let used = 0;
    for (let p = loc.length - 1; p >= 0 && used <= LOCATION_LIMIT; p--) {
        const part = String(loc[p]);
        for (let i = part.length; i > 0 && used <= LOCATION_LIMIT; ) {
            const low = part.charCodeAt(i - 1);
            const pair = i > 1 && low >= 0xdc00 && low <= 0xdfff && isHighSurrogate(part.charCodeAt(i - 2));
            const char = part.slice(pair ? i - 2 : i - 1, i);
            i -= char.length;
            const piece = escapeChar(char);
            reversed.push(piece);
            used += pieceWidth(piece);
        }
        if (p > 0 && used <= LOCATION_LIMIT) {
            reversed.push(".");
            used += 1;
        }
    }
    if (used <= LOCATION_LIMIT) {
        return reversed.reverse().join("");
    }
    const tail: string[] = [];
    let room = LOCATION_LIMIT - 1;
    for (const piece of reversed) {
        if (pieceWidth(piece) > room) {
            break;
        }
        tail.push(piece);
        room -= pieceWidth(piece);
    }
    return `…${tail.reverse().join("")}`;
}

function isHighSurrogate(code: number): boolean {
    return code >= 0xd800 && code <= 0xdbff;
}

/**
 * The entries that show something, as `loc: msg` joined with `; `, within 300
 * characters; `""` when none shows anything. Entries are added while they
 * fit; the rest are counted, ` (and N more)`, taking back whole entries if
 * needed to make room. If not even the first fits, it is cut with `…`.
 */
function entriesLine(list: unknown[]): string {
    const shown: string[] = [];
    let first: string | undefined;
    let used = 0;
    let total = 0;
    let full = false;
    for (const item of list) {
        if (!entryShows(item)) {
            continue;
        }
        total++;
        if (full) {
            // The line is full: the rest are only counted.
            continue;
        }
        const text = entryText(item);
        first ??= text;
        const sep = shown.length > 0 ? 2 : 0;
        const pieces = escapedPieces(text);
        const size = width(pieces);
        if (used + sep + size <= MESSAGE_LIMIT) {
            shown.push(pieces.join(""));
            used += sep + size;
        } else {
            full = true;
        }
    }
    if (total === 0 || first === undefined) {
        return "";
    }
    const more = (n: number): string => (n === total ? "" : ` (and ${total - n} more)`);
    while (shown.length > 0) {
        if (used + more(shown.length).length <= MESSAGE_LIMIT) {
            return shown.join("; ") + more(shown.length);
        }
        const last = shown.pop()!;
        used -= codePoints(last) + (shown.length > 0 ? 2 : 0);
    }
    return fit(first, MESSAGE_LIMIT - more(1).length) + more(1);
}

// --- Status phrase ----------------------------------------------------------

/** Standard reason phrases (RFC 9110 and the common extensions). */
const STATUS_PHRASES: Record<number, string> = {
    300: "Multiple Choices",
    301: "Moved Permanently",
    302: "Found",
    303: "See Other",
    304: "Not Modified",
    307: "Temporary Redirect",
    308: "Permanent Redirect",
    400: "Bad Request",
    401: "Unauthorized",
    402: "Payment Required",
    403: "Forbidden",
    404: "Not Found",
    405: "Method Not Allowed",
    406: "Not Acceptable",
    407: "Proxy Authentication Required",
    408: "Request Timeout",
    409: "Conflict",
    410: "Gone",
    411: "Length Required",
    412: "Precondition Failed",
    413: "Content Too Large",
    414: "URI Too Long",
    415: "Unsupported Media Type",
    416: "Range Not Satisfiable",
    417: "Expectation Failed",
    418: "I'm a teapot",
    421: "Misdirected Request",
    422: "Unprocessable Entity",
    423: "Locked",
    424: "Failed Dependency",
    425: "Too Early",
    426: "Upgrade Required",
    428: "Precondition Required",
    429: "Too Many Requests",
    431: "Request Header Fields Too Large",
    451: "Unavailable For Legal Reasons",
    500: "Internal Server Error",
    501: "Not Implemented",
    502: "Bad Gateway",
    503: "Service Unavailable",
    504: "Gateway Timeout",
    505: "HTTP Version Not Supported",
    506: "Variant Also Negotiates",
    507: "Insufficient Storage",
    508: "Loop Detected",
    510: "Not Extended",
    511: "Network Authentication Required",
};

/** The reason the server sent, else the standard one for the status, else `Error`: fitted like any message. */
function statusPhrase(statusCode: number, statusText: string | undefined): string {
    const sent = typeof statusText === "string" ? shownPart(statusText) : undefined;
    return fit(sent ?? STATUS_PHRASES[statusCode] ?? nodeStatusPhrase(statusCode) ?? "Error", MESSAGE_LIMIT);
}

/** Node's own phrase for a status the table lacks, such as 200 `OK`; `undefined` in other runtimes. */
function nodeStatusPhrase(statusCode: number): string | undefined {
    const http = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process?.getBuiltinModule?.(
        "node:http",
    ) as { STATUS_CODES?: Record<number, string | undefined> } | undefined;
    return http?.STATUS_CODES?.[statusCode];
}

// --- Whitespace, escaping, fitting --------------------------------------------

/** Whitespace as Python's `str.isspace` and Go's port count it (no U+FEFF). */
function isSpace(code: number): boolean {
    return (
        (code >= 0x09 && code <= 0x0d) ||
        (code >= 0x1c && code <= 0x20) ||
        code === 0x85 ||
        code === 0xa0 ||
        code === 0x1680 ||
        (code >= 0x2000 && code <= 0x200a) ||
        code === 0x2028 ||
        code === 0x2029 ||
        code === 0x202f ||
        code === 0x205f ||
        code === 0x3000
    );
}

function firstNonSpace(text: string): number {
    for (let i = 0; i < text.length; i++) {
        if (!isSpace(text.charCodeAt(i))) {
            return i;
        }
    }
    return -1;
}

/**
 * A string, trimmed (`isSpace`); `undefined` if it is not a string or is
 * blank. At most 301 characters are kept, one more than a message shows, so
 * a longer text is still cut with `…` and is never copied or escaped whole.
 */
function shownPart(value: unknown): string | undefined {
    if (typeof value !== "string") {
        return undefined;
    }
    const start = firstNonSpace(value);
    if (start === -1) {
        return undefined;
    }
    let end = value.length;
    while (isSpace(value.charCodeAt(end - 1))) {
        end--;
    }
    let cut = start;
    for (let kept = 0; cut < end && kept <= MESSAGE_LIMIT; kept++) {
        cut += isHighSurrogate(value.charCodeAt(cut)) && cut + 1 < end ? 2 : 1;
    }
    return value.slice(start, cut);
}

/** The escape for a character that would break a logged line or fail to encode as UTF-8, or the character. */
function escapeChar(char: string): string {
    const code = char.codePointAt(0)!;
    if (char.length > 1) {
        return char; // A surrogate pair: a valid character.
    }
    if (code === 0x0a) {
        return "\\n";
    }
    if (code === 0x0d) {
        return "\\r";
    }
    if (code === 0x09) {
        return "\\t";
    }
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029 || (code >= 0xd800 && code <= 0xdfff)) {
        return `\\u${code.toString(16).padStart(4, "0")}`;
    }
    return char;
}

/** The escaped pieces of `text`, one per character, an escape kept whole. */
function escapedPieces(text: string): string[] {
    const pieces: string[] = [];
    for (const char of text) {
        pieces.push(escapeChar(char));
    }
    return pieces;
}

/** Characters a piece takes: 1 for a character, the escape's length for an escape. */
function pieceWidth(piece: string): number {
    return piece.length > 1 && piece.charCodeAt(0) === 0x5c ? piece.length : 1;
}

function width(pieces: string[]): number {
    let total = 0;
    for (const piece of pieces) {
        total += pieceWidth(piece);
    }
    return total;
}

function codePoints(text: string): number {
    let count = 0;
    for (const _ of text) {
        count++;
    }
    return count;
}

/**
 * `text`, escaped, if that is at most `room` characters; else the whole
 * pieces of it that leave room for `…`, then `…`. An escape is never split.
 * Work stops at the first character that does not fit.
 */
function fit(text: string, room: number): string {
    const pieces: string[] = [];
    let used = 0;
    for (const char of text) {
        const piece = escapeChar(char);
        const size = pieceWidth(piece);
        if (used + size > room) {
            while (pieces.length > 0 && used > room - 1) {
                used -= pieceWidth(pieces.pop()!);
            }
            return `${pieces.join("")}…`;
        }
        pieces.push(piece);
        used += size;
    }
    return pieces.join("");
}

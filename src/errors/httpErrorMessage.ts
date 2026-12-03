import type * as core from "../core/index.js";
import { isOversizedErrorBody, readsErrorBodyAsJson } from "../core/fetcher/getErrorResponseBody.js";
import type { FishAudioError } from "./FishAudioError.js";

/**
 * Sets the response fields of an error that was built with its final message
 * only, so the message is made once.
 */
export function withResponse<E extends FishAudioError>(
    error: E,
    statusCode: number,
    body: unknown,
    rawResponse: core.RawResponse | undefined,
): E {
    return Object.assign(error, { statusCode, body, rawResponse });
}

/** The most characters (code points) of a message after `HTTP 404: `, the ellipsis of a cut one included. */
const MESSAGE_LIMIT = 300;
/** The most characters a validation entry's location takes, so a long field name never hides the reason. */
const LOCATION_LIMIT = 100;
/** The longest Content-Type value that may declare readable text; real values are far shorter. */
const MEDIA_TYPE_LIMIT = 256;
/** The longest text body parsed as JSON for the message, in UTF-16 code units. */
export const MESSAGE_PARSE_LIMIT = 64 * 1024;

/**
 * The message of an error for an HTTP status: `HTTP 404: Model not found`.
 *
 * The part after `HTTP 404: ` is exactly one of:
 * 1. from a JSON body, the first of these that is a string with something
 *    besides whitespace, trimmed: `message`; `detail`; validation entries
 *    (the body itself when it is a list, else the list in `message`,
 *    `detail` or `errors`, the first that shows something); `detail.message`;
 *    `detail.code`; `error`; `code`. Of a validation entry only `loc` and
 *    `msg` are read, as `loc: msg`: its `input`, which holds what the caller
 *    sent, is never shown. Entries are shown while they fit, then counted:
 *    `(and N more)`.
 * 2. for a body that is not JSON, its trimmed text, if the response has one
 *    Content-Type with one media type, `text/plain` or `text/html` (such as a
 *    proxy's HTML page), and the text does not start like JSON.
 * 3. else the status phrase: the reason the server sent, else the standard
 *    one for the status, else `Error`.
 *
 * It is one line of at most 300 characters: control characters, U+2028,
 * U+2029 and lone surrogates are escaped, and a cut message ends with `…`.
 * Building it never throws: on any failure of its own it is the status phrase.
 */
export function httpErrorMessage(statusCode: number, body: unknown, rawResponse?: core.RawResponse): string {
    return `HTTP ${statusCode}: ${reasonOf(statusCode, body, rawResponse)}`;
}

function reasonOf(statusCode: number, body: unknown, rawResponse: core.RawResponse | undefined): string {
    try {
        return compose(statusCode, body, rawResponse);
    } catch {
        // A body or header of a shape not foreseen here never costs the caller the error.
        try {
            return statusPhrase(statusCode, rawResponse);
        } catch {
            return "Error";
        }
    }
}

function compose(statusCode: number, body: unknown, rawResponse: core.RawResponse | undefined): string {
    const contentType = contentTypeOf(rawResponse);
    if (typeof body !== "string") {
        // Parsed JSON, or no body.
        if (body != null && typeof body === "object" && !isOversizedErrorBody(body)) {
            const known = knownField(body);
            if (known !== "") {
                return known;
            }
        }
        return statusPhrase(statusCode, rawResponse);
    }
    // A string is the body's text, except under a type the body reader parses
    // as JSON, where it is a JSON string or JSON that did not parse: neither
    // shows anything.
    if (readsErrorBodyAsJson(contentType)) {
        return statusPhrase(statusCode, rawResponse);
    }
    if (body.length <= MESSAGE_PARSE_LIMIT) {
        const parsed = parseJson(body);
        if (parsed.ok) {
            const known = parsed.value != null && typeof parsed.value === "object" ? knownField(parsed.value) : "";
            return known !== "" ? known : statusPhrase(statusCode, rawResponse);
        }
    }
    const text = readableText(body, contentType);
    return text !== undefined ? fit(text, MESSAGE_LIMIT) : statusPhrase(statusCode, rawResponse);
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
    try {
        return { ok: true, value: JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) };
    } catch {
        return { ok: false };
    }
}

/** The Content-Type value, or `undefined`. Two headers come joined with `, `. */
function contentTypeOf(rawResponse: core.RawResponse | undefined): string | undefined {
    return rawResponse?.headers?.get("content-type") ?? undefined;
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
        if (Array.isArray(place)) {
            const line = entriesLine(place);
            if (line !== "") {
                return line;
            }
        }
    }
    return "";
}

/** The text of a validation entry: `loc: msg`, `loc` or `msg`; `""` if it shows nothing or is not an entry. */
function entryText(item: unknown): string {
    if (item == null || typeof item !== "object" || Array.isArray(item)) {
        return "";
    }
    const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(item, key);
    if (!has("loc") && !has("msg")) {
        return "";
    }
    const loc = locationLine(field(item, "loc"));
    const msg = shownPart(field(item, "msg"));
    if (loc !== "" && msg !== undefined) {
        return `${loc}: ${msg}`;
    }
    return loc !== "" ? loc : (msg ?? "");
}

/**
 * A location: its parts, strings and numbers, joined with `.` and escaped; if
 * that is over 100 characters, `…` and its last characters, as the end names
 * the field. `""` unless it is a non-empty list of strings and numbers, not
 * all blank.
 */
function locationLine(loc: unknown): string {
    if (!Array.isArray(loc) || loc.length === 0) {
        return "";
    }
    let shows = false;
    for (const part of loc) {
        if (typeof part === "number") {
            shows = true;
        } else if (typeof part === "string") {
            shows ||= firstNonSpace(part) !== -1;
        } else {
            return "";
        }
    }
    if (!shows) {
        return "";
    }
    const joined = loc.map((part) => String(part)).join(".");
    const pieces = escapedPieces(joined);
    if (width(pieces) <= LOCATION_LIMIT) {
        return pieces.join("");
    }
    const tail: string[] = [];
    let room = LOCATION_LIMIT - 1;
    for (let i = pieces.length - 1; i >= 0; i--) {
        const piece = pieces[i]!;
        if (pieceWidth(piece) > room) {
            break;
        }
        tail.unshift(piece);
        room -= pieceWidth(piece);
    }
    return `…${tail.join("")}`;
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
        const text = entryText(item);
        if (text === "") {
            continue;
        }
        total++;
        first ??= text;
        if (full) {
            continue;
        }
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

// --- Readable text ----------------------------------------------------------

const READABLE_TYPES = new Set(["text/plain", "text/html"]);
const UTF8_CHARSETS = new Set(["utf-8", "utf8"]);
/** Charsets that read ASCII as ASCII: a body in one of them is shown only if it is ASCII, as it is decoded as UTF-8. */
const ASCII_CHARSETS = new Set(["us-ascii", "ascii", "iso-8859-1", "iso8859-1", "latin-1", "latin1", "windows-1252", "cp1252"]);

/**
 * The text of a body that is not JSON, trimmed, if it may be shown: the
 * response has one Content-Type with one media type, `text/plain` or
 * `text/html`, in UTF-8 (or an ASCII body in an ASCII-compatible charset);
 * the text has no NUL, no byte order mark past its start and nothing the
 * decoder replaced; and it does not start with `{`, `[` or `"`, nor is it a
 * JSON number, `true`, `false` or `null`.
 */
function readableText(body: string, contentType: string | undefined): string | undefined {
    const media = contentType === undefined ? undefined : parseMediaType(contentType);
    if (media === undefined || !READABLE_TYPES.has(media.type)) {
        return undefined;
    }
    let text = body.charCodeAt(0) === 0xfeff ? body.slice(1) : body;
    const charset = media.charset;
    if (charset !== undefined && !UTF8_CHARSETS.has(charset)) {
        if (!ASCII_CHARSETS.has(charset) || !isAscii(text)) {
            return undefined;
        }
    }
    if (text.includes("\u0000") || text.includes("﻿") || text.includes("�")) {
        return undefined;
    }
    const shown = shownPart(text);
    if (shown === undefined) {
        return undefined;
    }
    text = shown;
    if (text[0] === "{" || text[0] === "[" || text[0] === '"' || isJsonScalar(text)) {
        return undefined;
    }
    return text;
}

function isAscii(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        if (text.charCodeAt(i) > 0x7f) {
            return false;
        }
    }
    return true;
}

/** Whether the text (already trimmed) is a JSON number, `true`, `false` or `null`. */
function isJsonScalar(text: string): boolean {
    if (text === "true" || text === "false" || text === "null") {
        return true;
    }
    if (text.length > 64) {
        return false;
    }
    for (const char of text) {
        if (!"0123456789+-.eE".includes(char)) {
            return false;
        }
    }
    return parseJson(text).ok;
}

const TOKEN_CHARS = "!#$%&'*+-.^_`|~";
function isTokenChar(code: number): boolean {
    return (
        (code >= 0x30 && code <= 0x39) ||
        (code >= 0x41 && code <= 0x5a) ||
        (code >= 0x61 && code <= 0x7a) ||
        TOKEN_CHARS.includes(String.fromCharCode(code))
    );
}

/**
 * One `media-type` of RFC 9110 (sections 8.3.1 and 5.6): `type/subtype` and
 * zero or more `; name=value`, each value a token or a quoted string. Read in
 * one pass, left to right. A value that is not exactly this (a comma joining
 * two types, as `Headers` joins two Content-Type headers; a stray or unclosed
 * quote; a parameter without a value) gives `undefined`.
 */
function parseMediaType(value: string): { type: string; charset: string | undefined } | undefined {
    let from = 0;
    let to = value.length;
    while (from < to && (value[from] === " " || value[from] === "\t")) {
        from++;
    }
    while (to > from && (value[to - 1] === " " || value[to - 1] === "\t")) {
        to--;
    }
    if (to === from || to - from > MEDIA_TYPE_LIMIT) {
        return undefined;
    }
    const text = value.slice(from, to);
    if (text.length === 0) {
        return undefined;
    }
    let i = 0;
    const token = (): string | undefined => {
        const start = i;
        while (i < text.length && isTokenChar(text.charCodeAt(i))) {
            i++;
        }
        return i > start ? text.slice(start, i) : undefined;
    };
    const spaces = (): void => {
        while (text[i] === " " || text[i] === "\t") {
            i++;
        }
    };
    const type = token();
    if (type === undefined || text[i++] !== "/") {
        return undefined;
    }
    const subtype = token();
    if (subtype === undefined) {
        return undefined;
    }
    let charset: string | undefined;
    while (i < text.length) {
        spaces();
        if (text[i++] !== ";") {
            return undefined;
        }
        spaces();
        const name = token();
        if (name === undefined || text[i++] !== "=") {
            return undefined;
        }
        let paramValue: string | undefined;
        if (text[i] === '"') {
            i++;
            let quoted = "";
            let closed = false;
            while (i < text.length) {
                const char = text[i++]!;
                if (char === '"') {
                    closed = true;
                    break;
                }
                if (char === "\\") {
                    if (i >= text.length) {
                        return undefined;
                    }
                    quoted += text[i++];
                } else {
                    quoted += char;
                }
            }
            if (!closed) {
                return undefined;
            }
            paramValue = quoted;
        } else {
            paramValue = token();
            if (paramValue === undefined) {
                return undefined;
            }
        }
        if (name.toLowerCase() === "charset") {
            charset = paramValue.toLowerCase();
        }
        spaces();
    }
    return { type: `${type}/${subtype}`.toLowerCase(), charset };
}

// --- Status phrase ----------------------------------------------------------

/** Standard reason phrases (RFC 9110 and the common extensions). */
const STATUS_PHRASES: Record<number, string> = {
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
function statusPhrase(statusCode: number, rawResponse: core.RawResponse | undefined): string {
    const sent = typeof rawResponse?.statusText === "string" ? shownPart(rawResponse.statusText) : undefined;
    return fit(sent ?? STATUS_PHRASES[statusCode] ?? "Error", MESSAGE_LIMIT);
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
 * The part of a string a message can show: from its first character that is
 * not whitespace, at most what a message reaches plus one (so `fit` knows to
 * cut), without trailing whitespace. `undefined` if it is not a string or is
 * blank. A long value costs only what is shown.
 */
function shownPart(value: unknown): string | undefined {
    if (typeof value !== "string") {
        return undefined;
    }
    const start = firstNonSpace(value);
    if (start === -1) {
        return undefined;
    }
    // Two code units per character at most, one character past the limit.
    const end = Math.min(value.length, start + 2 * (MESSAGE_LIMIT + 1));
    let last = end;
    if (end === value.length) {
        while (last > start && isSpace(value.charCodeAt(last - 1))) {
            last--;
        }
    }
    return value.slice(start, last);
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

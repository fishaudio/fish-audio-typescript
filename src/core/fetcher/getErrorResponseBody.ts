import { fromJson } from "../json.js";

/** The longest error body, in UTF-16 code units, whose JSON the error message reads. */
const MESSAGE_BODY_LIMIT = 64 * 1024;

/** Parsed bodies too long for the error message to read; `body` itself keeps them. */
const oversized = new WeakSet<object>();

/** Whether a parsed error body came from a text too long for the message to read. */
export function isOversizedErrorBody(body: object): boolean {
    return oversized.has(body);
}

/** Whether `getErrorResponseBody` parses a body with this Content-Type as JSON (no type included). */
export function readsErrorBodyAsJson(contentTypeHeader: string | null | undefined): boolean {
    const contentType = mediaTypeOf(contentTypeHeader);
    return contentType === undefined || JSON_TYPES.has(contentType) || contentType.endsWith("+json");
}

const JSON_TYPES = new Set([
    "application/hal+json",
    "application/json",
    "application/ld+json",
    "application/problem+json",
    "application/vnd.api+json",
    "text/json",
]);

function mediaTypeOf(contentTypeHeader: string | null | undefined): string | undefined {
    const contentType = contentTypeHeader?.toLowerCase();
    if (contentType == null || contentType.length === 0) {
        return undefined;
    }
    return contentType.indexOf(";") !== -1 ? (contentType.split(";")[0]?.trim() ?? "") : contentType;
}

export async function getErrorResponseBody(response: Response): Promise<unknown> {
    if (readsErrorBodyAsJson(response.headers.get("Content-Type"))) {
        // JSON, or an unlabelled body: JSON when it parses, else the text.
        return parseJsonOrText(await response.text());
    }
    // Any other type is kept as text. Even if no body is present, this is an empty string.
    return await response.text();
}

/**
 * A JSON error body, or the text when it does not parse (such as a proxy's HTML
 * page sent as JSON), so the status is still reported.
 */
function parseJsonOrText(text: string): unknown {
    if (text.length === 0) {
        return undefined;
    }
    let value: unknown;
    try {
        value = fromJson(text);
    } catch {
        return text;
    }
    if (value != null && typeof value === "object" && text.length > MESSAGE_BODY_LIMIT) {
        oversized.add(value);
    }
    return value;
}

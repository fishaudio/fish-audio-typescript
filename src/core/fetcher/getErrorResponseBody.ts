import { readErrorBody, type ErrorBodyJson } from "./readErrorBody.js";

/** Whether `getErrorResponseBody` keeps a body with this Content-Type as JSON (no type included). */
function keptAsJson(contentTypeHeader: string | null): boolean {
    let contentType = contentTypeHeader?.toLowerCase();
    if (contentType == null || contentType.length === 0) {
        return true;
    }
    if (contentType.indexOf(";") !== -1) {
        contentType = contentType.split(";")[0]?.trim() ?? "";
    }
    switch (contentType) {
        case "application/hal+json":
        case "application/json":
        case "application/ld+json":
        case "application/problem+json":
        case "application/vnd.api+json":
        case "text/json":
            return true;
        default:
            // Any structured-syntax JSON type, such as `application/custom+json`.
            return contentType.endsWith("+json");
    }
}

/**
 * The body of an error response as `error.body` holds it, decoded as before,
 * and the JSON its message is built from (`readErrorBody`).
 *
 * `body` is the parsed JSON for a JSON type or no type, else the text: a JSON
 * body that does not parse (such as a proxy's HTML page sent as JSON) is kept
 * as text, so the status is still reported; an empty JSON body is
 * `undefined`; any other type is the text, even when empty.
 */
export async function getErrorResponseBody(response: Response): Promise<{ body: unknown; json: ErrorBodyJson }> {
    const bytes = new Uint8Array(await response.arrayBuffer());
    // The runtime's own text decoding, as `response.text()` gave `body` before.
    const bodyText = await new Response(bytes).text();
    return readErrorBody(bytes, bodyText, { complete: true, bodyParses: keptAsJson(response.headers.get("Content-Type")) });
}

import { fromJson } from "../json.js";

export async function getErrorResponseBody(response: Response): Promise<unknown> {
    let contentType = response.headers.get("Content-Type")?.toLowerCase();
    if (contentType == null || contentType.length === 0) {
        // Unlabelled: JSON when it parses, else the text, as for a body labelled JSON.
        return parseJsonOrText(await response.text());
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
            return parseJsonOrText(await response.text());
        default:
            // Any structured-syntax JSON type, such as `application/custom+json`.
            if (contentType.endsWith("+json")) {
                return parseJsonOrText(await response.text());
            }

            // Fallback to plain text if content type is not recognized
            // Even if no body is present, the response will be an empty string
            return await response.text();
    }
}

/**
 * A JSON error body, or the text when it does not parse (such as a proxy's HTML
 * page sent as JSON), so the status is still reported.
 */
function parseJsonOrText(text: string): unknown {
    if (text.length === 0) {
        return undefined;
    }
    try {
        return fromJson(text);
    } catch {
        return text;
    }
}

import type * as core from "../core/index.js";
import { toJson } from "../core/json.js";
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

/**
 * The message of an error for an HTTP status: `HTTP 404: Model not found`.
 * The reason is the body's `message`, else its `detail`, else the body itself,
 * else the status text, as the Python SDK prints it.
 */
export function httpErrorMessage(statusCode: number, body: unknown, statusText?: string): string {
    let reason: string | undefined;
    try {
        reason = reasonOf(body);
    } catch {
        // A body of a shape not foreseen here never costs the caller the error:
        // fall back to the status text.
        reason = undefined;
    }
    return `HTTP ${statusCode}: ${reason || statusText || "Request failed"}`;
}

function reasonOf(body: unknown): string | undefined {
    if (body == null) {
        return undefined;
    }
    if (typeof body === "string") {
        return body.trim() || undefined;
    }
    if (typeof body === "object" && !Array.isArray(body)) {
        const { message, detail } = body as { message?: unknown; detail?: unknown };
        if (typeof message === "string" && message.length > 0) {
            return message;
        }
        if (typeof detail === "string" && detail.length > 0) {
            return detail;
        }
        if (Array.isArray(detail) && detail.length > 0) {
            // A validation error list: `body.voices: Field required; title: …`.
            return detail.map(describeDetail).join("; ");
        }
    }
    return toJson(body);
}

function describeDetail(item: unknown): string {
    if (item != null && typeof item === "object") {
        const { loc, msg } = item as { loc?: unknown; msg?: unknown };
        if (typeof msg === "string") {
            const path =
                Array.isArray(loc) && loc.length > 0 && loc.every((part) => typeof part === "string" || typeof part === "number")
                    ? loc.join(".")
                    : undefined;
            return path ? `${path}: ${msg}` : msg;
        }
    }
    return typeof item === "string" ? item : toJson(item);
}

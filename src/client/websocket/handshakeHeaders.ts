import * as core from "../../core/index.js";
import { mergeHeaders } from "../../core/headers.js";

type Headers = Record<string, string | core.Supplier<string | null | undefined> | null | undefined>;

/**
 * Headers for a WebSocket handshake: the client's headers, then the call's,
 * each supplier that is still there after the merge called once for this
 * connection, then `Authorization` and `model` (none when `own.model` is
 * left out).
 *
 * As on an HTTP request, an `Authorization` passed with the call replaces the
 * SDK's, and `null` removes it; one in the client's headers does not. `model`
 * is always the SDK's. A client header with either name, or a call header
 * named `model`, in any casing, is dropped before its supplier runs, so the
 * handshake carries each name once.
 */
export async function handshakeHeaders(
    clientHeaders: Headers | undefined,
    requestHeaders: Headers | undefined,
    own: { Authorization: string; model?: string | undefined },
): Promise<Record<string, string>> {
    const callAuthorization: Headers = {};
    for (const [name, value] of Object.entries(requestHeaders ?? {})) {
        if (name.toLowerCase() === "authorization") {
            callAuthorization[name] = value;
        }
    }
    const headers: Record<string, string> = {};
    for (const [name, supplier] of Object.entries(mergeHeaders(clientHeaders, requestHeaders))) {
        if (["authorization", "model"].includes(name.toLowerCase())) {
            continue;
        }
        const value = await core.Supplier.get(supplier);
        if (value != null) {
            headers[name] = value;
        }
    }
    const authorization = await core.Supplier.get(
        mergeHeaders<Headers[string]>({ Authorization: own.Authorization }, callAuthorization).Authorization,
    );
    return {
        ...headers,
        ...(authorization != null ? { Authorization: authorization } : {}),
        ...(own.model !== undefined ? { model: own.model } : {}),
    };
}

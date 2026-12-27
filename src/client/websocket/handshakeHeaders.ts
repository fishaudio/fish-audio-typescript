import * as core from "../../core/index.js";
import { mergeHeaders } from "../../core/headers.js";
import { setKeyAdvice } from "../../http/keyAdvice.js";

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
 *
 * `own.keyAdvice`, what to do when the API refuses the SDK's key, is kept with
 * the headers (`getKeyAdvice`) when that key is what the API reads: the call
 * passed no `Authorization`, and no `api-key` is sent, or an empty one.
 */
export async function handshakeHeaders(
    clientHeaders: Headers | undefined,
    requestHeaders: Headers | undefined,
    own: { Authorization: string; model?: string | undefined; keyAdvice?: string | undefined },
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
    const sent = {
        ...headers,
        ...(authorization != null ? { Authorization: authorization } : {}),
        ...(own.model !== undefined ? { model: own.model } : {}),
    };
    // Node sends the last of the spellings of a name. The value may be any type in JavaScript; it is not converted here.
    const apiKey: unknown = Object.entries(headers).findLast(([name]) => name.toLowerCase() === "api-key")?.[1];
    if (Object.keys(callAuthorization).length === 0 && (apiKey === undefined || (typeof apiKey === "string" && apiKey.trim() === ""))) {
        setKeyAdvice(sent, own.keyAdvice);
    }
    return sent;
}

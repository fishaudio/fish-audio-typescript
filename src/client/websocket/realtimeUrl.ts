import * as core from "../../core/index.js";

/**
 * The address of a realtime endpoint: `baseUrl` with `http://` made `ws://`
 * and `https://` made `wss://`, joined with `path` as HTTP requests are, so a
 * trailing slash is dropped and a path or query on `baseUrl` is kept.
 * Any other scheme is left as it is, so `ws` refuses it; in particular
 * `http+unix:` is not turned into `ws+unix:`, which would connect to a local
 * Unix socket.
 */
export function realtimeUrl(baseUrl: string, path: string): string {
    const wsBase = baseUrl.replace(/^https?:\/\//i, (scheme) =>
        scheme.toLowerCase() === "https://" ? "wss://" : "ws://",
    );
    return core.url.join(wsBase, path);
}

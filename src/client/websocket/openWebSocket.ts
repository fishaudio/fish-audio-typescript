import type { IncomingMessage } from "node:http";
import WebSocket from "ws";
import { noteCredentials } from "../../errors/sentCredentials.js";

/**
 * `new WebSocket`, except that a socket whose request Node refuses as it is
 * sent (such as one with a `Trailer` header) is closed and kept from ending
 * the process. The constructor throws then, so the caller never gets the
 * socket and cannot listen for its later error.
 */
export function openWebSocket(url: string, headers: Record<string, string>): WebSocket {
    return new WebSocket(url, {
        headers,
        finishRequest(request, websocket) {
            // Before the listeners of `ws`, which hand the response on.
            const note = (response: IncomingMessage) => noteCredentials(response, headers, url);
            request.prependListener("upgrade", note);
            request.prependListener("response", note);
            try {
                request.end();
            } catch (error) {
                websocket.on("error", () => {});
                request.destroy();
                throw error;
            }
        },
    });
}

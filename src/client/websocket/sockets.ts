import type WebSocket from "ws";

/**
 * The socket of each realtime text-to-speech connection, for tests that act on it. Kept
 * outside the connection, so printing a connection does not reach the handshake request
 * in the socket, with the API key. Not exported from the package.
 */
export const sockets = new WeakMap<object, WebSocket>();

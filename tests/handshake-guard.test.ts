import { describe, expect, it } from "vitest";
import { checkedHandshakeHeaders } from "../src/client/websocket/handshakeGuard.js";

describe("handshake header check", () => {
    it("takes linear time on long runs of whitespace", () => {
        const started = performance.now();
        checkedHandshakeHeaders({ "X-Test": "a" + " ".repeat(200_000) + "b", "X-Edge": " ".repeat(200_000) + "a" });
        expect(performance.now() - started).toBeLessThan(100);
    });
});

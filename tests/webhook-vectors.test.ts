// The verifier against the vectors shared with fish-audio-python.
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as webhooks from "../src/webhooks.js";

interface Vector {
    name: string;
    call: "unwrap" | "verify";
    now: number;
    secret: string | string[];
    headers: Record<string, string>;
    body: string | object;
    expect: { error?: "signature" | "payload" | "usage" };
}

const file = readFileSync(new URL("./webhook-vectors.json", import.meta.url));
// tests/unit/test_webhooks.py in fish-audio-python pins the same value.
// Change the file and the value in both repositories.
const FILE_SHA256 = "d26fa0ebde358ea0767f37306f8060e9853b743779293ca21ecf7292208f945b";

const vectors: Vector[] = JSON.parse(file.toString()).vectors;

const errors = {
    signature: webhooks.WebhookSignatureError,
    payload: webhooks.WebhookPayloadError,
    usage: TypeError,
};

describe("webhooks", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("uses the shared vectors", () => {
        expect(createHash("sha256").update(file).digest("hex")).toBe(FILE_SHA256);
    });

    it.each(vectors.map((vector) => [vector.name, vector] as const))(
        "%s",
        async (_name, vector) => {
            vi.useFakeTimers({ now: vector.now * 1000, toFake: ["Date"] });
            const { body, headers, secret } = vector;
            const raw = typeof body === "string" ? new TextEncoder().encode(body) : (body as never);
            const result = webhooks[vector.call](raw, headers, { secret });
            if (vector.expect.error) {
                await expect(result).rejects.toBeInstanceOf(errors[vector.expect.error]);
                return;
            }
            const value = await result;
            expect(vector.call === "unwrap" ? value : { body: value }).toEqual(vector.expect);
        },
    );

    it("says what to do when the body was already parsed", async () => {
        const parsed = { event: "call.ended" } as never;
        await expect(webhooks.unwrap(parsed, {}, { secret: "secret" })).rejects.toThrow(/not Object.*express\.raw/);
    });

    it("returns what it verified when the Buffer is part of a pool that is reused meanwhile", async () => {
        const vector = vectors.find((v) => v.name === "captured from the platform: POST tool request")!;
        vi.useFakeTimers({ now: vector.now * 1000, toFake: ["Date"] });
        const pool = Buffer.from(`other request${vector.body as string}other request`);
        const slice = pool.subarray(13, pool.length - 13);
        const result = webhooks.verify(slice, vector.headers, { secret: vector.secret });
        pool.fill(" ");
        await expect(result).resolves.toEqual((vector.expect as { body: unknown }).body);
    });

    const signed = (raw: Uint8Array) => {
        const t = Math.floor(Date.now() / 1000);
        const mac = createHmac("sha256", "secret").update(`${t}.`).update(raw).digest("hex");
        return { "X-Fish-Webhook-Signature": `t=${t},v1=${mac}` };
    };

    it("takes the raw body as text, as AWS Lambda gives it", async () => {
        const raw = '{"name": "Zoë ☕"}';
        const headers = signed(Buffer.from(raw));
        await expect(webhooks.verify(raw, headers, { secret: "secret" })).resolves.toEqual({ name: "Zoë ☕" });
    });

    it("refuses a hole in the list of secrets, which would be an empty key", async () => {
        const raw = Buffer.from("{}");
        const secrets = ["secret"];
        secrets.length = 2;
        await expect(webhooks.verify(raw, signed(raw), { secret: secrets })).rejects.toThrow(/one in the list/);
    });

    it("keeps the campaign on a dial_finished session", async () => {
        const campaign = { id: "c", contact_id: "p", attempt: 1, callback: false };
        const raw = Buffer.from(JSON.stringify({ event: "phone_call.dial_finished", session: { campaign } }));
        const event = await webhooks.unwrap(raw, signed(raw), { secret: "secret" });
        if (!webhooks.isKnownEvent(event) || event.kind !== "phone_call.dial_finished") throw new Error("unexpected event");
        expect(event.payload.session.campaign).toEqual(campaign);
    });

    it("knows the five events of the API reference, and passes any other one through", async () => {
        for (const kind of [
            "call.ended",
            "call.analyzed",
            "phone_call.dial_finished",
            "call.llm_fallback",
            "call.inbound",
            "sms.received",
        ]) {
            const raw = Buffer.from(JSON.stringify({ event: kind, new_field: 1 }));
            const event = await webhooks.unwrap(raw, signed(raw), { secret: "secret" });
            expect(event).toEqual({ kind, payload: { event: kind, new_field: 1 } });
            expect(webhooks.isKnownEvent(event)).toBe(kind !== "sms.received");
        }
    });

    it("reports a signed body that is not UTF-8 as a payload error", async () => {
        const raw = Uint8Array.of(0xff);
        const result = webhooks.verify(raw, signed(raw), { secret: "secret" });
        await expect(result).rejects.toBeInstanceOf(webhooks.WebhookPayloadError);
    });
});

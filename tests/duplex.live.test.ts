/// <reference types="node" />
// One Duplex session against the real API, run only with FISH_LIVE_TESTS=1 and
// FISH_API_KEY set. About 5 s of session time ($1.00 per session hour).
import { describe, expect, it } from "vitest";
import { FishAudioClient, type DuplexEvent } from "../src/index.js";

const live = process.env.FISH_LIVE_TESTS === "1" && !!process.env.FISH_API_KEY;

describe.skipIf(!live)("duplex live", () => {
    it("round trip", { timeout: 30_000 }, async () => {
        let endSource!: () => void;
        const ended = new Promise<void>((resolve) => (endSource = resolve));
        // A source that waits: silence fill keeps the session's clock running.
        async function* waits(): AsyncGenerator<Uint8Array> {
            await ended;
        }

        const client = new FishAudioClient({ apiKey: process.env.FISH_API_KEY });
        const stream = client.duplex.converse(
            { audio: { encoding: "pcm_s16le", sample_rate: 16000 }, own_speech: "quiet" },
            waits(),
        );
        const events: DuplexEvent[] = [];
        try {
            for await (const event of stream) {
                events.push(event);
                if (event.type === "session.started") {
                    expect(event.session_id).toBeTruthy();
                    expect(event.limits.max_message_bytes).toBe(131072);
                    expect(event.audio.output_sample_rate).toBe(16000);
                    await stream.replyText("r1", "Hello there. ");
                    await stream.replyText("r1", "", { last: true });
                }
                if (event.type === "reply.done") {
                    endSource();
                }
            }
        } finally {
            endSource();
        }

        const types = events.map((e) => e.type);
        expect(types).toContain("reply.started");
        expect(events.some((e) => e.type === "audio" && e.data.byteLength > 0)).toBe(true);
        const done = events.find((e) => e.type === "reply.done");
        expect(done).toMatchObject({ reply_id: "r1", status: "completed", heard_text: "Hello there. " });
    });
});

/// <reference types="node" />
// Text to speech with timestamps against the real API, run only with FISH_LIVE_TESTS=1
// and FISH_API_KEY set. Two short syntheses of one sentence each.
import { describe, expect, it } from "vitest";
import { FishAudioClient } from "../src/index.js";

const live = process.env.FISH_LIVE_TESTS === "1" && !!process.env.FISH_API_KEY;

const TEXT = "Hello! Welcome to Fish Audio.";
const WORDS = ["Hello", "Welcome", "to", "Fish", "Audio"];

/** Seconds of 16-bit mono PCM in a WAV file with a plain 44-byte header. */
function wavSeconds(wav: Uint8Array): number {
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const rate = view.getUint32(24, true);
    return (wav.byteLength - 44) / (rate * 2);
}

describe.skipIf(!live)("text to speech with timestamps live", () => {
    const client = live ? new FishAudioClient({ apiKey: process.env.FISH_API_KEY }) : undefined!;

    it("convertWithTimestamps returns the audio and the timing of each word inside it", async () => {
        const { data: result, rawResponse } = await client.textToSpeech.convertWithTimestamps({ text: TEXT, format: "wav" }).withRawResponse();
        expect(rawResponse.headers.get("x-fish-trace-id")).toBeTruthy();
        const seconds = wavSeconds(result.audio);
        expect(result.duration).not.toBeNull();
        expect(Math.abs(seconds - result.duration!)).toBeLessThan(0.1);
        expect(result.segments.map((s) => s.text)).toEqual(WORDS);
        for (const s of result.segments) {
            expect(0 <= s.start && s.start <= s.end && s.end <= seconds + 0.1).toBe(true);
        }
    }, 60_000);

    it("streamWithTimestamps yields audio as it arrives and the timings so far", async () => {
        const stream = await client.textToSpeech.streamWithTimestamps({ text: TEXT, format: "opus" });
        let events = 0;
        let bytes = 0;
        for await (const event of stream) {
            events++;
            bytes += event.audio.byteLength;
            expect(event.chunk_seq).toBe(0);
        }
        expect(events).toBeGreaterThan(1);
        expect(bytes).toBeGreaterThan(1000);
        expect(stream.segments.map((s) => s.text)).toEqual(WORDS);
    }, 60_000);
});

/// <reference types="node" />
// Realtime speech to text against the real API, run only with FISH_LIVE_TESTS=1 and
// FISH_API_KEY set. Five short TTS calls make the audio, then three transcribe-stream-2
// sessions of about 10 s each; one uses diarization_mode "pro", a paid add-on.
import { beforeAll, describe, expect, it } from "vitest";
import { FishAudioClient, type RealtimeSTTEvent, type RealtimeSTTRequest } from "../src/index.js";

const live = process.env.FISH_LIVE_TESTS === "1" && !!process.env.FISH_API_KEY;

// One fixed voice per speaker.
const SPEAKER_A = "90e65eaaf50e4470b8e6d43ee6afd7d5";
const SPEAKER_B = "933563129e564b19a115bedd57b7406a";
const RATE = 16000;

describe.skipIf(!live)("realtime speech to text live", () => {
    let client!: FishAudioClient;
    beforeAll(() => {
        client = new FishAudioClient({ apiKey: process.env.FISH_API_KEY });
    });

    async function speak(referenceId: string, text: string): Promise<Uint8Array> {
        const audio = await client.textToSpeech.convert({ text, reference_id: referenceId, format: "pcm", sample_rate: RATE });
        return new Uint8Array(await new Response(audio).arrayBuffer());
    }

    function silence(seconds: number): Uint8Array {
        return new Uint8Array(Math.round(seconds * RATE) * 2);
    }

    function join(parts: Uint8Array[]): Uint8Array {
        const out = new Uint8Array(parts.reduce((n, part) => n + part.byteLength, 0));
        let offset = 0;
        for (const part of parts) {
            out.set(part, offset);
            offset += part.byteLength;
        }
        return out;
    }

    function* chunks(pcm: Uint8Array): Generator<Uint8Array> {
        const size = RATE / 5; // 100 ms of 16-bit samples
        for (let offset = 0; offset < pcm.byteLength; offset += size) {
            yield pcm.subarray(offset, offset + size);
        }
    }

    async function transcribe(request: RealtimeSTTRequest, pcm: Uint8Array) {
        const events: RealtimeSTTEvent[] = [];
        for await (const event of client.speechToText.convertRealtime(
            { model: "transcribe-stream-2", turn_detection: "vad", ...request },
            chunks(pcm),
        )) {
            events.push(event);
        }
        const started = events.find((event) => event.type === "session_started");
        const results = (started?.config.results ?? {}) as Record<string, unknown>;
        const committed = events.flatMap((event) => (event.type === "committed" ? [event.text] : []));
        return { results, committed };
    }

    it("diarization_mode pro tells the two speakers of a dialog apart", { timeout: 90_000 }, async () => {
        const lines: [string, string][] = [
            [SPEAKER_A, "Hi, thanks for calling. How can I help you today?"],
            [SPEAKER_B, "Hello, I would like to change my delivery address, please."],
            [SPEAKER_A, "Sure. What is the new address?"],
            [SPEAKER_B, "It is twelve Oak Street, in Boston."],
        ];
        const parts: Uint8Array[] = [];
        for (const [index, [voice, text]] of lines.entries()) {
            parts.push(await speak(voice, text), silence(index === lines.length - 1 ? 1.6 : 0.8));
        }

        const { results, committed } = await transcribe({ diarization_mode: "pro" }, join(parts));
        console.log("diarization_mode pro:", results.diarization_mode, committed);

        expect(results.diarization_mode).toBe("pro");
        // A's two lines share one label and B's two lines another; which number each voice
        // gets is up to the server.
        const segments = committed.flatMap((text) => [...text.matchAll(/<\|speaker:(\d+)\|>([^<]*)/g)]);
        const speakerOf = (word: string) => segments.find((m) => (m[2] ?? "").toLowerCase().includes(word))?.[1];
        const [a, b] = [speakerOf("calling"), speakerOf("delivery")];
        expect(a).toBeDefined();
        expect(b).toBeDefined();
        expect(a).not.toEqual(b);
        expect(speakerOf("new address")).toEqual(a);
        expect(speakerOf("oak")).toEqual(b);
    });

    it("verbatim false leaves out the fillers", { timeout: 90_000 }, async () => {
        const text = "Um, so, uh, I I think we should, uh, we should go to the, the store, you know, um, tomorrow morning.";
        const pcm = join([await speak(SPEAKER_B, text), silence(1.6)]);
        const fillers = /\b(um|uh)\b/i;

        const verbatim = await transcribe({}, pcm);
        const clean = await transcribe({ verbatim: false }, pcm);
        console.log("default:", verbatim.results.verbatim, verbatim.committed);
        console.log("verbatim false:", clean.results.verbatim, clean.committed);

        expect(verbatim.results.verbatim).toBe(true);
        expect(fillers.test(verbatim.committed.join(" "))).toBe(true);
        expect(clean.results.verbatim).toBe(false);
        expect(clean.committed.join(" ").toLowerCase()).toContain("store");
        expect(clean.committed.join(" ").toLowerCase()).toContain("tomorrow");
        expect(fillers.test(clean.committed.join(" "))).toBe(false);
    });
});

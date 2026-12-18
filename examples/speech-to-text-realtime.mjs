// Realtime speech-to-text (Preview): stream a WAV file as a live microphone would.
//
//   npm run build
//   export FISH_API_KEY=...
//   node examples/speech-to-text-realtime.mjs speech.wav
//
// The WAV must be 16-bit PCM, mono, at 8000, 12000, 16000, 22050, 24000, 32000,
// 44100 or 48000 Hz. The example finds the audio in the file's "data" chunk, so
// metadata chunks before it are skipped. To convert a recording:
//   ffmpeg -i input.mp3 -ac 1 -ar 16000 -c:a pcm_s16le -map_metadata -1 -bitexact speech.wav
import { readFile } from "node:fs/promises";
import { FishAudioClient } from "fish-audio";

const CHUNK_MS = 40; // 20-40 ms per chunk suits live audio

if (!process.argv[2]) {
    throw new Error("Usage: node examples/speech-to-text-realtime.mjs <16-bit mono WAV file>");
}
const wav = await readFile(process.argv[2]);

const { sampleRate, pcm } = readWav(wav);
const chunkBytes = ((sampleRate * CHUNK_MS) / 1000) * 2;

/** Yields the audio at real-time speed. */
async function* microphone() {
    const start = performance.now();
    for (let sent = 0; sent * chunkBytes < pcm.length; sent++) {
        yield pcm.subarray(sent * chunkBytes, (sent + 1) * chunkBytes);
        const due = start + (sent + 1) * CHUNK_MS;
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, due - performance.now())));
    }
}

const fishAudio = new FishAudioClient(); // reads FISH_API_KEY
const stream = fishAudio.speechToText.convertRealtime(
    { model: "transcribe-stream-2", sample_rate: sampleRate, drafts: true, eager: true, diarize: false },
    microphone(),
);

for await (const event of stream) {
    switch (event.type) {
        case "session_started":
            console.log(`session ${event.session_id} (request ${event.request_id})`);
            break;
        case "draft":
            console.log(`  draft     #${event.turn_index}: ${event.text}`);
            break;
        case "eager_end_of_turn":
            console.log(`  eager     #${event.turn_index}: ${event.text}`);
            break;
        case "committed":
            console.log(`committed   #${event.turn_index} (${event.reason}): ${event.text}`);
            break;
        case "error": // recoverable: the session continues
            console.log(`error ${event.error_type} (${event.code}): ${event.message}`);
            break;
        case "session_done":
            console.log(`done: ${event.stats.audio_ms} ms of audio, ${event.stats.turns} turns`);
            break;
        default: // speech_start, user_turn_taken, turn_resumed, ...
            console.log(`  ${event.type}`);
    }
}

/**
 * Finds the format and the samples in a WAV file. Tools may put other chunks,
 * such as metadata, before the samples, so the chunks are walked, not skipped.
 * @param {Buffer} wav
 */
function readWav(wav) {
    let format, pcm;
    for (let at = 12; at + 8 <= wav.length && !pcm; ) {
        const id = wav.toString("ascii", at, at + 4);
        const size = wav.readUInt32LE(at + 4);
        if (id === "fmt ") format = wav.subarray(at + 8, at + 8 + size);
        if (id === "data") pcm = wav.subarray(at + 8, at + 8 + size);
        at += 8 + size + (size % 2); // chunks are padded to an even length
    }
    if (wav.toString("ascii", 0, 4) !== "RIFF" || !format || !pcm) {
        throw new Error("Not a WAV file with a fmt and a data chunk");
    }
    if (format.readUInt16LE(0) !== 1 || format.readUInt16LE(2) !== 1 || format.readUInt16LE(14) !== 16) {
        throw new Error("The WAV must be 16-bit PCM, mono: convert it with the ffmpeg command above");
    }
    /** @typedef {8000 | 12000 | 16000 | 22050 | 24000 | 32000 | 44100 | 48000} SampleRate */
    const sampleRate = /** @type {SampleRate} */ (format.readUInt32LE(4));
    return { sampleRate, pcm };
}

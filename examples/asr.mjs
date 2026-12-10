// Speech to text: transcribe an audio file.
//
//   node examples/asr.mjs speech.mp3
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { FishAudioClient, FishAudioError } from "fish-audio";

async function main() {
    const audioPath = process.argv[2];
    if (!audioPath) {
        throw new Error("Usage: node examples/asr.mjs <audio file>");
    }

    const fishAudio = new FishAudioClient(); // reads FISH_API_KEY

    const result = await fishAudio.speechToText.convert({
        audio: new File([await readFile(audioPath)], basename(audioPath)),
        model: "transcribe-2-pro",
    });

    console.log("Transcription:", result.text);
    console.log("Duration (s):", result.duration);
    console.log("Segments:", result.segments);
}

main().catch((err) => {
    // Log the message, status and request id only: the whole error object can
    // include the response headers (cookies among them) and the body.
    const status = err instanceof FishAudioError ? err.statusCode : undefined;
    const requestId = err instanceof FishAudioError ? err.requestId : undefined;
    const details = [status && `status ${status}`, requestId && `request id ${requestId}`].filter(Boolean);
    console.error("STT request failed:", err instanceof Error ? err.message : String(err), details.length ? `(${details.join(", ")})` : "");
    process.exit(1);
});

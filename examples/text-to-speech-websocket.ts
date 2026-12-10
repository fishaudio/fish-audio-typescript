// Realtime text to speech over a WebSocket: stream text in, collect audio, write out.mp3.
//
//   node examples/text-to-speech-websocket.ts [voice id]
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { FishAudioClient, FishAudioError, RealtimeEvents } from "fish-audio";

const referenceId = process.argv[2];

async function main() {
    // Simple async generator that yields text chunks to speak
    async function* makeTextStream() {
        const chunks = [
            "Hello from Fish Audio! ",
            "This is a realtime text-to-speech test. ",
            "We are streaming multiple chunks over WebSocket.",
        ];
        for (const chunk of chunks) {
            yield chunk;
            await new Promise((r) => setTimeout(r, 200));
        }
    }

    const client = new FishAudioClient(); // reads FISH_API_KEY

    // For realtime, set text to "" and stream the content via textStream instead
    const request = {
        text: "",
        ...(referenceId ? { reference_id: referenceId } : {}),
    };

    const connection = await client.textToSpeech.convertRealtime(request, makeTextStream());

    // Collect audio and write to a file when the stream ends
    const chunks: Buffer[] = [];
    connection.on(RealtimeEvents.OPEN, () => console.log("WebSocket opened"));
    connection.on(RealtimeEvents.AUDIO_CHUNK, (audio: unknown): void => {
        if (audio instanceof Uint8Array || Buffer.isBuffer(audio)) {
            chunks.push(Buffer.from(audio));
        }
    });
    let failure: unknown;
    connection.on(RealtimeEvents.ERROR, (err) => {
        failure = err;
    });
    // CLOSE marks the end of the stream
    await new Promise<void>((resolve) => connection.on(RealtimeEvents.CLOSE, () => resolve()));
    connection.close();
    if (failure) {
        throw failure;
    }

    const outPath = path.resolve(process.cwd(), "out.mp3");
    await writeFile(outPath, Buffer.concat(chunks));
    console.log("Saved to", outPath);
}

main()
    .then(() => process.exit(0))
    .catch((err: unknown) => {
        // Log the message and the trace id: the whole error object can include
        // the response headers (cookies among them), the body and the URL.
        const traceId = err instanceof FishAudioError ? err.rawResponse?.headers.get("x-fish-trace-id") : undefined;
        console.error(err instanceof Error ? err.message : String(err), traceId ? `(trace id ${traceId})` : "");
        process.exit(1);
    });

// Text to speech: the default voice, a voice by id, and a voice from a reference recording.
//
//   node examples/text-to-speech.ts                                       # writes hello.mp3
//   node examples/text-to-speech.ts <voice id>                            # also writes hello-voice.mp3
//   node examples/text-to-speech.ts <voice id> reference.mp3 "its words"  # also writes hello-reference.mp3
//
// Pass "" as the voice id to skip it. To hear the audio instead of saving it,
// `await play(audio)` (needs ffplay from ffmpeg).
import { writeFile, readFile } from "node:fs/promises";
import { basename } from "node:path";
import { FishAudioClient } from "fish-audio";
import type { ReferenceAudio, TTSRequest } from "fish-audio";

const [referenceId, referencePath, referenceText] = process.argv.slice(2);

async function save(audio: ReadableStream<Uint8Array>, fileName: string): Promise<void> {
    await writeFile(fileName, Buffer.from(await new Response(audio).arrayBuffer()));
    console.log("Saved", fileName);
}

async function main() {
    const fishAudio = new FishAudioClient(); // reads FISH_API_KEY

    // 1. The default voice. The model defaults to "s3-pro".
    const audio1 = await fishAudio.textToSpeech.convert({ text: "Hello, world!" });
    await save(audio1, "hello.mp3");

    // 2. A voice by its id, from fish.audio or your own clones.
    if (referenceId) {
        const request: TTSRequest = { text: "Hello, world!", reference_id: referenceId };
        await save(await fishAudio.textToSpeech.convert(request), "hello-voice.mp3");
    }

    // 3. A voice from a short recording and the words spoken in it.
    if (referencePath && referenceText) {
        const reference: ReferenceAudio = {
            audio: new File([await readFile(referencePath)], basename(referencePath)),
            text: referenceText,
        };
        const request: TTSRequest = { text: "Hello, world!", references: [reference] };
        await save(await fishAudio.textToSpeech.convert(request), "hello-reference.mp3");
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});

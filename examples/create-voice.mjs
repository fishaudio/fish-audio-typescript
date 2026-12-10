// Clone a voice from an audio sample, with an optional cover image.
//
//   node examples/create-voice.mjs sample.mp3 [cover.png]
//
// The voice stays in your account: delete it with fishAudio.voices.delete(id)
// or on fish.audio when you no longer need it.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { FishAudioClient } from "fish-audio";

/**
 * Reads a file into the File object that uploads take.
 * @param {string} path
 */
async function fileFrom(path) {
    return new File([await readFile(path)], basename(path));
}

async function main() {
    const [audioPath, coverPath] = process.argv.slice(2);
    if (!audioPath) {
        throw new Error("Usage: node examples/create-voice.mjs <audio file> [cover image]");
    }

    const fishAudio = new FishAudioClient(); // reads FISH_API_KEY

    const response = await fishAudio.voices.ivc.create({
        title: "cloned-voice-name",
        voices: [await fileFrom(audioPath)],
        ...(coverPath ? { cover_image: await fileFrom(coverPath) } : {}),
    });

    console.log("Voice created:", {
        id: response._id,
        title: response.title,
        state: response.state,
    });
}

main().catch((err) => {
    console.error("Create voice request failed:", err);
    process.exit(1);
});

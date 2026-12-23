// Text to speech: the default voice, a voice by id, and a voice from a reference recording.
//
//   node examples/text-to-speech.ts                                               # writes hello.mp3
//   node examples/text-to-speech.ts <voice id>                                    # also writes hello-voice.mp3
//   node examples/text-to-speech.ts "" reference.mp3 "words spoken in it"         # also writes hello-reference.mp3
//   node examples/text-to-speech.ts <voice id> reference.mp3 "words spoken in it" # all three
//
// The model defaults to "s3-pro", which uses API credit. With a $0 balance, pass
// "s3-pro-free" as the second argument of convert(): the same model, free under fair-use limits.
//
// To hear the audio instead of saving it, `import { FishAudioClient, play } from "fish-audio"`
// and `await play(audio1.data)` (needs ffplay from ffmpeg).
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { FishAudioClient, FishAudioError } from "fish-audio";
import type { ReferenceAudio, TTSRequest } from "fish-audio";

const OUTPUTS = { plain: "hello.mp3", voice: "hello-voice.mp3", reference: "hello-reference.mp3" };
const USAGE = 'Usage: node examples/text-to-speech.ts [<voice id> | "" ] [<reference audio> "<words spoken in it>"]';

/** Reads and checks the arguments before any request is made, so a mistake costs no credit. */
async function parseArgs(args: string[]) {
    if (args.length > 3 || args.length === 2) {
        // Two arguments are most likely a reference recording and its words without
        // the voice id in front: they would be sent as a voice id. Pass "" first.
        throw new Error(USAGE);
    }
    const [referenceId, referencePath, referenceText] = args;
    if (referencePath === undefined) {
        return { referenceId };
    }
    if (!referenceText) {
        throw new Error(`Give the words spoken in ${referencePath}.\n${USAGE}`);
    }
    // Read the recording now, so a path that is not a readable file fails before any request.
    const audio = new File([await readFile(referencePath)], basename(referencePath));
    // The outputs must not overwrite the reference recording.
    const input = await stat(referencePath);
    for (const output of Object.values(OUTPUTS)) {
        const existing = await stat(output).catch(() => undefined);
        if (existing && existing.dev === input.dev && existing.ino === input.ino) {
            throw new Error(`${referencePath} is also an output file (${output}): rename or move it first.`);
        }
    }
    const reference: ReferenceAudio = { audio, text: referenceText };
    return { referenceId, reference };
}

/** What `convert(...).withRawResponse()` gives: the audio, and the headers that came before it. */
type Speech = { data: ReadableStream<Uint8Array>; rawResponse: { headers: Pick<Headers, "get"> } };

async function save({ data: audio, rawResponse }: Speech, fileName: string): Promise<void> {
    let bytes: ArrayBuffer;
    try {
        bytes = await new Response(audio).arrayBuffer();
    } catch (err) {
        // The connection was lost while the audio was arriving. That error is the
        // runtime's own and has no trace id, so take the id from the headers.
        const reason = err instanceof Error ? err.message : String(err);
        const traceId = rawResponse.headers.get("x-fish-trace-id");
        throw new Error(`the audio for ${fileName} stopped early: ${reason}${traceId ? ` (trace id ${traceId})` : ""}`, { cause: err });
    }
    await writeFile(fileName, Buffer.from(bytes));
    console.log("Saved", fileName);
}

async function main() {
    const { referenceId, reference } = await parseArgs(process.argv.slice(2));

    const fishAudio = new FishAudioClient(); // reads FISH_API_KEY

    // 1. The default voice.
    const audio1 = await fishAudio.textToSpeech.convert({ text: "Hello, world!" }).withRawResponse();
    await save(audio1, OUTPUTS.plain);

    // 2. A voice by its id, from fish.audio or your own clones.
    if (referenceId) {
        const request: TTSRequest = { text: "Hello, world!", reference_id: referenceId };
        await save(await fishAudio.textToSpeech.convert(request).withRawResponse(), OUTPUTS.voice);
    }

    // 3. A voice from a short recording and the words spoken in it.
    if (reference) {
        const request: TTSRequest = { text: "Hello, world!", references: [reference] };
        await save(await fishAudio.textToSpeech.convert(request).withRawResponse(), OUTPUTS.reference);
    }
}

main().catch((err: unknown) => {
    // Log the message, status and trace id only: the whole error object can
    // include the response headers (cookies among them) and the body.
    const status = err instanceof FishAudioError ? err.statusCode : undefined;
    const traceId = err instanceof FishAudioError ? err.traceId : undefined;
    const details = [status && `status ${status}`, traceId && `trace id ${traceId}`].filter(Boolean);
    console.error("Text to speech failed:", err instanceof Error ? err.message : String(err), details.length ? `(${details.join(", ")})` : "");
    process.exit(1);
});

import { FishAudioError } from "../errors/FishAudioError.js";
import { isNode } from "./utils.js";

export async function play(audio: AsyncIterable<Uint8Array>): Promise<void> {
    if (!isNode()) {
        throw new FishAudioError({
            message: "The play function is only available in a Node.js environment.",
        });
    }

    const { spawn } = await import("node:child_process");
    const { Readable } = await import("node:stream");
    const commandExists = (await import("command-exists")).default;

    if (!commandExists.sync("ffplay")) {
        throw new FishAudioError({
            message: `ffplay from ffmpeg not found, necessary to play audio.
            On mac you can install it with 'brew install ffmpeg'.
            On linux and windows you can install it from https://ffmpeg.org/`,
        });
    }

    const ffplay = spawn("ffplay", ["-autoexit", "-", "-nodisp"], {
        stdio: ["pipe", "ignore", "pipe"],
    });

    // An audio stream that fails (a timeout, a lost connection) stops playback
    // and rejects with its error, instead of being an unhandled error event.
    let audioError: { error: unknown } | undefined;
    const source = Readable.from(audio);
    source.on("error", (error) => {
        audioError = { error };
        // ffplay waiting on its input does not stop on SIGTERM.
        ffplay.kill("SIGKILL");
    });
    source.pipe(ffplay.stdin);
    // ffplay gone (stopped above, or exited early): a pending write fails with
    // EPIPE. The exit is reported through "close".
    ffplay.stdin.on("error", () => {});

    const errorChunks: Buffer[] = [];
    ffplay.stderr.on("data", (chunk: Buffer) => {
        errorChunks.push(chunk);
    });

    return new Promise<void>((resolve, reject) => {
        ffplay.on("close", (code: number) => {
            // Also when ffplay exits early: stop reading the audio, which
            // cancels the stream and its request.
            source.destroy();
            if (audioError != null) {
                reject(audioError.error);
            } else if (code === 0) {
                resolve();
            } else {
                const error = Buffer.concat(errorChunks).toString();
                reject(
                    new FishAudioError({
                        message: `ffplay exited with code ${code}. Stderr: ${error}`,
                    }),
                );
            }
        });
        ffplay.on("error", (err: Error) => {
            reject(new FishAudioError({ message: `Failed to start ffplay: ${err.message}` }));
        });
    });
}

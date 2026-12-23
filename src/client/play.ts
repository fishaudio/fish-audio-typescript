import type * as ChildProcess from "node:child_process";
import type * as Stream from "node:stream";
import { FishAudioError } from "../errors/FishAudioError.js";
import { importNodeBuiltin } from "../core/node.js";
import { isNode } from "./utils.js";

async function* chunksOf(reader: ReadableStreamDefaultReader<Uint8Array>): AsyncGenerator<Uint8Array> {
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) {
                return;
            }
            yield value;
        }
    } finally {
        reader.releaseLock();
    }
}

/**
 * Plays audio with `ffplay` (from ffmpeg) and resolves when it has played to
 * the end. Rejects with the audio's own error when the audio breaks, and with
 * a `FishAudioError` when `ffplay` is missing, fails, or quits before the end.
 */
export async function play(audio: AsyncIterable<Uint8Array>): Promise<void> {
    // The rule: the first error of the audio, from this call on, stops the player and is what play() rejects with.
    let failure: { error: unknown } | undefined;
    let released = false;
    let player: ChildProcess.ChildProcess | undefined;
    const fail = (error: unknown): void => {
        // Releasing the audio can fail too; that is not the audio breaking.
        if (failure !== undefined || released) {
            return;
        }
        failure = { error };
        player?.stdin?.destroy();
        player?.kill("SIGKILL");
    };
    // A Node.js stream reports an error once, also before anything reads it, and ends the process when nobody listens.
    const stream =
        typeof (audio as Partial<Stream.Readable> | undefined)?.on === "function" ? (audio as Stream.Readable) : undefined;
    stream?.on("error", fail);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let source: Stream.Readable | undefined;
    // Ends audio that is not read to its end. Audio that is stays as it is.
    const release = (): void => {
        released = true;
        reader?.cancel().catch(() => {});
        if (stream?.readableEnded === false) {
            stream.destroy();
        }
        source?.destroy();
    };

    try {
        if (!isNode()) {
            throw new FishAudioError({
                message: "The play function is only available in a Node.js environment.",
            });
        }

        const { spawn, spawnSync } = await importNodeBuiltin<typeof ChildProcess>("node:child_process");
        const { Readable } = await importNodeBuiltin<typeof Stream>("node:stream");

        // From here to the end of the setup nothing is awaited, so no error can come in between.
        if (failure !== undefined) {
            release();
            throw (failure as { error: unknown }).error;
        }

        if (spawnSync("ffplay", ["-version"], { stdio: "ignore" }).error) {
            throw new FishAudioError({
                message: `ffplay from ffmpeg not found, necessary to play audio.
            On mac you can install it with 'brew install ffmpeg'.
            On linux and windows you can install it from https://ffmpeg.org/`,
            });
        }

        // A web stream is read through its own reader: iterating it could not cancel it while a read waits for data.
        if (typeof (audio as Partial<ReadableStream<Uint8Array>> | undefined)?.getReader === "function") {
            reader = (audio as ReadableStream<Uint8Array>).getReader();
            // Nothing is read while ffplay has enough to play, so its error is taken from here.
            reader.closed.catch(fail);
        }
        const input = Readable.from(reader === undefined ? audio : chunksOf(reader));
        source = input;
        input.on("error", fail);

        const ffplay = spawn("ffplay", ["-autoexit", "-", "-nodisp"], {
            stdio: ["pipe", "ignore", "pipe"],
        });
        player = ffplay;
        // ffplay stopped reading: how it exits says why, so only the audio is released.
        ffplay.stdin.on("error", release);
        input.pipe(ffplay.stdin);

        const errorChunks: Buffer[] = [];
        ffplay.stderr.on("data", (chunk: Buffer) => {
            errorChunks.push(chunk);
        });

        await new Promise<void>((resolve, reject) => {
            ffplay.on("close", (code: number) => {
                // ffplay exits with 0 also for audio it cannot read, so ask whether it took all of it.
                const cut = !input.readableEnded || !ffplay.stdin.writableFinished;
                if (cut || failure !== undefined) {
                    release();
                }
                if (failure !== undefined) {
                    reject(failure.error);
                } else if (code === 0 && !cut) {
                    resolve();
                } else {
                    const error = Buffer.concat(errorChunks).toString();
                    reject(
                        new FishAudioError({
                            message: `ffplay exited with code ${code}${cut ? " before the end of the audio" : ""}. Stderr: ${error}`,
                        }),
                    );
                }
            });
            ffplay.on("error", (err: Error) => {
                release();
                reject(new FishAudioError({ message: `Failed to start ffplay: ${err.message}` }));
            });
        });
    } finally {
        // Released audio can still report an error, which must not end the process.
        if (!released) {
            stream?.off("error", fail);
        }
    }
}

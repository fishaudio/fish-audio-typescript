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
    // A Node.js stream can break before its error is listened for below; reading it then gives that error.
    const stream = audio as Partial<Stream.Readable> | undefined;
    const early = typeof stream?.on === "function" && typeof stream.off === "function" ? stream : undefined;
    early?.on?.("error", ignore);
    try {
        await playWithFfplay(audio);
    } finally {
        // One that is being destroyed can still report an error.
        if (!early?.destroyed) {
            early?.off?.("error", ignore);
        }
    }
}

function ignore(): void {}

async function playWithFfplay(audio: AsyncIterable<Uint8Array>): Promise<void> {
    if (!isNode()) {
        throw new FishAudioError({
            message: "The play function is only available in a Node.js environment.",
        });
    }

    const { spawn, spawnSync } = await importNodeBuiltin<typeof ChildProcess>("node:child_process");
    const { Readable } = await importNodeBuiltin<typeof Stream>("node:stream");

    if (spawnSync("ffplay", ["-version"], { stdio: "ignore" }).error) {
        throw new FishAudioError({
            message: `ffplay from ffmpeg not found, necessary to play audio.
            On mac you can install it with 'brew install ffmpeg'.
            On linux and windows you can install it from https://ffmpeg.org/`,
        });
    }

    // A web stream is read through its own reader: iterating it could not cancel it while a read waits for data.
    const reader =
        typeof (audio as Partial<ReadableStream<Uint8Array>> | undefined)?.getReader === "function"
            ? (audio as ReadableStream<Uint8Array>).getReader()
            : undefined;
    const source = Readable.from(reader === undefined ? audio : chunksOf(reader));
    // Ends audio that is not read to its end. Audio that is stays as it is.
    const release = (): void => {
        reader?.cancel().catch(() => {});
        if (audio instanceof Readable && !audio.readableEnded) {
            audio.destroy();
        }
        source.destroy();
    };
    const ffplay = spawn("ffplay", ["-autoexit", "-", "-nodisp"], {
        stdio: ["pipe", "ignore", "pipe"],
    });

    // Audio that breaks stops the playback, and its error is what play() reports once ffplay has exited.
    let broken: { error: Error } | undefined;
    const fail = (error: Error): void => {
        // Not an error from releasing the source after ffplay stopped reading.
        if (!ffplay.stdin.destroyed) {
            broken = { error };
            ffplay.stdin.destroy();
            ffplay.kill("SIGKILL");
        }
    };
    source.on("error", fail);
    // The source reads nothing while ffplay has enough to play, so a stream tells of its error itself.
    reader?.closed.catch(fail);
    if (audio instanceof Readable) {
        audio.on("error", fail);
    }
    // ffplay stopped reading: how it exits says why, so only the source is released.
    ffplay.stdin.on("error", release);
    source.pipe(ffplay.stdin);

    const errorChunks: Buffer[] = [];
    ffplay.stderr.on("data", (chunk: Buffer) => {
        errorChunks.push(chunk);
    });

    return new Promise<void>((resolve, reject) => {
        ffplay.on("close", (code: number) => {
            // ffplay exits with 0 also for audio it cannot read, so ask whether it took all of it.
            const cut = !source.readableEnded || !ffplay.stdin.writableFinished;
            if (cut) {
                release();
            } else if (audio instanceof Readable) {
                audio.off("error", fail);
            }
            if (broken !== undefined) {
                reject(broken.error);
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
}

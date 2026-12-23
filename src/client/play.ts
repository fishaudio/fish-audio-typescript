import type * as ChildProcess from "node:child_process";
import type * as Stream from "node:stream";
import { FishAudioError } from "../errors/FishAudioError.js";
import { importNodeBuiltin } from "../core/node.js";
import { isNode } from "./utils.js";

export async function play(audio: AsyncIterable<Uint8Array>): Promise<void> {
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

    // Iterating a stream cannot stop it while a read waits for data, so a stream is ended itself.
    const source =
        typeof ReadableStream !== "undefined" && audio instanceof ReadableStream
            ? Readable.fromWeb(audio as unknown as Parameters<typeof Readable.fromWeb>[0])
            : Readable.from(audio);
    const release = (): void => {
        source.destroy();
        (audio as { destroy?: () => void }).destroy?.();
    };
    const ffplay = spawn("ffplay", ["-autoexit", "-", "-nodisp"], {
        stdio: ["pipe", "ignore", "pipe"],
    });

    // Audio that breaks stops the playback, and its error is what play() reports once ffplay has exited.
    let broken: { error: Error } | undefined;
    source.on("error", (error: Error) => {
        // Not an error from releasing the source after ffplay stopped reading.
        if (!ffplay.stdin.destroyed) {
            broken = { error };
            ffplay.stdin.destroy();
            ffplay.kill("SIGKILL");
        }
    });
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
            release();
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

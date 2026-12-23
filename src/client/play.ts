import type * as ChildProcess from "node:child_process";
import type * as Stream from "node:stream";
import { FishAudioError } from "../errors/FishAudioError.js";
import { importNodeBuiltin } from "../core/node.js";
import { isNode } from "./utils.js";

interface Source {
    iterator: AsyncIterator<Uint8Array>;
    /** Ends a stream also while a read waits for data, which `iterator.return()` cannot do. */
    cancel?: (() => unknown) | undefined;
    /** Rejects when a web stream breaks, also while nothing is read from it. */
    closed?: Promise<unknown>;
}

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

/** A value that is no async iterable: Node.js reads it, or says why it cannot. */
async function* readByNode(audio: Iterable<Uint8Array>): AsyncGenerator<Uint8Array> {
    const { Readable } = await importNodeBuiltin<typeof Stream>("node:stream");
    yield* Readable.from(audio);
}

/** Every kind of audio as one iterator. */
function open(audio: AsyncIterable<Uint8Array>): Source {
    const stream = audio as Partial<ReadableStream<Uint8Array> & Stream.Readable> | undefined;
    if (typeof stream?.getReader === "function") {
        const reader = (audio as ReadableStream<Uint8Array>).getReader();
        return { iterator: chunksOf(reader), cancel: () => reader.cancel(), closed: reader.closed };
    }
    if (typeof stream?.[Symbol.asyncIterator] !== "function") {
        return { iterator: readByNode(audio as unknown as Iterable<Uint8Array>) };
    }
    return {
        iterator: audio[Symbol.asyncIterator](),
        cancel: typeof stream.destroy === "function" ? () => stream.destroy?.() : undefined,
    };
}

/**
 * Plays audio with `ffplay` (from ffmpeg) and resolves when it has played to
 * the end. Rejects with the audio's own error when the audio breaks, and with
 * a `FishAudioError` when `ffplay` is missing, fails, or quits before the end.
 */
export async function play(audio: AsyncIterable<Uint8Array>): Promise<void> {
    if (!isNode()) {
        throw new FishAudioError({
            message: "The play function is only available in a Node.js environment.",
        });
    }

    const { iterator, cancel, closed } = open(audio);
    // Read to its end, or broken: there is nothing left to release.
    let ended = false;
    let released = false;
    const read = async (): Promise<IteratorResult<Uint8Array>> => {
        try {
            const result = await iterator.next();
            ended = result.done === true;
            return result;
        } catch (error) {
            ended = true;
            throw error;
        }
    };
    // Read before anything is awaited: a Node.js stream reports an error once, and only to someone who reads it by then.
    const first = read();
    first.catch(() => {});

    let ffplay: ChildProcess.ChildProcess | undefined;
    let exit: Promise<number | null> | undefined;
    try {
        const { spawn, spawnSync } = await importNodeBuiltin<typeof ChildProcess>("node:child_process");
        if (spawnSync("ffplay", ["-version"], { stdio: "ignore" }).error) {
            throw new FishAudioError({
                message: `ffplay from ffmpeg not found, necessary to play audio.
            On mac you can install it with 'brew install ffmpeg'.
            On linux and windows you can install it from https://ffmpeg.org/`,
            });
        }

        let chunk = await first;

        const player = spawn("ffplay", ["-autoexit", "-", "-nodisp"], {
            stdio: ["pipe", "ignore", "pipe"],
        });
        ffplay = player;
        const exited = new Promise<number | null>((resolve, reject) => {
            player.on("close", resolve);
            player.on("error", (err: Error) => {
                reject(new FishAudioError({ message: `Failed to start ffplay: ${err.message}` }));
            });
        });
        exit = exited;
        exited.catch(() => {});
        // A failed write means that ffplay stopped reading: how it exits says why.
        player.stdin.on("error", () => {});
        const errorChunks: Buffer[] = [];
        player.stderr.on("data", (data: Buffer) => {
            errorChunks.push(data);
        });

        const write = (data: Uint8Array) =>
            new Promise<boolean>((resolve) => player.stdin.write(data, (error) => resolve(!error)));
        const send = async (): Promise<void> => {
            while (!chunk.done && !released) {
                // The next read starts with the write, so audio that breaks stops ffplay also while it has enough to play.
                const [next, written] = await Promise.all([read(), write(chunk.value)]);
                if (!written) {
                    return;
                }
                chunk = next;
            }
            player.stdin.end();
        };

        await new Promise<void>((resolve, reject) => {
            send().catch(reject);
            closed?.catch(reject);
            exited.then((code) => {
                // ffplay exits with 0 also for audio it cannot read, so ask whether it took all of it.
                const cut = !chunk.done || !player.stdin.writableFinished;
                if (code === 0 && !cut) {
                    resolve();
                    return;
                }
                const error = Buffer.concat(errorChunks).toString();
                reject(
                    new FishAudioError({
                        message: `ffplay exited with code ${code}${cut ? " before the end of the audio" : ""}. Stderr: ${error}`,
                    }),
                );
            }, reject);
        });
    } finally {
        released = true;
        if (!ended) {
            // Not awaited, and its errors are not the audio's: play() has its outcome.
            const release = async (end: (() => unknown) | undefined) => end?.();
            release(cancel).catch(() => {});
            release(() => iterator.return?.()).catch(() => {});
        }
        // Without a pid it never started.
        if (ffplay?.pid !== undefined) {
            ffplay.kill("SIGKILL");
            await exit?.catch(() => {});
        }
    }
}

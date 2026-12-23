import type * as ChildProcess from "node:child_process";
import type * as Stream from "node:stream";
import { FishAudioError } from "../errors/FishAudioError.js";
import { importNodeBuiltin } from "../core/node.js";
import { isNode } from "./utils.js";

interface Source {
    iterator: AsyncIterator<Uint8Array>;
    /** Ends a stream also while a read waits for data, which `iterator.return()` cannot do. */
    cancel?: (() => unknown) | undefined;
    /** Rejects as soon as a web stream breaks, also while nothing is read from it. */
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

    const { spawn } = await importNodeBuiltin<typeof ChildProcess>("node:child_process");
    const ffplay = spawn("ffplay", ["-autoexit", "-", "-nodisp"], {
        stdio: ["pipe", "ignore", "pipe"],
    });
    const exited = new Promise<number | null>((resolve, reject) => {
        ffplay.on("close", resolve);
        ffplay.on("error", (error: NodeJS.ErrnoException) => {
            const message =
                error.code === "ENOENT"
                    ? `ffplay from ffmpeg not found, necessary to play audio.
            On mac you can install it with 'brew install ffmpeg'.
            On linux and windows you can install it from https://ffmpeg.org/`
                    : `Failed to start ffplay: ${error.message}`;
            reject(new FishAudioError({ message }));
        });
    });
    // The audio is not touched before ffplay runs.
    await Promise.race([new Promise((resolve) => ffplay.once("spawn", resolve)), exited]);

    let source: Source | undefined;
    let ended = false;
    try {
        const { iterator, closed } = (source = open(audio));
        const { stdin, stderr } = ffplay;
        // A failed write means that ffplay stopped reading: how it exits says why.
        stdin.on("error", () => {});
        const errorChunks: Buffer[] = [];
        stderr.on("data", (data: Buffer) => {
            errorChunks.push(data);
        });

        // One piece at a time: the next is read when ffplay has taken the one before, so the audio may reuse its buffer.
        const send = async (): Promise<void> => {
            for (;;) {
                const { done, value } = await iterator.next();
                if (done) {
                    ended = true;
                    stdin.end();
                    return;
                }
                if (!(await new Promise<boolean>((resolve) => stdin.write(value, (error) => resolve(!error))))) {
                    return;
                }
            }
        };

        await new Promise<void>((resolve, reject) => {
            send().catch(reject);
            // An abort stops the sound at once, not when ffplay has taken the piece being written.
            closed?.catch(reject);
            exited.then((code) => {
                // ffplay exits with 0 also for audio it cannot read, so ask whether it took all of it.
                const cut = !ended || !stdin.writableFinished;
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
        // Not awaited, and its errors are not the audio's: play() has its outcome.
        const release = async (end: (() => unknown) | undefined) => end?.();
        if (!ended) {
            release(source?.cancel).catch(() => {});
        }
        release(() => source?.iterator.return?.()).catch(() => {});
        ffplay.kill("SIGKILL");
        await exited.catch(() => {});
    }
}

import type * as ChildProcess from "node:child_process";
import type * as Stream from "node:stream";
import { FishAudioError } from "../errors/FishAudioError.js";
import { PlaybackError } from "../errors/PlaybackError.js";
import { importNodeBuiltin } from "../core/node.js";
import { isNode } from "./utils.js";

/** How long an ffplay that stopped taking audio gets to exit, once the audio has ended, before it is killed. */
const STOP_GRACE_MS = 1000;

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

/** The error for an ffplay that did not start, whether `spawn()` throws or the child reports it. */
function startError({ code, message }: NodeJS.ErrnoException): FishAudioError {
    return new FishAudioError({
        message:
            code === "ENOENT"
                ? `ffplay from ffmpeg not found, necessary to play audio.
            On mac you can install it with 'brew install ffmpeg'.
            On linux and windows you can install it from https://ffmpeg.org/`
                : `Failed to start ffplay: ${message}`,
    });
}

/** Says now that nothing plays: the error follows only when the audio ends. */
function warnStillReceiving(): void {
    try {
        process.emitWarning(
            "ffplay stopped; still receiving the audio. When it is complete, a PlaybackError carries it, if there is any.",
            { code: "FISH_AUDIO_PLAYBACK_FAILED" },
        );
    } catch {
        // PlaybackError still comes, with the audio.
    }
}

/** One array with a buffer of its own; `Buffer.concat()` may return a part of a shared one. */
function join(pieces: Buffer[]): PlaybackError["audio"] {
    const audio = new Uint8Array(pieces.reduce((length, piece) => length + piece.length, 0));
    let offset = 0;
    for (const piece of pieces) {
        audio.set(piece, offset);
        offset += piece.length;
    }
    return audio;
}

/**
 * Plays audio with `ffplay` (from ffmpeg) and resolves when it has played to
 * the end. Keeps the whole audio in memory until then. Rejects with the
 * audio's own error when the audio breaks, and with a `FishAudioError` when
 * `ffplay` is missing or cannot be started; the audio is then not read.
 *
 * When `ffplay` fails or stops before the end, the audio is still read to its
 * end, and then the promise rejects with a `PlaybackError` that has the
 * complete audio in `audio`. If `ffplay` has stopped when the next audio is
 * sent to it, a process warning with the code `FISH_AUDIO_PLAYBACK_FAILED`
 * says so before that. Audio without any bytes resolves, also when `ffplay`
 * fails.
 *
 * A failure is noticed when `ffplay` stops taking audio before its end or
 * exits with an error. It can accept a short clip that it cannot read, such as
 * raw PCM, in full; `play()` then resolves without a sound.
 */
export async function play(audio: AsyncIterable<Uint8Array>): Promise<void> {
    if (!isNode()) {
        throw new FishAudioError({
            message: "The play function is only available in a Node.js environment.",
        });
    }

    const { spawn } = await importNodeBuiltin<typeof ChildProcess>("node:child_process");
    let ffplay: ChildProcess.ChildProcessByStdio<Stream.Writable, null, Stream.Readable>;
    try {
        ffplay = spawn("ffplay", ["-autoexit", "-", "-nodisp"], {
            stdio: ["pipe", "ignore", "pipe"],
        });
    } catch (error) {
        throw startError(error as NodeJS.ErrnoException);
    }
    const exited = new Promise((resolve) => ffplay.on("exit", resolve));
    /** Follows the exit when stderr is closed too. */
    const closed = new Promise<unknown>((resolve, reject) => {
        ffplay.on("close", resolve);
        ffplay.on("error", (error) => reject(startError(error)));
    });
    // The audio is not touched before ffplay runs.
    await Promise.race([new Promise((resolve) => ffplay.once("spawn", resolve)), closed]);

    const pieces: Buffer[] = [];
    let source: Source | undefined;
    let ended = false;
    let broken = false;
    try {
        const { iterator, closed: sourceClosed } = (source = open(audio));
        const { stdin, stderr } = ffplay;
        // The write that fails says it too.
        stdin.on("error", () => {});
        const errorChunks: Buffer[] = [];
        stderr.on("data", (data: Buffer) => {
            errorChunks.push(data);
        });

        let taking = true;
        // One piece at a time: the next is read when ffplay has taken the one before, so the audio may reuse its buffer.
        const receive = async (): Promise<void> => {
            for (;;) {
                // ffplay no longer sets the pace: audio that is always ready would hold up the warning and an abort.
                if (!taking) {
                    await new Promise((resolve) => setImmediate(resolve));
                }
                const { done, value } = await iterator.next();
                if (done) {
                    ended = true;
                    return;
                }
                // Before anything is awaited: the source may reuse its buffer as soon as it runs again.
                if (value.length > 0) {
                    pieces.push(Buffer.from(value));
                }
                if (taking) {
                    taking = await new Promise((resolve) => stdin.write(value, (error) => resolve(!error)));
                    if (broken) {
                        return;
                    }
                    if (!taking) {
                        warnStillReceiving();
                    }
                }
            }
        };

        await new Promise<void>((resolve, reject) => {
            receive().then(resolve, reject);
            // An abort stops the sound at once, not when ffplay has taken the piece being written.
            sourceClosed?.catch((error) => {
                broken = true;
                reject(error);
            });
        });

        stdin.end();
        const timer = taking ? undefined : setTimeout(() => ffplay.kill("SIGKILL"), STOP_GRACE_MS);
        await exited;
        clearTimeout(timer);

        // ffplay exits with 0 also for audio it cannot read, so ask whether it took all of it.
        const cut = !stdin.writableFinished;
        const { exitCode, signalCode } = ffplay;
        if (exitCode === 0 && !cut) {
            await closed;
            return;
        }
        stderr.destroy(); // A process that ffplay started can hold it open.
        // Without any audio there was nothing to play, whatever ffplay says about it.
        if (pieces.length > 0) {
            const how = exitCode === null ? `was ended by ${signalCode}` : `exited with code ${exitCode}`;
            const lines = Buffer.concat(errorChunks).toString().trim().split(/[\r\n]+/).slice(-2);
            throw new PlaybackError({
                message: `ffplay ${how}${cut ? " before the end of the audio" : ""}. The complete audio is in this error's \`audio\`. Stderr: ${lines.map((line) => line.slice(0, 300)).join("\n")}`,
                audio: join(pieces),
            });
        }
    } finally {
        // Not awaited, and its errors are not the audio's: play() has its outcome.
        const release = async (end: (() => unknown) | undefined) => end?.();
        if (!ended) {
            release(source?.cancel).catch(() => {});
        }
        release(() => source?.iterator.return?.()).catch(() => {});
        ffplay.kill("SIGKILL");
        await closed.catch(() => {});
        ffplay.removeAllListeners();
    }
}

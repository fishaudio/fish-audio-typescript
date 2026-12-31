import { ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { play } from "../src/client/play.js";
import { FishAudioError } from "../src/errors/FishAudioError.js";
import { PlaybackError } from "../src/errors/PlaybackError.js";

// A stand-in for ffplay, first on the PATH. It writes its pid, then plays
// (reads its input to the end), or quits at once as ffplay does on bad input.
const FFPLAY = `#!${process.execPath}
const { closeSync, writeFileSync } = require("node:fs");
if (process.argv.includes("-version")) process.exit(0);
writeFileSync(process.env.FAKE_FFPLAY_PID, String(process.pid));
if (process.env.FAKE_FFPLAY?.startsWith("quit")) {
    process.stderr.write("Input #0\\n" + "x".repeat(5000) + "\\nInvalid data\\n", () => process.exit(Number(process.env.FAKE_FFPLAY.slice(5))));
} else if (process.env.FAKE_FFPLAY === "bite") {
    process.stdin.once("data", () => process.exit(3)); // What is being written may be still to come.
} else if (process.env.FAKE_FFPLAY === "lingering") {
    closeSync(0); // It takes nothing more, but runs on.
    setTimeout(() => {}, 60_000);
} else if (process.env.FAKE_FFPLAY === "leaving") {
    closeSync(0); // It takes nothing more, and exits a little later.
    setTimeout(() => process.stderr.write("No device", () => process.exit(3)), 500);
} else if (process.env.FAKE_FFPLAY === "killed") {
    process.kill(process.pid, "SIGTERM");
} else if (process.env.FAKE_FFPLAY?.startsWith("held")) {
    // It plays and exits, but a process it started keeps its stderr open for a while.
    const [, code, ms] = process.env.FAKE_FFPLAY.split(" ");
    process.stdin.resume().on("end", () => {
        const script = "setTimeout(() => {}, " + ms + ")";
        const helper = require("node:child_process").spawn(process.execPath, ["-e", script], { stdio: ["ignore", "ignore", "inherit"] });
        writeFileSync(process.env.FAKE_FFPLAY_PID + ".helper", String(helper.pid));
        process.exit(Number(code));
    });
} else if (process.env.FAKE_FFPLAY === "stuck") {
    setTimeout(() => {}, 60_000); // It has enough to play and reads nothing.
} else if (process.env.FAKE_FFPLAY === "full") {
    setTimeout(() => process.stdin.resume(), 500); // It has enough to play and reads nothing until then.
    setTimeout(() => {}, 60_000);
} else {
    const chunks = [];
    const listen = () => process.stdin.on("data", (chunk) => chunks.push(chunk));
    setTimeout(listen, process.env.FAKE_FFPLAY === "slow" ? 300 : 0);
    process.stdin.on("end", () => {
        writeFileSync(process.env.FAKE_FFPLAY_PID + ".audio", Buffer.concat(chunks));
        // What it received is still playing.
        setTimeout(() => process.exit(process.env.FAKE_FFPLAY === "fail" ? 2 : 0), { long: 60_000, playing: 1500 }[process.env.FAKE_FFPLAY] ?? 0);
    });
}
`;

let dir: string;
let pidFile: string;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "fake-ffplay-"));
    pidFile = join(dir, "pid");
    writeFileSync(join(dir, "ffplay"), FFPLAY);
    chmodSync(join(dir, "ffplay"), 0o755);
    vi.stubEnv("PATH", `${dir}${delimiter}${process.env.PATH}`);
    vi.stubEnv("FAKE_FFPLAY_PID", pidFile);
});

afterEach(() => {
    vi.restoreAllMocks();
    for (const pid of [playerPid(), helperPid()]) if (runs(pid)) process.kill(pid, "SIGKILL");
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
});

const pidIn = (file: string) => (existsSync(file) ? Number(readFileSync(file, "utf8")) : 0);

/** 0 when no player has started. */
const playerPid = () => pidIn(pidFile);

/** The process that holds the stderr of a "held" player. */
const helperPid = () => pidIn(`${pidFile}.helper`);

function runs(pid: number): boolean {
    if (pid === 0) return false; // Signalling 0 would reach the test runner itself.
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

/** What play() rejects with, which must be a PlaybackError. */
const failure = async (audio: AsyncIterable<Uint8Array>): Promise<PlaybackError> => {
    const error = await play(audio).then(
        () => undefined,
        (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(PlaybackError);
    return error as PlaybackError;
};

const spyOnWarnings = () => vi.spyOn(process, "emitWarning").mockImplementation(() => {});

/** The child process of the next play(), and what is written to it. */
function spyOnPlayer() {
    const seen: { child?: ChildProcess; write?: ReturnType<typeof vi.fn> } = {};
    const emit = ChildProcess.prototype.emit;
    vi.spyOn(ChildProcess.prototype, "emit").mockImplementation(function (this: ChildProcess, ...args) {
        if (seen.child === undefined) {
            seen.child = this;
            seen.write = vi.spyOn(this.stdin!, "write") as never;
        }
        return emit.apply(this, args);
    });
    return seen;
}

/** The timers of a second or more that were started, and those of them that were not cleared. */
function spyOnTimers() {
    const set = vi.spyOn(globalThis, "setTimeout");
    const clear = vi.spyOn(globalThis, "clearTimeout");
    const started = () => set.mock.results.filter((_, call) => set.mock.calls[call]![1] === 1000).map(({ value }) => value);
    return { started, left: () => started().filter((timer) => !clear.mock.calls.some(([cleared]) => cleared === timer)) };
}

const same = (audio: Uint8Array, expected: Uint8Array) => Buffer.compare(audio, expected) === 0;

const played = () => readFileSync(`${pidFile}.audio`);

const playerRuns = () => runs(playerPid());

const playerStarted = () => vi.waitFor(() => expect(readFileSync(pidFile, "utf8")).not.toBe(""), 10_000);

describe.skipIf(process.platform === "win32")("play()", () => {
    it("plays the whole audio and resolves", async () => {
        async function* audio() {
            yield new Uint8Array(200_000);
            yield new Uint8Array(5);
        }
        await expect(play(audio())).resolves.toBeUndefined();
        expect(played().length).toBe(200_005);
    });

    it("lets a player that took all the audio play on for as long as it needs", async () => {
        vi.stubEnv("FAKE_FFPLAY", "playing");
        const timers = spyOnTimers();
        await expect(play(Readable.from([new Uint8Array(1000)]))).resolves.toBeUndefined();
        expect(timers.started()).toEqual([]);
    });

    it("rejects with the error of audio that breaks, and stops the player", async () => {
        vi.stubEnv("FAKE_FFPLAY", "long");
        const broken = new FishAudioError({ message: "the audio broke" });
        async function* audio() {
            yield new Uint8Array(1000);
            await playerStarted();
            throw broken;
        }
        await expect(play(audio())).rejects.toBe(broken);
        expect(playerRuns()).toBe(false);
    });

    // ffplay exits with 0 also for audio it cannot read.
    it.each([0, 1])("hands over the complete audio when the player quits early with code %i, and warns once", async (code) => {
        vi.stubEnv("FAKE_FFPLAY", `quit ${code}`);
        const warn = spyOnWarnings();
        const letters = "ABCDEFGHIJ".repeat(20);
        async function* audio() {
            const buffer = Buffer.alloc(100_000); // Reused, so play() must keep copies.
            for (const letter of letters) {
                yield buffer.fill(letter);
                yield new Uint8Array(0);
            }
        }
        const error = await failure(audio());
        expect(error).toBeInstanceOf(FishAudioError);
        expect(error.name).toBe("PlaybackError");
        expect(error.message).toBe(
            `ffplay exited with code ${code} before the end of the audio. The complete audio is in this error's \`audio\`. Stderr: ${"x".repeat(300)}\nInvalid data`,
        );
        expect(same(error.audio, Buffer.concat([...letters].map((letter) => Buffer.alloc(100_000, letter))))).toBe(true);
        expect(warn).toHaveBeenCalledOnce();
        expect(warn).toHaveBeenCalledWith(
            "ffplay stopped; still receiving the audio. When it is complete, a PlaybackError carries it, if there is any.",
            { code: "FISH_AUDIO_PLAYBACK_FAILED" },
        );
    });

    it("notices a player that exited between two pieces when it writes the next one", async () => {
        vi.stubEnv("FAKE_FFPLAY", "bite");
        const warn = spyOnWarnings();
        const warnings: number[] = [];
        async function* audio() {
            yield new Uint8Array([1]);
            await playerStarted();
            await vi.waitFor(() => expect(playerRuns()).toBe(false), 4000);
            await new Promise((resolve) => setTimeout(resolve, 50));
            warnings.push(warn.mock.calls.length);
            yield new Uint8Array([2]);
            warnings.push(warn.mock.calls.length);
            yield new Uint8Array([3]);
        }
        const error = await failure(audio());
        expect(warnings).toEqual([0, 1]);
        expect(warn).toHaveBeenCalledOnce();
        expect(error.message).toContain("ffplay exited with code 3 before the end of the audio.");
        expect([...error.audio]).toEqual([1, 2, 3]);
    });

    it("rejects without a warning when no audio follows after the player exited", async () => {
        vi.stubEnv("FAKE_FFPLAY", "bite");
        const warn = spyOnWarnings();
        async function* audio() {
            yield new Uint8Array([1]);
            await playerStarted();
            await vi.waitFor(() => expect(playerRuns()).toBe(false), 4000);
        }
        const error = await failure(audio());
        expect(error.message).toContain("ffplay exited with code 3 before the end of the audio.");
        expect([...error.audio]).toEqual([1]);
        expect(warn).not.toHaveBeenCalled();
    });

    it("hands over the complete audio when the player quits in the middle of a write", async () => {
        vi.stubEnv("FAKE_FFPLAY", "bite");
        const warn = spyOnWarnings();
        const error = await failure(Readable.from([new Uint8Array(5_000_000), new Uint8Array(5)]));
        expect(error.message).toContain("ffplay exited with code 3 before the end of the audio.");
        expect(error.audio.length).toBe(5_000_005);
        expect(warn).toHaveBeenCalledOnce();
    });

    it("hands over the complete audio when the player took all of it and then failed", async () => {
        vi.stubEnv("FAKE_FFPLAY", "fail");
        const warn = spyOnWarnings();
        const error = await failure(Readable.from([Buffer.from("invalid "), Buffer.from("audio")]));
        expect(error.message).toBe("ffplay exited with code 2. The complete audio is in this error's `audio`. Stderr: ");
        expect(Buffer.from(error.audio).toString()).toBe("invalid audio");
        expect(error.audio.buffer.byteLength).toBe(error.audio.length); // Not a part of a buffer that Node.js shares.
        expect(JSON.stringify(error)).toBe('{"name":"PlaybackError"}');
        expect(warn).not.toHaveBeenCalled();
    });

    it("keeps what the player got when a web stream reuses its buffer right after it handed it over", async () => {
        vi.stubEnv("FAKE_FFPLAY", "fail");
        const buffer = Buffer.from("A");
        let pulls = 0;
        const audio = new ReadableStream<Uint8Array>(
            {
                pull(controller) {
                    if (pulls++ === 2) return controller.close();
                    controller.enqueue(buffer);
                    process.nextTick(() => buffer.fill("B"));
                },
            },
            { highWaterMark: 0 }, // Pulled only when play() reads.
        );
        const error = await failure(audio);
        expect(played().toString()).toBe("AB");
        expect(Buffer.from(error.audio).toString()).toBe("AB");
    });

    it("names the signal that ended the player", async () => {
        vi.stubEnv("FAKE_FFPLAY", "killed");
        spyOnWarnings();
        const error = await failure(Readable.from([new Uint8Array(1_000_000)]));
        expect(error.message).toContain("ffplay was ended by SIGTERM before the end of the audio.");
    });

    it("still rejects with the audio when the warning throws", async () => {
        vi.stubEnv("FAKE_FFPLAY", "quit 1");
        const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => {
            throw new Error("no warnings here");
        });
        const error = await failure(Readable.from([new Uint8Array(1_000_000), new Uint8Array(1_000_000)]));
        expect(error.audio.length).toBe(2_000_000);
        expect(warn).toHaveBeenCalledOnce();
    });

    it("writes nothing more to a player that stopped, reads large audio to its end, and then kills it", async () => {
        vi.stubEnv("FAKE_FFPLAY", "lingering");
        const warn = spyOnWarnings();
        const player = spyOnPlayer();
        const timers = spyOnTimers();
        const pieces = 50;
        let ended = 0;
        async function* audio() {
            for (let piece = 0; piece < pieces; piece++) yield new Uint8Array(1_000_000).fill(piece);
            expect(playerRuns()).toBe(true);
            expect(timers.started()).toEqual([]);
            ended = Date.now();
        }
        const error = await failure(audio());
        const waited = Date.now() - ended;
        expect(waited).toBeGreaterThanOrEqual(990);
        expect(waited).toBeLessThan(3000);
        expect(playerRuns()).toBe(false);
        expect(player.write).toHaveBeenCalledOnce();
        expect(warn).toHaveBeenCalledOnce();
        expect(error.message).toContain("ffplay was ended by SIGKILL before the end of the audio.");
        expect(error.audio.length).toBe(pieces * 1_000_000);
        expect(error.audio.at(-1)).toBe(pieces - 1);
        expect(timers.started()).toHaveLength(1);
        expect(timers.left()).toEqual([]);
    });

    it("delivers the warning and lets the caller abort while audio is always ready after the player stopped", async () => {
        vi.stubEnv("FAKE_FFPLAY", "quit 1");
        const order: string[] = [];
        let onWarning = () => {};
        const listener = (warning: Error & { code?: string }) => {
            if (warning.code !== "FISH_AUDIO_PLAYBACK_FAILED") return;
            order.push("warning");
            onWarning();
        };
        process.on("warning", listener);
        try {
            async function* audio() {
                yield new Uint8Array(1_000_000); // Refused.
                for (let piece = 0; piece < 1000; piece++) yield new Uint8Array(10);
                order.push("end of the audio");
            }
            await play(audio()).catch((error: Error) => order.push(error.name));
            expect(order).toEqual(["warning", "end of the audio", "PlaybackError"]);

            const broken = new Error("aborted");
            let pieces = 0;
            const web = new ReadableStream<Uint8Array>({
                start: (controller) => void (onWarning = () => controller.error(broken)),
                pull(controller) {
                    controller.enqueue(new Uint8Array(pieces++ === 0 ? 1_000_000 : 10));
                    if (pieces === 100_000) controller.close(); // Without an end it would never fail, only hang.
                },
            });
            await expect(play(web)).rejects.toBe(broken);
        } finally {
            process.off("warning", listener);
        }
    });

    it("lets a player that stopped taking audio exit by itself", async () => {
        vi.stubEnv("FAKE_FFPLAY", "leaving");
        spyOnWarnings();
        const timers = spyOnTimers();
        const error = await failure(Readable.from([new Uint8Array(1_000_000)]));
        expect(error.message).toMatch(/^ffplay exited with code 3 before the end of the audio\..* Stderr: No device$/);
        expect(timers.started()).toHaveLength(1);
        expect(timers.left()).toEqual([]);
    });

    it("does not wait for a process that holds the stderr of a player that failed", async () => {
        vi.stubEnv("FAKE_FFPLAY", "held 2 60000");
        expect((await failure(Readable.from([new Uint8Array(5)]))).message).toContain("ffplay exited with code 2.");
        expect(runs(helperPid())).toBe(true);
    });

    it("resolves only when the stderr of a player that succeeded is closed", async () => {
        vi.stubEnv("FAKE_FFPLAY", "held 0 1000");
        await play(Readable.from([new Uint8Array(5)]));
        expect(runs(helperPid())).toBe(false);
    });

    it.each(["fail", "quit 1"])("resolves without any audio bytes when the player does: %s", async (player) => {
        vi.stubEnv("FAKE_FFPLAY", player);
        const warn = spyOnWarnings();
        await expect(play(Readable.from([]))).resolves.toBeUndefined();
        async function* empty() {
            yield new Uint8Array(0);
            await playerStarted();
            if (player !== "fail") await vi.waitFor(() => expect(playerRuns()).toBe(false), 4000);
            yield new Uint8Array(0);
        }
        expect(warn).not.toHaveBeenCalled();
        rmSync(pidFile); // That of the first player.
        await expect(play(empty())).resolves.toBeUndefined();
        // An empty piece is written like any other, so the player that quit refuses the second one.
        expect(warn).toHaveBeenCalledTimes(player === "fail" ? 0 : 1);
    });

    it.each(["", "quit 1"])("lets the caller abort while empty pieces are always ready, with the player: %s", async (player) => {
        vi.stubEnv("FAKE_FFPLAY", player);
        const abort = new AbortController();
        const abortSoon = () => process.nextTick(() => abort.abort());
        // A player that quits is aborted only once it has stopped.
        const warn = vi.spyOn(process, "emitWarning").mockImplementation(abortSoon);
        let pulls = 0;
        const audio = new ReadableStream<Uint8Array>(
            {
                start: (controller) => abort.signal.addEventListener("abort", () => controller.error(abort.signal.reason)),
                async pull(controller) {
                    if (pulls++ === 0 && player === "") abortSoon();
                    if (pulls === 2 && player !== "") {
                        await playerStarted();
                        await vi.waitFor(() => expect(playerRuns()).toBe(false), 4000);
                    }
                    controller.enqueue(new Uint8Array(0));
                    if (pulls === 100_000) controller.close(); // Without an end it would never fail, only hang.
                },
            },
            { highWaterMark: 0 }, // Pulled only when play() reads.
        );
        const error = await play(audio).catch((reason: unknown) => reason);
        expect(error).toBe(abort.signal.reason);
        expect(abort.signal.reason).toMatchObject({ name: "AbortError" });
        expect(warn).toHaveBeenCalledTimes(player === "" ? 0 : 1);
    });

    it.each<[string, string, () => AsyncIterable<Uint8Array>]>([
        ["resolved", "", () => Readable.from([new Uint8Array(5)])],
        ["rejected with the audio", "quit 1", () => Readable.from([new Uint8Array(1_000_000)])],
        [
            "rejected with the audio's own error",
            "long",
            () => {
                const audio = new PassThrough();
                playerStarted().then(() => audio.destroy(new Error("canceled")));
                return audio;
            },
        ],
    ])("leaves no listener and no timer when it has %s", async (_name, fake, make) => {
        vi.stubEnv("FAKE_FFPLAY", fake);
        spyOnWarnings();
        const player = spyOnPlayer();
        const timers = spyOnTimers();
        const audio = make() as Readable;
        await play(audio).catch(() => {});
        expect(timers.left()).toEqual([]);

        const plain = make() as Readable;
        const read = async () => {
            for await (const _ of plain);
        };
        await read().catch(() => {});
        expect(audio.eventNames()).toEqual(plain.eventNames());
        expect(player.child!.eventNames()).toEqual([]);
        expect(player.child!.stderr!.destroyed).toBe(true);
        expect(player.child!.stdin!.destroyed).toBe(true);
    });

    it("rejects with the audio's own error when it breaks after the player stopped", async () => {
        vi.stubEnv("FAKE_FFPLAY", "lingering");
        const warn = spyOnWarnings();
        const broken = new Error("aborted");
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const audio = new ReadableStream<Uint8Array>({ start: (own) => void (controller = own) });
        controller.enqueue(new Uint8Array(1_000_000));
        const outcome = expect(play(audio)).rejects.toBe(broken);
        await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce(), 4000);
        controller.error(broken);
        await outcome;
        expect(playerRuns()).toBe(false);
        expect(warn).toHaveBeenCalledOnce();
    });

    it.each(["web", "Node.js"])("rejects when a %s stream breaks while the player has enough to play", async (kind) => {
        // The error of a web stream is seen at once, of a Node.js stream at the next read.
        vi.stubEnv("FAKE_FFPLAY", kind === "web" ? "stuck" : "full");
        const warn = spyOnWarnings();
        const broken = new Error("aborted");
        const chunk = new Uint8Array(1_000_000);
        let breakIt: () => void;
        let audio: AsyncIterable<Uint8Array>;
        if (kind === "web") {
            audio = new ReadableStream<Uint8Array>({
                start(controller) {
                    controller.enqueue(chunk);
                    controller.enqueue(chunk);
                    breakIt = () => controller.error(broken);
                },
            });
        } else {
            const stream = new Readable({ read() {} });
            stream.push(chunk);
            stream.push(chunk);
            breakIt = () => stream.destroy(broken);
            audio = stream;
        }
        const outcome = expect(play(audio)).rejects.toBe(broken);
        await playerStarted();
        await new Promise((resolve) => setTimeout(resolve, 100));
        breakIt!();
        await outcome;
        expect(playerRuns()).toBe(false);
        await new Promise((resolve) => setTimeout(resolve, 50)); // A write that was going on has failed by now.
        expect(warn).not.toHaveBeenCalled();
    });

    it.each<[string, (error: Error) => [PassThrough, () => void]]>([
        [
            "that is destroyed",
            (error) => {
                const audio = new PassThrough();
                return [audio, () => audio.destroy(error)];
            },
        ],
        [
            "merged from others that forwards an error and then ends",
            (error) => {
                const input = new PassThrough();
                const merged = new PassThrough();
                input.on("error", (inputError) => {
                    merged.emit("error", inputError);
                    merged.end();
                });
                return [merged, () => input.destroy(error)];
            },
        ],
    ])("rejects with the error of a Node.js stream %s before its first audio", async (_name, make) => {
        const broken = new Error("canceled");
        const [audio, breakIt] = make(broken);
        const outcome = expect(play(audio)).rejects.toBe(broken);
        await playerStarted();
        breakIt();
        await outcome;
        expect(playerRuns()).toBe(false);
    });

    it.each([
        ["is missing", "ffplay from ffmpeg not found"],
        ["may not be run", "Failed to start ffplay: spawn ffplay EACCES"],
        ["cannot be started and spawn() itself throws", "Failed to start ffplay: spawn E2BIG"],
    ])("does not touch the audio when ffplay %s", async (name, message) => {
        if (name === "is missing") rmSync(join(dir, "ffplay"));
        else if (name === "may not be run") chmodSync(join(dir, "ffplay"), 0o644);
        else {
            vi.spyOn(process.getBuiltinModule("node:child_process"), "spawn").mockImplementation(() => {
                throw Object.assign(new Error("spawn E2BIG"), { code: "E2BIG" });
            });
        }
        vi.stubEnv("PATH", dir);
        const warn = spyOnWarnings();
        const started = vi.fn();
        async function* generator() {
            started();
            yield new Uint8Array(1000);
        }
        const node = new PassThrough();
        const web = new ReadableStream<Uint8Array>();
        for (const audio of [generator(), node, web]) {
            const error = await play(audio).catch((reason: unknown) => reason);
            expect(error).toBeInstanceOf(FishAudioError);
            expect(error).not.toBeInstanceOf(PlaybackError);
            expect((error as Error).message).toContain(message);
        }
        expect(warn).not.toHaveBeenCalled();
        expect(started).not.toHaveBeenCalled();
        expect(node.destroyed).toBe(false);
        expect(node.eventNames()).toEqual(new PassThrough().eventNames());
        expect(web.locked).toBe(false);
    });

    // An error that nobody handles would fail this run.
    it("does not end the process when releasing a Node.js stream fails", async () => {
        const audio = new Readable({
            objectMode: true,
            read() {},
            destroy: (_error, done) => done(new Error("release failed")),
        });
        audio.push(42); // Not audio.
        await expect(play(audio)).rejects.toThrow(TypeError);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(audio.destroyed).toBe(true);
    });

    it("plays audio that reuses its buffer, also when the player is slow to read", async () => {
        vi.stubEnv("FAKE_FFPLAY", "slow");
        const size = 200_000; // More than a pipe holds.
        async function* audio() {
            const buffer = Buffer.alloc(size);
            for (const letter of "ABC") yield buffer.fill(letter);
        }
        await play(audio());
        const expected = Buffer.concat(["A", "B", "C"].map((letter) => Buffer.alloc(size, letter)));
        expect(played().equals(expected)).toBe(true);
    });

    it("calls return() of an iterator whose read failed", async () => {
        const broken = new Error("read failed");
        const release = vi.fn(async () => {
            throw new Error("release failed");
        });
        const next = vi.fn(async () => Promise.reject(broken));
        await expect(play({ [Symbol.asyncIterator]: () => ({ next, return: release }) })).rejects.toBe(broken);
        expect(next).toHaveBeenCalledOnce();
        expect(release).toHaveBeenCalledOnce();
    });

    it("rejects with the error of a Node.js stream that had reported it before the call", async () => {
        const broken = new Error("canceled before");
        const old = new PassThrough();
        old.on("error", () => {});
        old.destroy(broken);
        await new Promise((resolve) => setTimeout(resolve, 20));
        await expect(play(old)).rejects.toBe(broken);
        expect(playerRuns()).toBe(false);
    });

    it("reads an iterable that has on() but no off(), and asks it for no events", async () => {
        const on = vi.fn();
        const audio = {
            on,
            async *[Symbol.asyncIterator]() {
                yield new Uint8Array(1000);
            },
        };
        await expect(play(audio)).resolves.toBeUndefined();
        expect(on).not.toHaveBeenCalled();
    });

    it.each<[string, unknown, number]>([
        ["a list of chunks", [new Uint8Array(1000), new Uint8Array(5)], 1005],
        ["one Buffer", Buffer.alloc(1005), 1005],
        ["no audio", [], 0],
    ])("plays %s", async (_name, audio, size) => {
        await expect(play(audio as never)).resolves.toBeUndefined();
        expect(played().length).toBe(size);
    });

    it("leaves a stream as it was after the whole audio: unlocked, without a listener of its own", async () => {
        const web = new Blob([new Uint8Array(1000)]).stream();
        await play(web);
        await expect(web.cancel()).resolves.toBeUndefined();

        const node = Readable.from([new Uint8Array(1000)]);
        await play(node);
        const plain = Readable.from([new Uint8Array(1000)]);
        for await (const _ of plain);
        expect(node.listenerCount("error")).toBe(plain.listenerCount("error"));
    });

    it("rejects with the error of a web stream that breaks", async () => {
        vi.stubEnv("FAKE_FFPLAY", "long");
        const broken = new FishAudioError({ message: "the connection was lost" });
        const audio = new ReadableStream<Uint8Array>({
            async start(controller) {
                controller.enqueue(new Uint8Array(1000));
                await playerStarted();
                controller.error(broken);
            },
        });
        await expect(play(audio)).rejects.toBe(broken);
        expect(playerRuns()).toBe(false);
    });

    it("starts no player for a value it cannot read", async () => {
        await expect(play(undefined as never)).rejects.toThrow(TypeError);
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(existsSync(pidFile)).toBe(false);
    });
});

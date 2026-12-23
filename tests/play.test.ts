import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { play } from "../src/client/play.js";
import { FishAudioError } from "../src/errors/FishAudioError.js";

// A stand-in for ffplay, first on the PATH. It writes its pid, then plays
// (reads its input to the end), or quits at once as ffplay does on bad input.
const FFPLAY = `#!${process.execPath}
const { writeFileSync } = require("node:fs");
if (process.argv.includes("-version")) process.exit(0);
writeFileSync(process.env.FAKE_FFPLAY_PID, String(process.pid));
if (process.env.FAKE_FFPLAY?.startsWith("quit")) {
    process.stderr.write("Invalid data", () => process.exit(Number(process.env.FAKE_FFPLAY.slice(5))));
} else if (process.env.FAKE_FFPLAY === "bite") {
    process.stdin.once("data", () => process.exit(3)); // Most of what is being written is still to come.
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
        setTimeout(() => process.exit(0), process.env.FAKE_FFPLAY === "long" ? 60_000 : 0);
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
    const pid = playerPid();
    if (runs(pid)) process.kill(pid, "SIGKILL");
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
});

/** 0 when no player has started. */
const playerPid = () => (existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8")) : 0);

function runs(pid: number): boolean {
    if (pid === 0) return false; // Signalling 0 would reach the test runner itself.
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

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
    // It quits during a write, or while the next piece of audio is awaited.
    it.each([
        [0, 1],
        [1, 1],
        [0, 700],
    ])("rejects when the player quits early with code %i, with audio every %i ms, and stops reading it", async (code, gap) => {
        vi.stubEnv("FAKE_FFPLAY", `quit ${code}`);
        let released = false;
        async function* audio() {
            try {
                for (;;) {
                    yield new Uint8Array(100_000);
                    await new Promise((resolve) => setTimeout(resolve, gap));
                }
            } finally {
                released = true;
                throw new Error("releasing the audio failed");
            }
        }
        await expect(play(audio())).rejects.toThrow(
            `ffplay exited with code ${code} before the end of the audio. Stderr: Invalid data`,
        );
        await vi.waitFor(() => expect(released).toBe(true), 5000);
    });

    it.each(["web", "Node.js"])("ends a %s stream that has stalled when the player quits", async (kind) => {
        vi.stubEnv("FAKE_FFPLAY", "quit 0");
        const ended = vi.fn();
        const audio =
            kind === "web"
                ? new ReadableStream<Uint8Array>({
                      start: (controller) => controller.enqueue(new Uint8Array(1000)),
                      cancel: ended,
                  })
                : new Readable({
                      read() {},
                      destroy(error, done) {
                          ended();
                          done(error);
                      },
                  });
        if (audio instanceof Readable) audio.push(new Uint8Array(1000));
        await expect(play(audio)).rejects.toThrow("before the end of the audio");
        await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
        if (audio instanceof ReadableStream) await vi.waitFor(() => expect(audio.locked).toBe(false));
    });

    it.each(["web", "Node.js"])("rejects when a %s stream breaks while the player has enough to play", async (kind) => {
        // The error of a web stream is seen at once, of a Node.js stream at the next read.
        vi.stubEnv("FAKE_FFPLAY", kind === "web" ? "stuck" : "full");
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

    it("does not touch the audio when ffplay is missing", async () => {
        vi.stubEnv("PATH", join(dir, "empty"));
        const started = vi.fn();
        async function* generator() {
            started();
            yield new Uint8Array(1000);
        }
        const node = new PassThrough();
        const web = new ReadableStream<Uint8Array>();
        for (const audio of [generator(), node, web]) {
            await expect(play(audio)).rejects.toThrow("ffplay from ffmpeg not found");
        }
        expect(started).not.toHaveBeenCalled();
        expect(node.destroyed).toBe(false);
        expect(node.eventNames()).toEqual(new PassThrough().eventNames());
        expect(web.locked).toBe(false);
    });

    // An error that nobody handles would fail this run.
    it("does not end the process when releasing a Node.js stream fails", async () => {
        vi.stubEnv("FAKE_FFPLAY", "quit 1");
        const audio = new Readable({ read() {}, destroy: (_error, done) => done(new Error("release failed")) });
        audio.push(new Uint8Array(1000));
        await expect(play(audio)).rejects.toThrow("ffplay exited with code 1");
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

    it("rejects when the player quits in the middle of a write", async () => {
        vi.stubEnv("FAKE_FFPLAY", "bite");
        async function* audio() {
            yield new Uint8Array(5_000_000);
            await new Promise(() => {}); // Stalled for good.
        }
        await expect(play(audio())).rejects.toThrow("ffplay exited with code 3 before the end of the audio. Stderr: ");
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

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
} else if (process.env.FAKE_FFPLAY === "full") {
    setTimeout(() => {}, 60_000); // It has enough to play and reads nothing.
} else {
    let size = 0;
    process.stdin.on("data", (chunk) => (size += chunk.length));
    process.stdin.on("end", () => {
        writeFileSync(process.env.FAKE_FFPLAY_PID + ".size", String(size));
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

const playerRuns = () => runs(playerPid());

const playerStarted = () => vi.waitFor(() => expect(readFileSync(pidFile, "utf8")).not.toBe(""), 10_000);

describe.skipIf(process.platform === "win32")("play()", () => {
    it("plays the whole audio and resolves", async () => {
        async function* audio() {
            yield new Uint8Array(200_000);
            yield new Uint8Array(5);
        }
        await expect(play(audio())).resolves.toBeUndefined();
        expect(readFileSync(`${pidFile}.size`, "utf8")).toBe("200005");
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

    it.each(["web", "Node.js"])("stops at once when a %s stream breaks while the player has enough to play", async (kind) => {
        vi.stubEnv("FAKE_FFPLAY", "full");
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
        const played = play(audio);
        await playerStarted();
        await new Promise((resolve) => setTimeout(resolve, 100));
        breakIt!();
        await expect(played).rejects.toBe(broken);
        expect(playerRuns()).toBe(false);
    });

    // From a timer, where Node.js reports the error before play() has loaded its modules.
    it.each<[string, (error: Error) => Readable]>([
        [
            "that is destroyed",
            (error) => {
                const audio = new PassThrough();
                process.nextTick(() => audio.destroy(error));
                return audio;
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
                merged.write(new Uint8Array(1000));
                process.nextTick(() => input.destroy(error));
                return merged;
            },
        ],
    ])("rejects with the error of a Node.js stream %s right after the call", async (_name, make) => {
        const broken = new Error("canceled at once");
        const outcome = await new Promise<unknown>((resolve) =>
            setImmediate(() => void play(make(broken)).then(() => resolve("played"), resolve)),
        );
        expect(outcome).toBe(broken);
        expect(playerRuns()).toBe(false);
    });

    // Without a player on the PATH. An error that nobody handles would fail this run.
    it.each<[string, (audio: PassThrough) => void]>([
        ["is destroyed right after the call", (audio) => audio.destroy(new Error("canceled at once"))],
        ["fails when it is released", (audio) => (audio._destroy = (_error, done) => done(new Error("release failed")))],
    ])("rejects when ffplay is missing and a Node.js stream %s", async (_name, act) => {
        vi.stubEnv("PATH", join(dir, "empty"));
        const audio = new PassThrough();
        const played = play(audio);
        act(audio);
        await expect(played).rejects.toThrow("ffplay from ffmpeg not found");
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(audio.destroyed).toBe(true);
    });

    it("rejects with the error of a Node.js stream that was destroyed before the call", async () => {
        const broken = new Error("canceled before");
        const fresh = new PassThrough();
        fresh.destroy(broken);
        await expect(play(fresh)).rejects.toBe(broken);

        const old = new PassThrough();
        old.on("error", () => {});
        old.destroy(broken);
        await new Promise((resolve) => setTimeout(resolve, 20));
        await expect(play(old)).rejects.toBe(broken);
        expect(playerPid()).toBe(0);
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

    it.each<[string, unknown, string]>([
        ["a list of chunks", [new Uint8Array(1000), new Uint8Array(5)], "1005"],
        ["one Buffer", Buffer.alloc(1005), "1005"],
        ["no audio", [], "0"],
    ])("plays %s", async (_name, audio, size) => {
        await expect(play(audio as never)).resolves.toBeUndefined();
        expect(readFileSync(`${pidFile}.size`, "utf8")).toBe(size);
    });

    it("leaves a stream as it was after the whole audio: unlocked, without a listener", async () => {
        const web = new Blob([new Uint8Array(1000)]).stream();
        await play(web);
        await expect(web.cancel()).resolves.toBeUndefined();

        const node = Readable.from([new Uint8Array(1000)]);
        await play(node);
        expect(node.listeners("error").map((listener) => listener.name)).not.toContain("fail");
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

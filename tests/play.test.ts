import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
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
    if (playerRuns()) process.kill(playerPid(), "SIGKILL");
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
});

const playerPid = () => Number(readFileSync(pidFile, "utf8"));

function playerRuns(): boolean {
    if (!existsSync(pidFile)) return false;
    try {
        process.kill(playerPid(), 0);
        return true;
    } catch {
        return false;
    }
}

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

    it("starts no player for a value it cannot read", async () => {
        await expect(play(undefined as never)).rejects.toThrow(TypeError);
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(existsSync(pidFile)).toBe(false);
    });
});

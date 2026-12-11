/// <reference types="node" />
/**
 * An error body is read once, and its message reads no more of it than it
 * can show: a large body costs about what reading it as text and JSON costs,
 * not a multiple of it. Peak memory is measured in a new Node process, so the
 * test runner's own memory does not count.
 *
 * Run alone: npx vitest run tests/error-memory.test.ts
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

let dir: string;
let scripts = 0;

beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "fish-audio-memory-"));
    await build({
        entryPoints: [join(ROOT, "src/index.ts")],
        bundle: true,
        platform: "node",
        format: "cjs",
        packages: "external",
        outfile: join(dir, "sdk.cjs"),
        logLevel: "silent",
    });
});

afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
});

/**
 * Serves `makeBody()` (CommonJS source returning a Buffer) as the error body
 * of `voices.get()`, and returns how much the process's peak memory grew in
 * MiB for that one error, after a warm-up error, with the message it gave.
 */
async function peakGrowth(status: number, contentType: string, makeBody: string): Promise<{ mib: number; message: string }> {
    const file = join(dir, `memory-${scripts++}.cjs`);
    await writeFile(
        file,
        `
const sdk = require("./sdk.cjs");
const http = require("node:http");
const big = (${makeBody})();
let body = Buffer.from('{"message":"warm"}');
const server = http.createServer((request, response) => {
    request.resume();
    request.on("end", () => {
        response.writeHead(${status}, { "Content-Type": ${JSON.stringify(contentType)} });
        response.end(body);
    });
});
server.listen(0, "127.0.0.1", async () => {
    const client = new sdk.FishAudioClient({ apiKey: "key", baseUrl: "http://127.0.0.1:" + server.address().port });
    const fail = async () => {
        try {
            await client.voices.get("v", { maxRetries: 0 });
        } catch (error) {
            return error;
        }
    };
    await fail();
    const before = process.resourceUsage().maxRSS;
    body = big;
    const error = await fail();
    const after = process.resourceUsage().maxRSS;
    console.log(JSON.stringify({ mib: (after - before) / 1024, message: error.message }));
    server.close();
});
`,
    );
    const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, [file], {
            cwd: dir,
            env: { ...process.env, NODE_PATH: join(ROOT, "node_modules"), NODE_OPTIONS: "" },
            stdio: ["ignore", "pipe", "pipe"],
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (chunk) => (stdout += chunk));
        child.stderr.on("data", (chunk) => (stderr += chunk));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve(stdout) : reject(new Error(stderr))));
    });
    return JSON.parse(output) as { mib: number; message: string };
}

// Peak growth in MiB measured on Node 24, three runs each, for the base
// (origin/main at fc1f9cd), for edccb7c (which formatted whole validation
// values) and for this code. Each bound sits well above the base and this
// code, and below what formatting whole values costs.
describe("the memory an error body costs", () => {
    // Base 82–89, edccb7c 82–83, this code 85–87; a draft that read the bytes
    // and built a second Response measured 135.
    it("a 16 MiB text body", async () => {
        const { mib, message } = await peakGrowth(404, "text/plain", `() => Buffer.alloc(16 * 1024 * 1024, "x")`);
        expect(message).toBe("HTTP 404: Not Found on GET /model/{voice_id}");
        expect(mib).toBeLessThan(112);
    }, 60_000);

    // Base 29–32, edccb7c 159–165, this code 28–30.
    it("a validation entry with a 2 MiB msg", async () => {
        const { mib, message } = await peakGrowth(
            422,
            "application/json",
            `() => Buffer.from(JSON.stringify({ detail: [{ loc: ["body", "text"], msg: "m".repeat(2 * 1024 * 1024), input: "x" }] }))`,
        );
        expect(message).toMatch(/^HTTP 422: body\.text: m+…$/);
        expect(mib).toBeLessThan(80);
    }, 60_000);

    // Base 39–42, edccb7c 89–91, this code 41–42.
    it("a validation entry with a location of 100,000 parts", async () => {
        const { mib, message } = await peakGrowth(
            422,
            "application/json",
            `() => Buffer.from(JSON.stringify({ detail: [{ loc: Array.from({ length: 100000 }, (_, i) => "part" + i), msg: "bad" }] }))`,
        );
        expect(message).toMatch(/^HTTP 422: ….*part99999: bad$/);
        expect(mib).toBeLessThan(65);
    }, 60_000);
});

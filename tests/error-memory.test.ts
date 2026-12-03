/// <reference types="node" />
/**
 * An error body is read once: a large one costs about what reading it as text
 * costs, not a multiple of it. Peak memory is measured in a new Node process,
 * so the test runner's own memory does not count.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BODY_MIB = 16;

let dir: string;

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

const SCRIPT = `
const sdk = require("./sdk.cjs");
const http = require("node:http");
const big = Buffer.alloc(${BODY_MIB} * 1024 * 1024, "x");
let body = Buffer.from('{"message":"warm"}');
const server = http.createServer((request, response) => {
    request.resume();
    request.on("end", () => {
        response.writeHead(404, { "Content-Type": "text/plain" });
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
    console.log(JSON.stringify({ grownKiB: after - before, kept: typeof error.body === "string" ? error.body.length : -1 }));
    server.close();
});
`;

describe("a large error body", () => {
    it("raises peak memory about as much as 0.5.0 did", async () => {
        const file = join(dir, "memory.cjs");
        await writeFile(file, SCRIPT);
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
        const { grownKiB, kept } = JSON.parse(output) as { grownKiB: number; kept: number };
        expect(kept).toBe(BODY_MIB * 1024 * 1024);
        // The growth includes the local server sending the body. On Node 24,
        // 0.5.0 measured about 83 MiB here and an earlier draft that copied
        // the body twice more about 135 MiB; the bound sits between them.
        expect(grownKiB / 1024).toBeLessThan(7 * BODY_MIB);
    }, 60_000);
});

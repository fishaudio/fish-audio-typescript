// Bundles a browser page that imports the installed package with Vite, esbuild
// (platform browser) and webpack 5, each with its defaults: no polyfill and no
// alias. A build fails the check when it fails, warns, or puts a Node.js
// built-in (or a stand-in for one) in the bundle. smoke-pack.mjs calls it on
// the installed tarball.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join } from "node:path";
import { build as esbuild } from "esbuild";
import { build as viteBuild, createLogger } from "vite";
import webpack from "webpack";

// What a web page writes: the client, text to speech, voices and the error
// classes, then the whole entry, so that nothing of it is left out of the check.
const page = `
import * as fishAudio from "fish-audio";
import { FishAudioClient, FishAudioError, FishAudioTimeoutError, FishAudioConnectionError, NotFoundError } from "fish-audio";

const client = new FishAudioClient({ apiKey: "set-by-proxy", baseUrl: "/api/fish" });
globalThis.page = {
    fishAudio,
    speak: (text) => client.textToSpeech.convert({ text }),
    search: (title) => client.voices.search({ title }),
    voice: (id) => client.voices.get(id),
    kind: (error) =>
        error instanceof NotFoundError ? "not found"
        : error instanceof FishAudioTimeoutError ? "timeout"
        : error instanceof FishAudioConnectionError ? "connection"
        : error instanceof FishAudioError ? "api" : "other",
};
`;

const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
// An import or require of a built-in that a bundler left in the output.
const builtinImport = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)["']([^"']+)["']/g;

/** The problems of one bundle: its warnings, and each built-in it still imports. */
function problemsOf(code, warnings) {
    const problems = [...warnings];
    // Block comments are left out: the SDK's doc comments show `import ... from "fs"` in examples.
    for (const [, specifier] of code.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(builtinImport)) {
        if (builtins.has(specifier)) problems.push(`imports the Node.js built-in "${specifier}"`);
    }
    if (code.includes("__vite-browser-external")) problems.push("has Vite's stand-in for a Node.js built-in");
    return problems;
}

/** @param {string} dir A project with the package installed in node_modules. */
export async function checkBrowserBundles(dir) {
    const app = join(dir, "browser-app");
    mkdirSync(app, { recursive: true });
    writeFileSync(join(app, "main.js"), page);
    writeFileSync(join(app, "index.html"), '<!doctype html><script type="module" src="./main.js"></script>\n');

    const failed = [];
    for (const [name, bundle] of Object.entries(bundlers)) {
        let problems;
        try {
            problems = await bundle(app);
        } catch (error) {
            problems = [`the build failed: ${String(error.message ?? error).split("\n").slice(0, 6).join("\n    ")}`];
        }
        if (problems.length === 0) {
            console.log(`ok    ${name}`);
        } else {
            console.log(`FAIL  ${name}\n  ${problems.join("\n  ")}`);
            failed.push(name);
        }
    }
    if (failed.length > 0) {
        throw new Error(`A browser page that imports fish-audio does not bundle cleanly with ${failed.join(", ")}.`);
    }
}

const bundlers = {
    async "vite build"(app) {
        const warnings = [];
        const logger = createLogger("warn", { allowClearScreen: false });
        const keep = (message) => warnings.push(message.replace(/ See https:\S+ for more details\.$/, ""));
        logger.warn = keep;
        logger.warnOnce = keep;
        const result = await viteBuild({
            root: app,
            configFile: false,
            logLevel: "warn",
            customLogger: logger,
            build: { write: false, minify: false },
        });
        const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
        const code = outputs.map((o) => (o.type === "chunk" ? o.code : "")).join("\n");
        return problemsOf(code, warnings);
    },

    async "esbuild --platform=browser"(app) {
        const result = await esbuild({
            entryPoints: [join(app, "main.js")],
            bundle: true,
            platform: "browser",
            format: "esm",
            write: false,
            metafile: true,
            logLevel: "silent",
        });
        // A package's "browser" field can map a built-in to nothing (`"fs": false`):
        // then no bundler warns, and the code that calls it fails in the page.
        const disabled = Object.keys(result.metafile.inputs)
            .filter((input) => input.startsWith("(disabled):"))
            .map((input) => `replaces a module with an empty one: ${input}`);
        return problemsOf(
            result.outputFiles.map((f) => f.text).join("\n"),
            [...result.warnings.map((w) => w.text), ...disabled],
        );
    },

    async "webpack 5"(app) {
        const out = join(app, "webpack-dist");
        const stats = await new Promise((resolve, reject) =>
            webpack(
                {
                    mode: "production",
                    context: app,
                    entry: "./main.js",
                    output: { path: out },
                    optimization: { minimize: false },
                    // Only the size hint is off: it is about the page, not the package.
                    performance: { hints: false },
                },
                (error, result) => (error ? reject(error) : resolve(result)),
            ),
        );
        const info = stats.toJson({ all: false, errors: true, warnings: true });
        if (stats.hasErrors()) {
            return info.errors.map((e) => e.message.split("\n")[0]);
        }
        const code = readdirSync(out)
            .filter((file) => file.endsWith(".js"))
            .map((file) => readFileSync(join(out, file), "utf8"))
            .join("\n");
        return problemsOf(code, info.warnings.map((w) => w.message.split("\n")[0]));
    },
};

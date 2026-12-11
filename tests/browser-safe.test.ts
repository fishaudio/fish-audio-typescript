/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { Emitter } from "../src/client/websocket/emitter.js";
import { isError, nodeBuiltin } from "../src/core/node.js";

// scripts/smoke-pack.mjs bundles the packed package for the browser with Vite,
// esbuild and webpack. These are the fast checks of the same rule on the source.

const SRC = join(import.meta.dirname, "..", "src");
const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
// Packages that only work on Node.js. `ws` is not one: its package gives
// browser bundlers a stand-in of its own.
const nodeOnly = new Set(["node-fetch", "command-exists"]);

function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [],
    );
}

describe("the source imports no Node.js built-in", () => {
    it("by name, outside type-only imports", () => {
        const found: string[] = [];
        for (const file of sources(SRC)) {
            // Doc comments show `import ... from "fs"` in examples.
            const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
            const imports = code.matchAll(/(?:^|\n)\s*(import|export)(\s+type)?[^"';]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']|require\s*\(\s*["']([^"']+)["']/g);
            for (const [, , typeOnly, fromSpecifier, dynamic, required] of imports) {
                const specifier = fromSpecifier ?? dynamic ?? required ?? "";
                if (typeOnly === undefined && (builtins.has(specifier) || nodeOnly.has(specifier))) {
                    found.push(`${relative(SRC, file)}: ${specifier}`);
                }
            }
        }
        expect(found).toEqual([]);
    });
});

describe("Emitter, the realtime connection's EventEmitter", () => {
    it("calls listeners in order, with the arguments, and returns whether there were any", () => {
        const emitter = new Emitter();
        const calls: unknown[] = [];
        emitter.on("audio_chunk", (chunk) => calls.push(["a", chunk]));
        emitter.on("audio_chunk", (chunk) => calls.push(["b", chunk]));
        expect(emitter.emit("audio_chunk", 1)).toBe(true);
        expect(emitter.emit("open")).toBe(false);
        expect(calls).toEqual([
            ["a", 1],
            ["b", 1],
        ]);
    });

    it("takes a listener added or removed during emit into account from the next emit", () => {
        const emitter = new Emitter();
        const calls: string[] = [];
        const late = () => calls.push("late");
        const second = () => calls.push("second");
        emitter.on("close", () => {
            calls.push("first");
            emitter.on("close", late);
            emitter.off("close", second);
        });
        emitter.on("close", second);
        emitter.emit("close");
        emitter.emit("close");
        expect(calls).toEqual(["first", "second", "first", "late"]);
    });

    it("removes the last added copy of a listener", () => {
        const emitter = new Emitter();
        const calls: string[] = [];
        const listener = () => calls.push("x");
        emitter.on("open", listener);
        emitter.on("open", () => calls.push("y"));
        emitter.on("open", listener);
        emitter.off("open", listener);
        emitter.emit("open");
        expect(calls).toEqual(["x", "y"]);
        emitter.off("open", () => {});
    });

    it("passes a listener's exception to the caller of emit, and stops there", () => {
        const emitter = new Emitter();
        const after = vi.fn();
        emitter.on("open", () => {
            throw new Error("listener");
        });
        emitter.on("open", after);
        expect(() => emitter.emit("open")).toThrow("listener");
        expect(after).not.toHaveBeenCalled();
    });

    it("throws an ERROR that nobody listens to, as Node's EventEmitter does", () => {
        const emitter = new Emitter();
        const error = new Error("socket");
        expect(() => emitter.emit("error", error)).toThrow(error);
        let thrown: unknown;
        try {
            emitter.emit("error", "text");
        } catch (caught) {
            thrown = caught;
        }
        expect(thrown).toBeInstanceOf(Error);
        expect(thrown).toMatchObject({ code: "ERR_UNHANDLED_ERROR", context: "text", message: "Unhandled error. ('text')" });
        // An Error from another realm is not `instanceof Error`: Node wraps it the same way.
        const foreign = runInNewContext('new TypeError("from vm")') as Error;
        expect(() => emitter.emit("error", foreign)).toThrow(expect.objectContaining({ code: "ERR_UNHANDLED_ERROR", context: foreign }));
        emitter.on("error", () => {});
        expect(emitter.emit("error", error)).toBe(true);
    });
});

describe("isError", () => {
    const fromVm = runInNewContext('new TypeError("from vm")') as Error;

    it("accepts an Error from this realm and from another, and nothing else", () => {
        expect(isError(new Error("x"))).toBe(true);
        expect(fromVm instanceof Error).toBe(false);
        expect(isError(fromVm)).toBe(true);
        expect(isError({ name: "Error", message: "x", stack: "" })).toBe(false);
        expect(isError(Object.create(Error.prototype))).toBe(true);
        expect(isError("x")).toBe(false);
    });

    it("uses Node's util.types.isNativeError where the runtime has no Error.isError", () => {
        const own = Object.getOwnPropertyDescriptor(Error, "isError");
        delete (Error as { isError?: unknown }).isError;
        try {
            expect(isError(fromVm)).toBe(true);
            expect(isError({ [Symbol.toStringTag]: "Error" })).toBe(false);
        } finally {
            if (own) Object.defineProperty(Error, "isError", own);
        }
    });

    it("throws for a revoked Proxy, as instanceof does", () => {
        const { proxy, revoke } = Proxy.revocable({}, {});
        revoke();
        expect(() => isError(proxy)).toThrow(TypeError);
    });
});

describe("nodeBuiltin", () => {
    it("has a preloaded module on a Node.js without process.getBuiltinModule (20.0 to 20.15, 22.0 to 22.2)", async () => {
        const own = Object.getOwnPropertyDescriptor(process, "getBuiltinModule");
        delete (process as { getBuiltinModule?: unknown }).getBuiltinModule;
        try {
            vi.resetModules();
            const fresh = await import("../src/core/node.js");
            expect(fresh.nodeBuiltin("node:events")).toBeUndefined();
            fresh.preloadNodeBuiltin("node:events");
            await vi.waitFor(() => expect(fresh.nodeBuiltin<typeof import("node:events")>("node:events")?.addAbortListener).toBeTypeOf("function"));
            // An abort listener taken while node:events loads becomes Node's once it has:
            // an earlier listener that stops the event does not hide the abort.
            const { onAbort } = await import("../src/client/websocket/abortListener.js");
            const controller = new AbortController();
            controller.signal.addEventListener("abort", (event) => event.stopImmediatePropagation());
            const aborted = vi.fn();
            onAbort(controller.signal, aborted);
            await vi.waitFor(() => expect(fresh.nodeBuiltin("node:events")).toBeDefined());
            await new Promise((resolve) => setTimeout(resolve, 0));
            controller.abort();
            expect(aborted).toHaveBeenCalledTimes(1);
            // An abort while node:events is still loading, stopped by an earlier listener, still arrives once.
            vi.resetModules();
            const again = await import("../src/core/node.js");
            const { onAbort: onAbortEarly } = await import("../src/client/websocket/abortListener.js");
            expect(again.nodeBuiltin("node:events")).toBeUndefined();
            const early = new AbortController();
            early.signal.addEventListener("abort", (event) => event.stopImmediatePropagation());
            const missed = vi.fn();
            onAbortEarly(early.signal, missed);
            early.abort();
            expect(missed).not.toHaveBeenCalled();
            await vi.waitFor(() => expect(missed).toHaveBeenCalledTimes(1));
            // isError preloads node:util itself.
            await vi.waitFor(() => expect(fresh.isError(runInNewContext("new Error('vm')"))).toBe(true));
        } finally {
            if (own) Object.defineProperty(process, "getBuiltinModule", own);
            vi.resetModules();
        }
    });


    it("gives the module on Node.js and undefined where there is no process.getBuiltinModule", () => {
        expect(nodeBuiltin<typeof import("node:util")>("node:util")?.types.isNativeError).toBeTypeOf("function");
        vi.stubGlobal("process", undefined);
        try {
            expect(nodeBuiltin("node:util")).toBeUndefined();
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

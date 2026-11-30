/// <reference types="node" />
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Vitest does not type-check, so compile a consumer with the strictest
// settings a caller may use and fail on any diagnostic.
describe("TTSRequest.language types", () => {
    it("accepts string, undefined and null under exactOptionalPropertyTypes", () => {
        const file = fileURLToPath(new URL("./fixtures/language-consumer.ts", import.meta.url));
        const program = ts.createProgram([file], {
            strict: true,
            exactOptionalPropertyTypes: true,
            noEmit: true,
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.Preserve,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            skipLibCheck: true,
            types: ["node"],
        });
        const messages = ts
            .getPreEmitDiagnostics(program)
            .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
        expect(messages).toEqual([]);
    }, 60_000);
});

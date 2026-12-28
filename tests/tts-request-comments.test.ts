import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Editors show these comments as hints, so a model missing from one reads as "not supported".
const source = readFileSync(new URL("../src/api/resources/textToSpeech/requests/TTSRequest.ts", import.meta.url), "utf8");

/** The doc comment right above a field, on one line. */
function commentOf(field: string): string {
    const before = source.slice(0, source.indexOf(`\n    ${field}?:`));
    return before.slice(before.lastIndexOf("/**")).replace(/\s*\n\s*\*?\s*/g, " ");
}

describe("TTSRequest comments name the models the API reference lists", () => {
    it("reference_id: multi-speaker", () => {
        const comment = commentOf("reference_id");
        for (const model of ["`s3-pro`", "`s3-pro-free`", "S2 family", "`drama-3`", "not `s1`"]) {
            expect(comment).toContain(model);
        }
    });

    it("references: points to the same list", () => {
        expect(commentOf("references")).toContain("models listed under `reference_id`");
    });

    it("normalize_loudness", () => {
        expect(commentOf("normalize_loudness")).toContain("`s3-pro` and the S2 family");
    });
});

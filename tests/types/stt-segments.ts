// Compiles only when the type of a transcript's segments is exported by name.
import type { ASRSegment, STTResponse } from "../../src/index.js";

export function segmentsOf(result: STTResponse): ASRSegment[] {
    return result.segments;
}

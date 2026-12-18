// Compiles only when the fields of the API specification that tests/api-spec-fields.test.ts
// sends and reads have their specified types, and wrong values are refused.
import type {
    CallingHours,
    AgentTransferDestination,
    AgentTransferDestinationPatch,
} from "../../src/agents/types.js";
import type {
    ModelCreateRequest,
    ModelListRequest,
    RealtimeSTTCommittedEvent,
    RealtimeSTTRequest,
    STTResponse,
    TTSRequest,
} from "../../src/index.js";

export const inline: TTSRequest = { text: "Hi", pronunciation_dictionary: [{ items: [{ key: "SQL", value: "sequel", type: "alias" }] }] };
export const refs: TTSRequest = { text: "Hi", pronunciation_dictionary: [{ id: "d", version: "1" }] };
// @ts-expect-error a reference needs its version: there is no implicit latest
export const noVersion: TTSRequest = { text: "Hi", pronunciation_dictionary: [{ id: "d" }] };
// @ts-expect-error one request takes references or inline dictionaries, not both
export const mixed: TTSRequest = { text: "Hi", pronunciation_dictionary: [{ id: "d", version: "1" }, { items: [] }] };
// @ts-expect-error type is phoneme or alias
export const badType: TTSRequest = { text: "Hi", pronunciation_dictionary: [{ items: [{ key: "a", value: "b", type: "regex" }] }] };

export const code = (r: STTResponse): string | null | undefined => r.language_code;

export const search: ModelListRequest = { licensed: true, source: ["pvc", "normal"], title_language: ["en"] };
// @ts-expect-error source is one of pvc, licensed, voice_design, normal
export const badSource: ModelListRequest = { source: "cloned" };

export const create: ModelCreateRequest = { title: "t", voices: [], generate_sample: false };

export const realtime: RealtimeSTTRequest = { model: "transcribe-stream-2", results: { speaker_turns: true } };
export const turnText = (e: RealtimeSTTCommittedEvent): string | undefined => e.speaker_turns?.[0]?.text;

export const destination: AgentTransferDestination = { post_dial_digits: "204", warm_connected_tone: true };
export const patch: AgentTransferDestinationPatch = { post_dial_digits: "ww1w204#", warm_connected_announcement_mode: "generated" };
// @ts-expect-error post_dial_digits is a string of keys
export const digitsAsNumber: AgentTransferDestinationPatch = { post_dial_digits: 204 };
export const hours: CallingHours = { timezone: "Asia/Taipei", excluded_dates: ["2027-01-01"] };

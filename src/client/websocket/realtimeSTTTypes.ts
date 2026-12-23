/**
 * Types for realtime speech-to-text (`wss://api.fish.audio/v1/asr/realtime`).
 *
 * Field names match the wire protocol, so events and messages use snake_case.
 */

import type { Supplier } from "../../core/index.js";

/** Sample rates the realtime endpoint accepts, in Hz. Audio is always 16-bit little-endian mono PCM. */
export type RealtimeSTTSampleRate = 8000 | 12000 | 16000 | 22050 | 24000 | 32000 | 44100 | 48000;

/**
 * How the server decides that a turn has ended.
 * - `auto`: the server's turn detection decides, and tells user turns from noise and other voices.
 * - `vad`: a turn ends after `silence_timeout_ms` of silence.
 * - `manual`: a turn ends when you call `finalize()`.
 */
export type RealtimeSTTTurnDetectionMode = "auto" | "vad" | "manual";

/**
 * The style for numbers, amounts and times in the transcript (`transcribe-stream-2` only).
 * - `written`: digits and symbols, "$25 at 3:30 PM". The server default.
 * - `spoken`: words, the way they were said, "twenty-five dollars at three thirty PM".
 */
export type RealtimeSTTTextFormat = "spoken" | "written";

/**
 * How speakers are told apart (`transcribe-stream-2` only, while `diarize` is not `false`).
 * - `standard`: built-in speaker tags, included in the session price. The server default.
 * - `pro`: enhanced separation of several speakers, an add-on of $0.06 per session hour.
 */
export type RealtimeSTTDiarizationMode = "standard" | "pro";

export interface RealtimeSTTTurnDetection {
    /** Defaults to `auto`. */
    mode?: RealtimeSTTTurnDetectionMode | undefined;
    /** Send `eager_end_of_turn` in auto mode. Defaults to `false`. */
    eager?: boolean | undefined;
    /** auto: 3000–60000 (default 5000). vad: 300–60000 (default 700). manual: 300–60000 (default 60000). */
    silence_timeout_ms?: number | undefined;
}

export interface RealtimeSTTResults {
    /** Send live `draft` events. Defaults to `false`. */
    drafts?: boolean | undefined;
    /** `false` adds `words` with timings to `committed`. Defaults to `true`. */
    ignore_timestamps?: boolean | undefined;
    /** Speaker tags such as `<|speaker:0|>` in the text. Defaults to `true`; `false` removes them. */
    diarize?: boolean | "auto" | "true" | "false" | undefined;
    /** Sound tags such as `[laughter]` in the text. Defaults to `true`; `false` removes them. */
    tag_audio_events?: boolean | undefined;
    /**
     * `transcribe-stream-2` only: `spoken` or `written` (the default). `transcribe-stream-1`
     * refuses this field. At session start that is an `invalid_config` error that ends the
     * session (`RealtimeSTTError`); in a mid-session `configure()` it is a `configured`
     * event with `ok: false`, and the session goes on with none of that update applied.
     */
    text_format?: RealtimeSTTTextFormat | undefined;
    /**
     * `transcribe-stream-2` only. `true` transcribes the person speaking to your agent and
     * leaves out other voices in the background. Defaults to `false`; `configure()` can
     * change it. `transcribe-stream-1` refuses this field: at session start with an
     * `invalid_config` error that ends the session (`RealtimeSTTError`), in `configure()`
     * with a `configured` event with `ok: false`.
     */
    primary_speaker?: boolean | undefined;
    /**
     * `transcribe-stream-2` only. `false` leaves out fillers ("um", "uh"), stutters,
     * accidental repetitions and short false starts. Defaults to `true`, which keeps them;
     * numbers still follow `text_format`. Set it when the session starts; changing it in
     * `configure()` has no effect on the output and may be rejected.
     * `transcribe-stream-1` refuses this field: at session start with an `invalid_config`
     * error that ends the session (`RealtimeSTTError`), in `configure()` with a `configured`
     * event with `ok: false`.
     */
    verbatim?: boolean | undefined;
    /**
     * `transcribe-stream-2` only. `"standard"` (the default) or `"pro"`, enhanced separation
     * of several speakers while `diarize` is not `false`. `pro` is an add-on of $0.06 per session
     * hour, billed per second while it is on; switching back to `standard` or turning `diarize`
     * off during the session keeps the add-on for the rest of the session. Speaker numbers in drafts are provisional. `configure()` can change
     * it. `transcribe-stream-1` refuses this field: at session start with an `invalid_config`
     * error that ends the session (`RealtimeSTTError`), in `configure()` with a `configured`
     * event with `ok: false`.
     */
    diarization_mode?: RealtimeSTTDiarizationMode | undefined;
    /**
     * `true` adds a `speaker_turns` list to `draft`, `eager_end_of_turn` and `committed`: one
     * entry per speaker tag in the text, in order. Sent only while `diarize` is not `false`.
     * Defaults to `false`.
     */
    speaker_turns?: boolean | undefined;
    /** Send `vad` events. Defaults to `false`. */
    vad_events?: boolean | undefined;
    /** Send `eot_prob` events. Defaults to `false`. */
    eot_events?: boolean | undefined;
}

export interface RealtimeSTTContextItem {
    role: "user" | "assistant";
    text: string;
}

export interface RealtimeSTTContext {
    /** Earlier conversation, oldest first (at most 32 items). */
    history?: RealtimeSTTContextItem[] | undefined;
    /** Names, products and jargon to recognize (at most 100 terms of 32 characters). */
    terms?: string[] | undefined;
}

/**
 * Realtime speech-to-text models: `transcribe-stream-2`, the default, and
 * `transcribe-stream-1`. Any other value gets a `transcribe-stream-1` session, without an
 * error from the API; `session_started.config.model` names the model that serves the
 * session, and the SDK emits a Node.js warning (code `FISH_AUDIO_OTHER_MODEL_SERVED`), once per
 * pair of names, when it is not the model asked for.
 */
export type RealtimeSTTModel = "transcribe-stream-1" | "transcribe-stream-2" | (string & {});

/**
 * Settings for a realtime speech-to-text session.
 *
 * The common settings are top-level (`drafts`, `diarize`, `eager`, `terms`, `text_format`,
 * `primary_speaker`, `verbatim`, `diarization_mode`); the nested
 * `results` and `context` objects reach every field of the protocol. A top-level
 * setting wins over the same setting in a nested object.
 */
export interface RealtimeSTTRequest {
    /** Sample rate of the audio you send, in Hz. Defaults to 16000. */
    sample_rate?: RealtimeSTTSampleRate | undefined;
    /** A mode name, or the full turn detection settings. Defaults to `auto`. */
    turn_detection?: RealtimeSTTTurnDetectionMode | RealtimeSTTTurnDetection | undefined;
    /** Send `eager_end_of_turn` in auto mode, so a voice agent can prepare its reply early. */
    eager?: boolean | undefined;
    /** Send live `draft` events while a turn is open. */
    drafts?: boolean | undefined;
    /**
     * Speaker tags in the text. The server default is `true`, so transcripts start
     * with a tag such as `<|speaker:0|>`; pass `false` for plain text.
     */
    diarize?: boolean | undefined;
    /** Names, products and jargon to recognize. */
    terms?: string[] | undefined;
    /**
     * `transcribe-stream-2` only. The style for numbers, amounts and times: `written`
     * (digits and symbols, the server default) or `spoken` (words). `transcribe-stream-1`
     * refuses it with `invalid_config`. Not sent when left out.
     */
    text_format?: RealtimeSTTTextFormat | undefined;
    /**
     * `transcribe-stream-2` only. `true` transcribes the person speaking to your agent and
     * leaves out other voices in the background (the server default is `false`).
     * `transcribe-stream-1` refuses it with `invalid_config`. Not sent when left out.
     */
    primary_speaker?: boolean | undefined;
    /**
     * `transcribe-stream-2` only. `false` leaves out fillers ("um", "uh"), stutters,
     * accidental repetitions and short false starts (the server default is `true`).
     * Set it when the session starts; changing it in `configure()` has no effect on the
     * output and may be rejected. `transcribe-stream-1` refuses it with `invalid_config`.
     * Not sent when left out.
     */
    verbatim?: boolean | undefined;
    /**
     * `transcribe-stream-2` only. `"pro"` separates several speakers better than
     * `"standard"` (the server default) while `diarize` is not `false`; it is an add-on of
     * $0.06 per session hour, billed to the end of the session once it is on.
     * `transcribe-stream-1` refuses it with `invalid_config`. Not sent when left out.
     */
    diarization_mode?: RealtimeSTTDiarizationMode | undefined;
    /**
     * `transcribe-stream-2` only. The language you expect in the session, as a language code
     * such as `["en"]`, so accented speech is transcribed in the right language. The server
     * currently takes one language: more, or a code it does not support, is an
     * `invalid_config` error that ends the session (`RealtimeSTTError`). It accepts some
     * other spellings (`"en-US"`, `"english"`); `session_started.config.language_hints`
     * shows the code in effect. `transcribe-stream-1` ignores it without an error.
     * Not sent when left out.
     */
    language_hints?: string[] | undefined;
    /** Every result setting of the protocol. */
    results?: RealtimeSTTResults | undefined;
    /** Conversation history and terms. */
    context?: RealtimeSTTContext | undefined;
    /** Your own ID for the session (at most 256 characters). Recorded with the session; not sent back. */
    client_reference_id?: string | undefined;
    /** `transcribe-stream-2` (the default) or `transcribe-stream-1`. */
    model?: RealtimeSTTModel | undefined;
}

export interface RealtimeSTTRequestOptions {
    /** Ends the session when aborted; the stream then throws the signal's reason. */
    abortSignal?: AbortSignal | undefined;
    /** The maximum time to wait for the connection to open, in seconds. Defaults to 30. */
    timeoutInSeconds?: number | undefined;
    /** Additional headers to include in the handshake. An `Authorization` here replaces the SDK's, as on HTTP requests; `model` is always the session's model. */
    headers?: Record<string, string | Supplier<string | null | undefined> | null | undefined> | undefined;
}

/** Settings `configure()` can change during a session. A field you leave out keeps its value. */
export interface RealtimeSTTConfigureRequest {
    turn_detection?: RealtimeSTTTurnDetection | undefined;
    /**
     * Result changes; a field you leave out keeps its value. `verbatim` is set when the
     * session starts: changing it here has no effect on the output and may be rejected.
     */
    results?: RealtimeSTTResults | undefined;
    /** Replaces the list of terms. History cannot be changed here; use `addContext()`. */
    context?: { terms?: string[] | undefined } | undefined;
    /**
     * `transcribe-stream-2` only. The language you expect from now on, such as `["en"]`;
     * `[]` clears the hint and returns to automatic detection. It applies to turns that
     * open after the `configured` event. An invalid hint is a `configured` event with
     * `ok: false`, nothing in the update is applied and the previous hint stays.
     * `configured.config.language_hints` shows the hint in effect (`"ja-JP"` comes back as `"ja"`).
     */
    language_hints?: string[] | undefined;
}

// ---------------------------------------------------------------------------
// Client messages
// ---------------------------------------------------------------------------

export interface RealtimeSTTFinalizeMessage {
    type: "finalize";
}

export interface RealtimeSTTAgentSpeakingMessage {
    type: "agent_speaking";
    speaking: boolean;
}

export interface RealtimeSTTContextAddMessage {
    type: "context_add";
    items: RealtimeSTTContextItem[];
    reset_history?: boolean | undefined;
}

export interface RealtimeSTTConfigureMessage extends RealtimeSTTConfigureRequest {
    type: "configure";
}

export interface RealtimeSTTKeepaliveMessage {
    type: "keepalive";
}

/**
 * Control messages a client can send during a session. `config`, `audio` and
 * `audio_done` are sent by the SDK.
 */
export type RealtimeSTTControlMessage =
    | RealtimeSTTFinalizeMessage
    | RealtimeSTTAgentSpeakingMessage
    | RealtimeSTTContextAddMessage
    | RealtimeSTTConfigureMessage
    | RealtimeSTTKeepaliveMessage;

/**
 * One item of the audio input: a chunk of PCM bytes (a `Buffer`, any typed array
 * such as `Int16Array`, or an `ArrayBuffer`), or a control message to send at
 * that position.
 */
export type RealtimeSTTAudioInput = ArrayBufferView | ArrayBuffer | RealtimeSTTControlMessage;

// ---------------------------------------------------------------------------
// Server events
// ---------------------------------------------------------------------------

/** Audio positions the server reports on some events. */
export interface RealtimeSTTWatermarks {
    audio_received_ms?: number;
    audio_processed_ms?: number;
    audio_committed_ms?: number;
}

export interface RealtimeSTTLimits {
    max_session_ms?: number;
    max_turn_ms?: number;
    max_frame_bytes?: number;
}

/** The session is ready. The SDK starts sending audio after this event. */
export interface RealtimeSTTSessionStartedEvent {
    type: "session_started";
    seq: number;
    session_id: string;
    /** Include it when you contact support. */
    request_id: string;
    /** The configuration in effect, with defaults filled in. */
    config: Record<string, unknown>;
    limits: RealtimeSTTLimits;
}

/** A turn opened on voice activity. In auto mode, wait for `user_turn_taken` before treating it as the user's. */
export interface RealtimeSTTSpeechStartEvent {
    type: "speech_start";
    seq: number;
    turn_index: number;
    audio_ms: number;
}

/** Auto mode: the user is taking their turn. For a voice agent that is speaking, the signal to stop. */
export interface RealtimeSTTUserTurnTakenEvent {
    type: "user_turn_taken";
    seq: number;
    turn_index: number;
    audio_ms: number;
}

/** One speaker's part of a `draft` (with `results.speaker_turns: true`). */
export interface RealtimeSTTDraftSpeakerTurn {
    /** Speaker label such as `speaker:0`. */
    speaker: string;
    /** Confidence in the speaker label, 0 to 1. Left out when unscored. */
    confidence?: number;
    /** `true` the first time this speaker number appears in any text of the session. */
    new: boolean;
}

/** One speaker's part of an `eager_end_of_turn` (with `results.speaker_turns: true`). */
export interface RealtimeSTTEagerSpeakerTurn {
    /** Speaker label such as `speaker:0`. */
    speaker: string;
    /** This speaker's part of `text`. */
    text: string;
    /** Confidence in the speaker label, 0 to 1. Left out when unscored. */
    confidence?: number;
    /** `true` the first time this speaker number appears in any text of the session. */
    new: boolean;
}

/** One speaker's part of a `committed` turn (with `results.speaker_turns: true`). */
export interface RealtimeSTTCommittedSpeakerTurn {
    /** Speaker label such as `speaker:0`. */
    speaker: string;
    /** This speaker's part of `text`. */
    text: string;
    /** Start in seconds, when `results.ignore_timestamps` is `false` and words fall in this part. */
    start?: number;
    /** End in seconds, present with `start`. */
    end?: number;
    /** Confidence in the speaker label, 0 to 1. Left out when unscored. */
    confidence?: number;
    /** `true` the first time this speaker number appears in any text of the session. */
    new: boolean;
}

/** Live draft of the open turn (with `drafts: true`). Not final. */
export interface RealtimeSTTDraftEvent extends RealtimeSTTWatermarks {
    type: "draft";
    seq: number;
    turn_index: number;
    /** The whole turn so far. Replaces the previous draft. */
    text: string;
    /** The beginning of `text` that the server is confident will not change. Often empty. */
    settled_text: string;
    /** With `results.speaker_turns: true` and `diarize` not `false`: one entry per speaker tag in `text`. */
    speaker_turns?: RealtimeSTTDraftSpeakerTurn[];
    language?: string;
    language_code?: string;
    audio_ms: number;
}

/** With `eager: true` in auto mode: the turn has probably ended. `turn_resumed` cancels it. */
export interface RealtimeSTTEagerEndOfTurnEvent {
    type: "eager_end_of_turn";
    seq: number;
    turn_index: number;
    /** Exactly what `committed` will say unless `turn_resumed` follows. */
    text: string;
    /** With `results.speaker_turns: true` and `diarize` not `false`: as `committed` will give it, without `start` and `end`, unless `turn_resumed` follows. */
    speaker_turns?: RealtimeSTTEagerSpeakerTurn[];
    language?: string;
    language_code?: string;
    audio_ms?: number;
}

/** The speaker went on after `eager_end_of_turn`: discard that text. */
export interface RealtimeSTTTurnResumedEvent {
    type: "turn_resumed";
    seq: number;
    turn_index: number;
}

/** Auto mode, while your agent is speaking: the user acknowledged without taking the turn. */
export interface RealtimeSTTUserBackchannelEvent {
    type: "user_backchannel";
    seq: number;
    turn_index: number;
    audio_ms: number;
}

export interface RealtimeSTTWord {
    text: string;
    start_ms: number;
    end_ms: number;
}

export type RealtimeSTTCommitReason =
    | "eot"
    | "finalize"
    | "silence_timeout"
    | "max_turn_duration"
    | "audio_done"
    | (string & {});

export type RealtimeSTTTurnKind = "user" | "backchannel" | "other" | (string & {});

/** The final transcript of a turn. Every turn has exactly one. */
export interface RealtimeSTTCommittedEvent extends RealtimeSTTWatermarks {
    type: "committed";
    seq: number;
    turn_index: number;
    /**
     * The final transcript. Starts with a speaker tag such as `<|speaker:0|>` unless
     * the session runs with `diarize: false`. Can be empty.
     */
    text: string;
    /** Present when `results.ignore_timestamps` is `false` and the commit is not degraded. */
    words?: RealtimeSTTWord[];
    /**
     * With `results.speaker_turns: true`, `diarize` not `false` and a commit that is not degraded:
     * one entry per speaker tag in `text`, in order.
     */
    speaker_turns?: RealtimeSTTCommittedSpeakerTurn[];
    language?: string;
    language_code?: string;
    audio_start_ms: number;
    audio_end_ms: number;
    /** Why the turn ended. Treat an unknown value like `eot`. */
    reason: RealtimeSTTCommitReason;
    /** `true` when the final pass failed and the text comes from the last draft. */
    degraded: boolean;
    /** `true` for the user's turn. The SDK fills in `true` when the server leaves it out. */
    user_turn: boolean;
    turn_kind: RealtimeSTTTurnKind;
}

/** Voice activity (with `results.vad_events: true`). */
export interface RealtimeSTTVadEvent {
    type: "vad";
    seq: number;
    audio_ms: number;
    score: number;
}

/** End-of-turn likelihood (with `results.eot_events: true`). */
export interface RealtimeSTTEotProbEvent {
    type: "eot_prob";
    seq: number;
    turn_index: number;
    audio_ms: number;
    prob: number;
}

/** The reply to `configure()`. `ok: false` means nothing changed. */
export interface RealtimeSTTConfiguredEvent {
    type: "configured";
    seq: number;
    ok: boolean;
    config: Record<string, unknown>;
    /** Present when `ok` is `false`. */
    message?: string;
}

/** Watermarks, every 5 seconds while the client sends nothing. */
export interface RealtimeSTTProgressEvent extends RealtimeSTTWatermarks {
    type: "progress";
    seq: number;
}

export type RealtimeSTTErrorType =
    | "invalid_config"
    | "unsupported_audio"
    | "invalid_request"
    | "idle_timeout"
    | "max_duration_exceeded"
    | "frame_too_large"
    | "engine_error"
    | "internal"
    | "server_restarting"
    | (string & {});

/**
 * An error the session survives (`recoverable: true`). An error that ends the
 * session is thrown as {@link RealtimeSTTError} instead of being yielded.
 */
export interface RealtimeSTTErrorEvent {
    type: "error";
    seq: number;
    /** HTTP-style status. */
    code: number;
    /** Match on this field, not on `message`. */
    error_type: RealtimeSTTErrorType;
    message: string;
    request_id: string;
    recoverable: boolean;
}

/** The last event of a session that ended with `audio_done`. */
export interface RealtimeSTTSessionDoneEvent {
    type: "session_done";
    seq: number;
    stats: {
        audio_ms?: number;
        turns?: number;
        request_id?: string;
    };
}

/** Every event a realtime speech-to-text session yields. Narrow it by `type`. */
export type RealtimeSTTEvent =
    | RealtimeSTTSessionStartedEvent
    | RealtimeSTTSpeechStartEvent
    | RealtimeSTTUserTurnTakenEvent
    | RealtimeSTTDraftEvent
    | RealtimeSTTEagerEndOfTurnEvent
    | RealtimeSTTTurnResumedEvent
    | RealtimeSTTUserBackchannelEvent
    | RealtimeSTTCommittedEvent
    | RealtimeSTTVadEvent
    | RealtimeSTTEotProbEvent
    | RealtimeSTTConfiguredEvent
    | RealtimeSTTProgressEvent
    | RealtimeSTTErrorEvent
    | RealtimeSTTSessionDoneEvent;

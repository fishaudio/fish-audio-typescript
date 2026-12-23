/**
 * Types for the Duplex API Converse (`wss://api.fish.audio/v1/duplex/converse`).
 *
 * Field names match the wire protocol, so settings and events use snake_case.
 * A string field's listed values are documentation only: another value the
 * server sends passes through unchanged.
 */

import type { RealtimeSTTRequestOptions } from "./realtimeSTTTypes.js";
import type { Supplier } from "../../core/index.js";

// ---------------------------------------------------------------------------
// Settings (`session.start`)
// ---------------------------------------------------------------------------

/** `pcm_s16le`: 16-bit signed little-endian mono PCM. `mulaw`: 8-bit G.711 μ-law. */
export type DuplexEncoding = "pcm_s16le" | "mulaw";

/** Sample rates the endpoint accepts, in Hz. */
export type DuplexSampleRate = 8000 | 16000 | 24000 | 44100 | 48000;

/** The language the agent speaks. When transcription is on, callers are transcribed in the language they speak. */
export type DuplexLanguage = "en" | "zh" | "ja" | "es" | "pt" | "fr" | "de" | "ko";

/** `natural`: conversational breaths and sounds. `quiet`: none of the agent's own sounds. */
export type DuplexOwnSpeech = "natural" | "quiet";

/** For audio-only turns, `"low"` waits longer than `"default"` before ending a turn. */
export type DuplexEagerness = "default" | "low";

export interface DuplexAudioConfig {
    /** The encoding of the caller's audio. `mulaw` is 8-bit G.711 at 8000 Hz only. */
    encoding: DuplexEncoding;
    /** The sample rate of the caller's audio. */
    sample_rate: DuplexSampleRate;
    /** The sample rate of the agent's audio (always `pcm_s16le` mono). The server's default: `sample_rate`. */
    output_sample_rate?: DuplexSampleRate | undefined;
    /** Denoise the caller's audio for listening. The server's default: `false`. */
    noise_cancellation?: boolean | undefined;
}

export interface DuplexVoice {
    /** A Fish Voice Library voice ID, 1 to 128 characters. */
    reference_id: string;
}

/** The server defaults all turn flags to `false` except `transcription`, which defaults to `true`. */
export interface DuplexTurns {
    /** `turn.eager` and `turn.resumed`: start your LLM while the caller pauses. Recommended. */
    eager?: boolean | undefined;
    /** `turn.backchannel`: the caller's short acknowledgements while the agent speaks. */
    backchannel?: boolean | undefined;
    /** `turn.interim`: live partial transcripts, for captions. */
    interim?: boolean | undefined;
    /** `turn.speech_started` and `turn.speech_ended`: any sound the server tracks, not only turns. */
    speech_started?: boolean | undefined;
    /** Set to `false` for audio-only turn detection. The server skips transcription and sends no `turn.interim`. */
    transcription?: boolean | undefined;
    /**
     * Only with `transcription: false`: with transcription on, the server refuses the session (`invalid_session_start`).
     * `"default"` ends a turn sooner; `"low"` waits longer.
     */
    eagerness?: DuplexEagerness | undefined;
}

export interface DuplexBackchannel {
    /** How readily the agent backchannels, 1 to 10. Left out: the server's default. */
    strength?: number | undefined;
}

export interface DuplexPlayback {
    /** Your playback buffer's delay, 0 to 2000 ms, so that `heard_text` matches what the caller heard. Server default: 0. */
    delay_ms?: number | undefined;
}

/**
 * The `session.start` settings. A field left out is not sent, so the server
 * applies its default; the SDK adds no field of its own.
 */
export interface DuplexRequest {
    /** The caller's audio format. `encoding` and `sample_rate` are required. */
    audio: DuplexAudioConfig;
    /** The agent's voice. Left out: the server's default voice. */
    voice?: DuplexVoice | undefined;
    /** The language the agent speaks. Server default: `en`. */
    language?: DuplexLanguage | undefined;
    /** Words or phrases to help transcribe the caller. Empty lists are omitted. */
    keyterms?: string[] | undefined;
    turns?: DuplexTurns | undefined;
    /** Server default: `natural`. */
    own_speech?: DuplexOwnSpeech | undefined;
    backchannel?: DuplexBackchannel | undefined;
    playback?: DuplexPlayback | undefined;
    /** `session.ending` warnings 120 s and 30 s before the session limit. Server default: `false`. */
    session_ending?: boolean | undefined;
}

export interface DuplexRequestOptions extends RealtimeSTTRequestOptions {
    /** Additional headers to include in the handshake. An `Authorization` here replaces the SDK's; a `model` is dropped. */
    headers?: Record<string, string | Supplier<string | null | undefined> | null | undefined> | undefined;
    /**
     * Fills gaps in your audio source with silence: after `session.started`, while
     * the source has not ended and listening is not paused, the SDK sends silence
     * whenever the audio sent lags real time by more than 200 ms. The server closes
     * a session after 30 s without audio. The fill only fills gaps: it cannot slow
     * a source that runs ahead of real time or repair jitter (a delay of more than
     * 200 ms becomes added silence, and the late audio is still sent). Pace your
     * source in real time; turn the fill off for a bursty or faster-than-real-time
     * source, such as a file read without pacing. Defaults to `true`.
     */
    silenceFill?: boolean | undefined;
}

export interface DuplexReplyTextOptions {
    /**
     * The `eager_id` (or `turn_id`) this reply answers. Sent only on the first frame of a
     * `reply_id`, so passing the same value on every chunk is safe; a different value
     * on a later frame (or a value when the first frame had none) is refused with
     * `DuplexError` and nothing is sent. An `eager_id` makes the server prepare the
     * speech and hold it until `turn.committed` approves it.
     */
    for?: string | undefined;
    /** Speak the text received so far now, without ending the reply. */
    flush?: boolean | undefined;
    /** The end of this reply's text. */
    last?: boolean | undefined;
}

// ---------------------------------------------------------------------------
// Server events
// ---------------------------------------------------------------------------

export interface DuplexLimits {
    max_session_s?: number;
    idle_s?: number;
    /** The largest `reply.text` text, in UTF-8 bytes. */
    max_text_bytes?: number;
    max_held_bytes?: number;
    max_held_s?: number;
    /** The largest frame, in bytes. */
    max_message_bytes?: number;
}

/** Rules for the text your LLM writes, to put into its prompt. */
export interface DuplexTextRules {
    numbers?: "spoken" | "written" | (string & {});
    /** `false`: do not open replies with "Okay" or "Sure"; the voice adds its own. */
    ack_in_t?: boolean;
    /** Punctuation to avoid, such as `colon`, `semicolon`, `spaced_dash`. */
    avoid?: string[];
}

/** The audio format the server uses. Play the agent's audio at `output_sample_rate`. */
export interface DuplexStartedAudio {
    encoding?: string;
    sample_rate?: number;
    output_sample_rate?: number;
}

export interface DuplexNoiseCancellation {
    on?: boolean;
    /** Added listening delay, in ms. */
    delay_ms?: number;
}

export interface DuplexAgentSnapshot {
    reply_id?: string | null;
    state: "idle" | "pending" | "speaking" | "interrupted" | "completed" | "partial" | "failed" | (string & {});
    heard_text: string;
    basis: string;
}

/** The session is live: always the first event. */
export interface DuplexSessionStartedEvent {
    type: "session.started";
    seq: number;
    session_id: string;
    limits: DuplexLimits;
    text_rules: DuplexTextRules;
    audio: DuplexStartedAudio;
    noise_cancellation: DuplexNoiseCancellation;
}

/** The agent's audio: `pcm_s16le` mono at `output_sample_rate`, silence included. */
export interface DuplexAudioEvent {
    type: "audio";
    seq: number;
    data: Uint8Array;
}

/** The caller paused. Start your LLM with the transcript or caller audio and reply with `for: eager_id`. */
export interface DuplexTurnEagerEvent {
    type: "turn.eager";
    seq: number;
    eager_id: string;
    turn_id: string;
    /** The caller's transcript, or `null` when transcription is off. */
    text: string | null;
    language?: string | null;
    /**
     * Start in ms across all caller audio frames sent, including silence the SDK adds; `null` or absent when transcription is on.
     * To slice your own audio, set `silenceFill: false` in the request options and send any silence yourself: your code never sees the silence the SDK adds.
     */
    audio_start_ms?: number | null;
    /** End in ms from the same origin as `audio_start_ms`, including added silence. */
    audio_end_ms?: number | null;
    agent: DuplexAgentSnapshot;
}

/** The caller went on speaking after `turn.eager`. */
export interface DuplexTurnResumedEvent {
    type: "turn.resumed";
    seq: number;
    eager_id: string;
}

/** The caller's turn is final. */
export interface DuplexTurnCommittedEvent {
    type: "turn.committed";
    seq: number;
    turn_id: string;
    /** The caller's transcript, or `null` when transcription is off. */
    text: string | null;
    language?: string | null;
    /**
     * Start in ms across all caller audio frames sent, including silence the SDK adds; `null` or absent when transcription is on.
     * To slice your own audio, set `silenceFill: false` in the request options and send any silence yourself: your code never sees the silence the SDK adds.
     */
    audio_start_ms?: number | null;
    /** End in ms from the same origin as `audio_start_ms`, including added silence. */
    audio_end_ms?: number | null;
    /** `aside`: speech directed away from the phone. */
    kind: "turn" | "aside" | (string & {});
    approved_eager_id?: string | null;
    lead_ms?: number | null;
    agent: DuplexAgentSnapshot;
}

/** A sound did not become a caller turn. */
export interface DuplexTurnDroppedEvent {
    type: "turn.dropped";
    seq: number;
    turn_id: string;
    reason: "nonuser" | "filler" | "backchannel" | "echo" | "no_commit" | "asr_lost" | (string & {});
    agent: DuplexAgentSnapshot;
}

export interface DuplexTurnBackchannelEvent {
    type: "turn.backchannel";
    seq: number;
    /** The caller's transcript, or `null` when transcription is off. */
    text: string | null;
    at_ms: number;
}

export interface DuplexTurnInterimEvent {
    type: "turn.interim";
    seq: number;
    turn_id: string;
    text: string;
    language?: string | null;
}

export interface DuplexTurnSpeechStartedEvent {
    type: "turn.speech_started";
    seq: number;
    turn_id: string;
    at_ms: number;
    /**
     * Start in ms across all caller audio frames sent, including silence the SDK adds. See `DuplexTurnEagerEvent.audio_start_ms`.
     * `at_ms` is on the session's output clock instead.
     */
    audio_start_ms?: number | null;
}

export interface DuplexTurnSpeechEndedEvent {
    type: "turn.speech_ended";
    seq: number;
    turn_id: string;
}

export interface DuplexReplyStartedEvent {
    type: "reply.started";
    seq: number;
    reply_id: string;
    at_ms: number;
}

export interface DuplexReplyProgressEvent {
    type: "reply.progress";
    seq: number;
    reply_id: string;
    spoken_chars: number;
    basis: "aligned" | "estimated" | (string & {});
}

/** A reply was cut short; stop playing its queued audio. */
export interface DuplexReplyInterruptedEvent {
    type: "reply.interrupted";
    seq: number;
    reply_id: string;
    by: "caller" | "client" | "replaced" | (string & {});
    heard_text: string;
    basis: string;
    final: boolean;
}

/** The receipt of every reply. Put `heard_text`, never `unheard_text`, into your LLM history. */
export interface DuplexReplyDoneEvent {
    type: "reply.done";
    seq: number;
    reply_id: string;
    status: "completed" | "interrupted" | "partial" | "replaced" | "rejected" | "failed" | (string & {});
    reason?: string | null;
    by?: string | null;
    heard_text: string;
    unheard_text: string;
    heard_chars: number;
    basis: string;
    audio_end_ms?: number | null;
}

/** The agent's own sound outside a reply. */
export interface DuplexAgentSpeechEvent {
    type: "agent.speech";
    seq: number;
    kind: "backchannel" | "own" | (string & {});
    start_ms: number;
    end_ms: number;
}

export interface DuplexSessionEndingEvent {
    type: "session.ending";
    seq: number;
    in_s: number;
}

/** A recoverable error: the session goes on. An unrecoverable one ends the session with `DuplexError`. */
export interface DuplexErrorEvent {
    type: "error";
    seq: number;
    code: string;
    message: string;
    recoverable: boolean;
    lane?: string | null;
}

/**
 * An event whose type this SDK version does not know, with its wire `type` and the
 * whole decoded map. When a later version types it, it stops arriving as unknown:
 * give `switch (event.type)` a default branch. `type` is the literal `"unknown"`,
 * so the known types still narrow.
 */
export interface DuplexUnknownEvent {
    type: "unknown";
    seq: number;
    /** The event's `type` on the wire. */
    wire_type: string;
    /** The whole decoded map, as the server sent it. */
    raw: Record<string, unknown>;
}

export type DuplexEvent =
    | DuplexSessionStartedEvent
    | DuplexAudioEvent
    | DuplexTurnEagerEvent
    | DuplexTurnResumedEvent
    | DuplexTurnCommittedEvent
    | DuplexTurnDroppedEvent
    | DuplexTurnBackchannelEvent
    | DuplexTurnInterimEvent
    | DuplexTurnSpeechStartedEvent
    | DuplexTurnSpeechEndedEvent
    | DuplexReplyStartedEvent
    | DuplexReplyProgressEvent
    | DuplexReplyInterruptedEvent
    | DuplexReplyDoneEvent
    | DuplexAgentSpeechEvent
    | DuplexSessionEndingEvent
    | DuplexErrorEvent
    | DuplexUnknownEvent;

export interface ASRSegment {
    text: string;
    start: number;
    end: number;
}

/** One turn of one speaker, from `speaker_turns`. */
export interface STTSpeakerTurn {
    /** `speaker:N`, matching the `<|speaker:N|>` marker in `text`. Labels hold within one response only. */
    speaker: string;
    /** The turn's speech, without speaker markers. */
    text: string;
    /** Seconds. */
    start: number;
    /** Seconds. */
    end: number;
}

export interface STTResponse {
    text: string;
    duration: number;
    /** Word timings. Empty with `ignore_timestamps: true`, or when the API has no timings for the recording. */
    segments: ASRSegment[];
    /**
     * Who spoke when, in order. Pro models only; absent with
     * `ignore_timestamps: true` or `diarize: false`.
     */
    speaker_turns?: STTSpeakerTurn[];
    /**
     * The language as a two-letter ISO 639-1 code, such as `en`. Absent when unknown; when the
     * language cannot be determined and you sent a `language` hint, this is your hint. One
     * language per response, even for a recording that switches languages.
     */
    language_code?: string | null;
    /** The language's English name, such as `English`, for display; use `language_code` in code. Absent when unknown. */
    language?: string | null;
    /** Identifier of this request. Include it when you contact support about a transcription. */
    request_id?: string;
}

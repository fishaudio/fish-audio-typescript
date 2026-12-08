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
    /** Identifier of this request. Include it when you contact support about a transcription. */
    request_id?: string;
}

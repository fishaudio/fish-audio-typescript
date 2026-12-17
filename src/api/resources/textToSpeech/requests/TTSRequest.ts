export interface ReferenceAudio {
    audio: File;
    text: string;
}

export interface ProsodyControl {
    speed?: number;
    volume?: number;
    /** S2 family only; accepted but ignored on s1. */
    normalize_loudness?: boolean;
}

export interface TTSRequest {
    text: string;
    temperature?: number;
    top_p?: number;
    /**
     * Zero-shot voice samples. A flat array is single-speaker; an array of
     * arrays is multi-speaker (S2 family only). Requires MessagePack.
     */
    references?: ReferenceAudio[] | ReferenceAudio[][];
    /**
     * Voice model ID, or an array of IDs for multi-speaker dialogue
     * (S2 family only).
     */
    reference_id?: string | string[];
    prosody?: ProsodyControl;
    chunk_length?: number;
    normalize?: boolean;
    /**
     * BCP-47 tag of the text's language, such as `en`, `es-MX` or `zh-CN`.
     * It changes how text normalization spells out numbers, dates, units and
     * symbols; it does not change the voice. With `normalize: false` it does
     * not change the audio. A string is sent as given. The API rejects a
     * malformed tag: over 35 characters, or characters other than ASCII
     * letters, digits, `-` and `_`. A well-formed tag it has no rules for,
     * such as `es-419` or `english`, gives no error, and the text is then not
     * normalized. Leave it unset, or give `null`, `""` or `"auto"`, and the
     * API detects the language of each chunk. On `convertRealtime` it applies
     * to the whole session.
     * @see https://docs.fish.audio/features/text-to-speech#supported-normalization-languages
     */
    language?: string | null | undefined;
    format?: 'wav' | 'pcm' | 'mp3' | 'opus';
    sample_rate?: number;
    mp3_bitrate?: 64 | 128 | 192;
    /** Opus bitrate in bps. -1000 is automatic. */
    opus_bitrate?: -1000 | 24000 | 32000 | 48000 | 64000;
    /**
     * Generation mode. Default `balanced`. `normal` favours quality. `low`
     * gives earlier first audio on `s3-pro`. On `s3-pro-free` it is accepted
     * without error and runs at `balanced` latency; `s2.1-pro` showed no
     * speed-up either.
     */
    latency?: 'low' | 'normal' | 'balanced';
    max_new_tokens?: number;
    repetition_penalty?: number;
    min_chunk_length?: number;
    condition_on_previous_chunks?: boolean;
    early_stop_threshold?: number;
    features?: string[];
}

export interface ReferenceAudio {
    audio: File;
    text: string;
}

export interface ProsodyControl {
    speed?: number | undefined;
    volume?: number | undefined;
    /** Applies on `s3-pro` and the S2 family; accepted but ignored on `s1`. */
    normalize_loudness?: boolean | undefined;
}

/** One entry of a pronunciation dictionary: every occurrence of `key` in the text is spoken as `value`. */
export interface PronunciationItem {
    /** The text to replace: a plain substring (no regex); overlapping matches resolve leftmost-longest. 1 to 256 characters. */
    key: string;
    /** What is spoken instead, 1 to 1024 characters: a phonetic form with `type: "phoneme"`, plain text with `type: "alias"`. */
    value: string;
    /** `phoneme` (the default) speaks `value` as a phonetic form; `alias` substitutes it as text, which is then normalized with the rest. */
    type?: 'phoneme' | 'alias' | null | undefined;
    /** `true` matches case-sensitively. Defaults to `false`: ASCII case is ignored. */
    case_sensitive?: boolean | undefined;
}

/** A pronunciation dictionary given in the request itself. */
export interface PronunciationDictionaryInline {
    /** At most 5000 entries. */
    items: PronunciationItem[];
}

/** A pronunciation dictionary saved on the platform, by id and version. */
export interface PronunciationDictionaryRef {
    id: string;
    /** Required: there is no implicit latest version. */
    version: string;
}

export interface TTSRequest {
    text: string;
    temperature?: number | undefined;
    top_p?: number | undefined;
    /**
     * Zero-shot voice samples. A flat array is single-speaker; an array of
     * arrays is multi-speaker, one inner array per speaker, on the models
     * listed under `reference_id`. Requires MessagePack.
     */
    references?: ReferenceAudio[] | ReferenceAudio[][] | undefined;
    /**
     * Voice model ID, or an array of IDs for multi-speaker dialogue, with the
     * turns marked `<|speaker:0|>`, `<|speaker:1|>` in the text. Multi-speaker
     * works with `s3-pro`, `s3-pro-free`, the S2 family and `drama-3`, not
     * `s1`. For `convertRealtime`, the API reference does not list `drama-3`.
     */
    reference_id?: string | string[] | undefined;
    prosody?: ProsodyControl | undefined;
    chunk_length?: number | undefined;
    normalize?: boolean | undefined;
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
    format?: 'wav' | 'pcm' | 'mp3' | 'opus' | undefined;
    sample_rate?: number | undefined;
    mp3_bitrate?: 64 | 128 | 192 | undefined;
    /** Opus bitrate in bps. -1000 is automatic. */
    opus_bitrate?: -1000 | 24000 | 32000 | 48000 | 64000 | undefined;
    /**
     * Generation mode. Default `balanced`. `normal` favours quality. `low`
     * gives earlier first audio on `s3-pro`. On `s3-pro-free` it is accepted
     * without error and runs at `balanced` latency; `s2.1-pro` showed no
     * speed-up either.
     */
    latency?: 'low' | 'normal' | 'balanced' | undefined;
    max_new_tokens?: number | undefined;
    repetition_penalty?: number | undefined;
    min_chunk_length?: number | undefined;
    condition_on_previous_chunks?: boolean | undefined;
    early_stop_threshold?: number | undefined;
    features?: string[] | undefined;
    /**
     * Up to 3 pronunciation dictionaries applied during synthesis: either saved dictionaries
     * (`{ id, version }`) or dictionaries given inline (`{ items }`), not both in one request.
     * Matching is case-insensitive unless an entry sets `case_sensitive`. A reference that cannot be
     * resolved is dropped without an error. Billing counts the text actually synthesized: an alias
     * that makes the text longer costs more; phoneme entries never change the cost. Documented for
     * `convert()` (`POST /v1/tts`); the realtime protocol does not list it.
     */
    pronunciation_dictionary?: PronunciationDictionaryRef[] | PronunciationDictionaryInline[] | null | undefined;
}

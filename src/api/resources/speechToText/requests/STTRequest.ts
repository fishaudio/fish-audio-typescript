/**
 * Speech-to-text models. `transcribe-2-pro` is recommended. `transcribe-1` has been
 * retired: requests that specify it may be served and billed as another model.
 */
export type STTModel = "transcribe-1" | "transcribe-1-pro" | "transcribe-2-pro" | (string & {});

/**
 * Speaker identification, for the Pro models. `"auto"` (the API default) and
 * `true` mark speakers with `<|speaker:N|>` in the text and return
 * `speaker_turns`, unless `ignore_timestamps` is `true`; `false` leaves both out.
 * In a realtime request the same values go under `results.diarize`.
 */
export type STTDiarize = boolean | "auto";

/** How `transcribe-2-pro` writes numbers, dates, times and amounts: `written` (the default, `3:30`) or `spoken` (`three thirty`). */
export type STTTextFormat = "written" | "spoken";

export interface STTRequest {
    audio: File;
    /**
     * Model to transcribe with, such as `"transcribe-2-pro"`. Sent as the `model`
     * header, and takes precedence over a `model` header in the request options.
     * When omitted and no `model` header is configured either, the request runs
     * on the API's default model, which the API can change. Models differ in
     * price and in what the text contains, such as speaker markers, so pass a
     * model to choose it yourself. Sending `transcribe-1`, which has been
     * retired, here or as a `model` header, emits a Node.js
     * `DeprecationWarning`, once.
     */
    model?: STTModel | undefined;
    language?: string | undefined;
    /** `true` leaves out the word timings in `segments`, and `speaker_turns` on the Pro models. Defaults to `false`. */
    ignore_timestamps?: boolean | undefined;

    // The fields below are for the Pro models (`transcribe-1-pro`,
    // `transcribe-2-pro`); other models ignore them. The API checks the values
    // and returns a 400 that names the field. To get a plain transcript on
    // `transcribe-2-pro`, send `diarize: false` and `tag_audio_events: false`.

    /** Emotion and sound cues such as `[laughter]` in the text. Defaults to `true`; `false` removes them. */
    tag_audio_events?: boolean | undefined;
    /** Speaker markers and `speaker_turns`. Defaults to `"auto"`; `false` removes them. */
    diarize?: STTDiarize | undefined;
    /** Expected number of speakers, a best-effort hint. Not with `min_speakers`, `max_speakers` or `diarize: false`. */
    num_speakers?: number | undefined;
    /** Fewest speakers expected, a best-effort hint. Not with `diarize: false`. */
    min_speakers?: number | undefined;
    /** Most speakers expected, a best-effort hint. Not with `diarize: false`. */
    max_speakers?: number | undefined;
    /** `transcribe-2-pro` only. Defaults to `written`. */
    text_format?: STTTextFormat | undefined;
    /** `transcribe-2-pro` only. Defaults to `true`; `false` leaves out fillers, stutters and false starts. */
    verbatim?: boolean | undefined;
    /**
     * `transcribe-2-pro` only. Up to 128 names, products or terms to spell as
     * listed, each at most 50 characters and without an ASCII comma. Each term
     * is sent as its own form field.
     */
    keyterms?: string[] | undefined;
}

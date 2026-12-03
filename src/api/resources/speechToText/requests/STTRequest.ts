/**
 * Speech-to-text models. `transcribe-2-pro` is recommended. The API's default is
 * `transcribe-1`, which is deprecated and retires on 2026-12-31; the requests it
 * serves are then served by `transcribe-2-pro`.
 */
export type STTModel = "transcribe-1" | "transcribe-1-pro" | "transcribe-2-pro" | (string & {});

export interface STTRequest {
    audio: File;
    /**
     * Model to transcribe with, such as `"transcribe-2-pro"`. Sent as the `model`
     * header, and takes precedence over a `model` header in the request options.
     * When omitted and no `model` header is configured either, the request runs
     * on the API's default model, `transcribe-1`; after 2026-12-31 such requests
     * are served by `transcribe-2-pro`, so such requests need to move too. Sending
     * `transcribe-1`, here or as a `model` header, emits a Node.js
     * `DeprecationWarning`, once. A request without a model emits one too,
     * once, as it runs on the API's default model (`transcribe-1` until
     * 2026-12-31); pass any model, here or as a `model` header, to silence
     * it. A model added outside the SDK (a wrapper around the global `fetch`,
     * a proxy) is not seen.
     */
    model?: STTModel;
    language?: string;
    ignore_timestamps?: boolean;
}

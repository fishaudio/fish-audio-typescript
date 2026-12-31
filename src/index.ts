export { FishAudioClient } from "./client/FishAudioClient.js";
export { play } from "./client/play.js";
export * from "./client/websocket/index.js";
export * from "./api/index.js";
export {
    APIError,
    DuplexError,
    FishAudioConnectionError,
    FishAudioConnectionError as APIConnectionError,
    FishAudioError,
    FishAudioTimeoutError,
    PlaybackError,
    RealtimeSTTError,
    RealtimeTTSError,
    TTSStreamError,
    type TTSStreamErrorKind,
} from "./errors/index.js";
export { TooManyRequestsError as RateLimitError } from "./api/errors/index.js";
export type * as agents from "./agents/types.js";
export type { CreateEphemeralTokenParams, EphemeralToken } from "./auth/Auth.js";
export type { Page, PagePromise } from "./http/page.js";
export type { ResponsePromise, WithBody, WithRawResponse } from "./http/response.js";
export type { IdempotentRequestOptions, RequestOptions, RetryableRequestOptions } from "./http/types.js";

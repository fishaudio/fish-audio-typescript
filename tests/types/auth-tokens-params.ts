// Compiles only when CreateEphemeralTokenParams takes what a server forwards
// from its own optional configuration, and scopes kept as a readonly constant.
import type { CreateEphemeralTokenParams, FishAudioClient } from "../../src/index.js";

interface MintConfig {
    ttlSeconds?: number;
    sessionSeconds?: number | undefined;
    origins?: readonly string[];
    userId?: string | undefined;
}

const SCOPES = ["stt:write", "tts:write"] as const;

export async function mint(client: FishAudioClient, config: MintConfig): Promise<string> {
    const params: CreateEphemeralTokenParams = {
        scopes: SCOPES,
        ttl_seconds: config.ttlSeconds,
        max_session_duration_seconds: config.sessionSeconds,
        allowed_origins: config.origins,
        end_user_id: config.userId,
    };
    return (await client.auth.tokens.create(params)).token;
}

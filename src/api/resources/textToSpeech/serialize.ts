import { encode } from "@msgpack/msgpack";
import { ReferenceAudio, TTSRequest } from "./requests/TTSRequest.js";

async function encodeReference(ref: ReferenceAudio): Promise<{ audio: Uint8Array; text: string }> {
    return { text: ref.text, audio: new Uint8Array(await ref.audio.arrayBuffer()) };
}

async function encodeReferences(
    references: NonNullable<TTSRequest["references"]>,
): Promise<unknown> {
    return Promise.all(
        references.map((entry) =>
            Array.isArray(entry) ? Promise.all(entry.map(encodeReference)) : encodeReference(entry),
        ),
    );
}

/**
 * How TTS messages are encoded: the POST /v1/tts body, and every frame
 * `RealtimeConnection.send()` encodes on /v1/tts/live. A field set to
 * `undefined` is not sent, as `JSON.stringify` and the realtime
 * speech-to-text messages do; any other value is sent as given.
 * MessagePack would otherwise send `undefined` as nil, which the API rejects
 * for a field that does not allow null, such as `format`.
 */
export const TTS_ENCODE_OPTIONS = { ignoreUndefined: true } as const;

/**
 * Builds the MessagePack body for POST /v1/tts. `extra` holds top-level fields
 * the caller adds; each replaces a field of its name, as the ElevenLabs SDK
 * does with `additionalBodyParameters` on a JSON body.
 */
export async function serializeTtsRequest(request: TTSRequest, extra?: Record<string, unknown>): Promise<Uint8Array> {
    // `references` given in `extra` is encoded as `request.references` is: audio as binary.
    const merged = (extra === undefined ? request : { ...request, ...extra }) as TTSRequest;
    const payload = Array.isArray(merged.references)
        ? { ...merged, references: await encodeReferences(merged.references) }
        : merged;
    return encode(payload, TTS_ENCODE_OPTIONS);
}

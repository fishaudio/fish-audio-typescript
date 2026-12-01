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

/** Builds the MessagePack body for POST /v1/tts. */
export async function serializeTtsRequest(request: TTSRequest): Promise<Uint8Array> {
    const payload = Array.isArray(request.references)
        ? { ...request, references: await encodeReferences(request.references) }
        : request;
    return encode(payload, TTS_ENCODE_OPTIONS);
}

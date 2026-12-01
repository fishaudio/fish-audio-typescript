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
 * Drops a `language` key whose value is `undefined` or `null`, which
 * MessagePack would encode as nil. A request without the key is returned
 * as is, so it is encoded exactly as before the field existed.
 */
export function omitUnsetLanguage(request: TTSRequest): TTSRequest {
    if (!("language" in request) || request.language != null) return request;
    const { language: _unset, ...rest } = request;
    return rest;
}

/** Builds the MessagePack body for POST /v1/tts. */
export async function serializeTtsRequest(request: TTSRequest): Promise<Uint8Array> {
    // Read references from the caller's object, not from a copy: a copy
    // made with spread loses properties defined by getters.
    const references = Array.isArray(request.references)
        ? await encodeReferences(request.references)
        : undefined;
    const payload = omitUnsetLanguage(request);
    return encode(references === undefined ? payload : { ...payload, references });
}

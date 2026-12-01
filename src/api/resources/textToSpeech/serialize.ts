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
    const payload = omitUnsetLanguage(request);
    if (!Array.isArray(request.references)) return encode(payload);
    // The fields are copied before the reference audio is read, so a caller
    // that changes the object meanwhile does not change this request. The
    // references are read from the caller's object, not from the copy:
    // spread copies only own enumerable properties, so a getter defined on
    // a class, which is on the prototype, is not copied.
    return encode({ ...payload, references: await encodeReferences(request.references) });
}

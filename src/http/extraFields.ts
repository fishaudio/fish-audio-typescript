import { FishAudioError } from "../errors/FishAudioError.js";

/**
 * Sets each field on `data`, replacing any field of that name already there: a
 * `File` or `Blob` as a file, a string, number or boolean as text. `null` and
 * `undefined` leave the field out. Any other object is refused, as a form field
 * cannot hold it.
 */
export function setFormFields(data: FormData, fields: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(fields)) {
        data.delete(name);
        if (value instanceof Blob) {
            data.append(name, value instanceof File ? withTextType(value) : value);
        } else if (typeof value === "object" && value !== null) {
            throw new FishAudioError({
                message: `${name} must be a File, such as new File([bytes], "notes.md", { type: "text/markdown" }).`,
            });
        } else if (value != null) {
            data.append(name, String(value));
        }
    }
}

/** A `File` made without a `type` is sent as binary, which the API refuses for a text file. */
function withTextType(file: File): File {
    const type = /\.(md|markdown)$/i.test(file.name) ? "text/markdown" : /\.(txt|text)$/i.test(file.name) ? "text/plain" : "";
    return file.type === "" && type !== "" ? new File([file], file.name, { type }) : file;
}

/**
 * The extra top-level body fields of a call: `bodyParams`, or `additionalBodyParameters`,
 * its name in the ElevenLabs SDK. Throws a `TypeError` when both are given.
 */
export function extraBodyFields(options: {
    bodyParams?: Record<string, unknown> | undefined;
    additionalBodyParameters?: Record<string, unknown> | undefined;
}): Record<string, unknown> | undefined {
    const { bodyParams, additionalBodyParameters } = options;
    if (bodyParams !== undefined && additionalBodyParameters !== undefined) {
        throw new TypeError(
            "Pass bodyParams or additionalBodyParameters, not both: additionalBodyParameters is another name for bodyParams.",
        );
    }
    return bodyParams ?? additionalBodyParameters;
}

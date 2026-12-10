import { FishAudioError } from "../errors/FishAudioError.js";

/** The two names of the option that adds top-level body fields to a call. */
export interface BodyFieldOptions {
    bodyParams?: Record<string, unknown> | undefined;
    additionalBodyParameters?: Record<string, unknown> | undefined;
}

/**
 * Throws a `TypeError` when a call is given both `bodyParams` and
 * `additionalBodyParameters`, its name in the ElevenLabs SDK, or, on an upload,
 * an `additionalBodyParameters` field a form cannot hold. Every HTTP call runs
 * this before it reads or sends anything, also a call that sends no body.
 * `null` counts as not given, as in the ElevenLabs SDK.
 */
export function checkBodyFieldOptions(options: BodyFieldOptions | undefined, upload = false): void {
    if (options?.bodyParams != null && options.additionalBodyParameters != null) {
        throw new TypeError("Pass bodyParams or additionalBodyParameters, not both.");
    }
    if (upload && options?.additionalBodyParameters != null) {
        checkFormFields(options.additionalBodyParameters);
    }
}

/** Appends one form field: a `File` or `Blob` as a file, any other value but an object as text; `null` and `undefined` are left out. */
export function appendFormField(data: FormData, name: string, value: unknown): void {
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

export function checkFormFields(fields: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(fields)) {
        const allowed =
            value == null ||
            value instanceof Blob ||
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean";
        if (!allowed) {
            throw new TypeError(
                `additionalBodyParameters.${name} cannot be sent in an upload: a field must be a File or Blob, a string, a number or a boolean.`,
            );
        }
    }
}

/**
 * Sets each field of `additionalBodyParameters` on an upload, replacing any field of
 * that name already there; a `null` or `undefined` field is left out and changes
 * nothing. Throws a `TypeError` for a value a form field cannot hold.
 */
export function setFormFields(data: FormData, fields: Record<string, unknown>): void {
    checkFormFields(fields);
    for (const [name, value] of Object.entries(fields)) {
        if (value != null) {
            data.delete(name);
            appendFormField(data, name, value);
        }
    }
}

/** A `File` made without a `type` is sent as binary, which the API refuses for a text file. */
function withTextType(file: File): File {
    const type = /\.(md|markdown)$/i.test(file.name) ? "text/markdown" : /\.(txt|text)$/i.test(file.name) ? "text/plain" : "";
    return file.type === "" && type !== "" ? new File([file], file.name, { type }) : file;
}

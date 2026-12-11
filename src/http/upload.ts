import type * as Stream from "node:stream";
import { importNodeBuiltin } from "../core/node.js";
import { RUNTIME } from "../core/runtime/index.js";
import type { UploadPart } from "./types.js";

/**
 * Builds the form of an upload, part by part. A file is taken in every form the
 * older calls took it, with the same file name and type on the wire:
 * - a `File` or `Blob` as it is (a `File` keeps its name; a `Blob` is sent as `blob`);
 * - a `Buffer`, typed array, `DataView` or `ArrayBuffer` as its bytes, without a type;
 * - a web `ReadableStream` or a Node.js `Readable` read whole first, without a type;
 *   a Node.js stream with a `path`, such as `fs.createReadStream(path)`, is named
 *   after the last segment of that path;
 * - any value with a `name` is named after it;
 * - a string as its text, a plain object as JSON (`application/json`), anything
 *   else as its `String()`.
 *
 * Everything is read before the first attempt, so a request sent again sends the
 * same bytes; nothing is held open between attempts.
 */
export async function encodeUpload(parts: readonly UploadPart[]): Promise<FormData> {
    const data = new FormData();
    for (const part of parts) {
        if ("text" in part) {
            data.append(part.name, String(part.text));
            continue;
        }
        const fileName = fileNameOf(part.file);
        const blob = await toBlob(part.file);
        if (fileName) {
            data.append(part.name, blob, fileName);
        } else {
            data.append(part.name, blob);
        }
    }
    return data;
}

function fileNameOf(value: unknown): string | undefined {
    if (typeof value !== "object" || value === null) {
        return undefined;
    }
    if ("name" in value) {
        return (value as { name: string }).name;
    }
    const path = "path" in value ? (value as { path?: unknown }).path : undefined;
    if (path) {
        const text = String(path);
        return text.substring(Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\")) + 1);
    }
    return undefined;
}

async function toBlob(value: unknown): Promise<Blob> {
    if (isStreamLike(value) || isReadableStream(value)) {
        return new Blob([copy(await readStream(value))]);
    }
    if (value instanceof Blob) {
        return value;
    }
    if (typeof Buffer !== "undefined" && Buffer.isBuffer?.(value)) {
        return new Blob([copy(value)]);
    }
    if (value instanceof ArrayBuffer) {
        return new Blob([value]);
    }
    if (ArrayBuffer.isView(value)) {
        return new Blob([copy(new Uint8Array(value.buffer as ArrayBufferLike, value.byteOffset, value.byteLength))]);
    }
    if (typeof value === "string") {
        return new Blob([value]);
    }
    if (typeof value === "object" && value !== null) {
        return new Blob([JSON.stringify(value)], { type: "application/json" });
    }
    return new Blob([String(value)]);
}

/** The bytes in an `ArrayBuffer` of their own, so a `Blob` never holds a view of a shared buffer. */
function copy(bytes: Uint8Array): ArrayBuffer {
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    return buffer;
}

function isStreamLike(value: unknown): boolean {
    return typeof value === "object" && value != null && ("read" in value || "pipe" in value);
}

function isReadableStream(value: unknown): value is ReadableStream<Uint8Array> {
    return typeof value === "object" && value != null && "getReader" in value;
}

async function readStream(stream: unknown): Promise<Uint8Array> {
    if (RUNTIME.type === "node") {
        const { Readable } = await importNodeBuiltin<typeof Stream>("node:stream");
        if (stream instanceof Readable) {
            const chunks: Buffer[] = [];
            for await (const chunk of stream) {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            return Buffer.concat(chunks);
        }
    }
    if (isReadableStream(stream)) {
        const reader = stream.getReader();
        const chunks: Uint8Array[] = [];
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                chunks.push(value);
            }
        } finally {
            reader.releaseLock();
        }
        const result = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
        let offset = 0;
        for (const chunk of chunks) {
            result.set(chunk, offset);
            offset += chunk.length;
        }
        return result;
    }
    throw new Error(
        "Unsupported stream type: " + typeof stream + ". Expected Node.js Readable stream or Web ReadableStream.",
    );
}

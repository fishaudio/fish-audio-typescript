// Compiles only when the audio of a PlaybackError can go into a Blob and a Response as it is.
import type { PlaybackError } from "../../src/index.js";

export const blobOf = (error: PlaybackError): Blob => new Blob([error.audio], { type: "audio/mpeg" });
export const responseOf = (error: PlaybackError): Response => new Response(error.audio);

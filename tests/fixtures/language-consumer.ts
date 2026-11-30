// Compiled by tests/tts-language-types.test.ts under strict settings: every
// shape below must keep type-checking for callers of `convert`.
import type { FishAudioClient, TTSRequest } from "../../src/index.js";

declare const client: FishAudioClient;
declare const maybeLanguage: string | undefined;
declare const nullableLanguage: string | null;

// A request built from an optional value, as code that forwards settings does.
const forwarded = { text: "Hola", language: maybeLanguage };
void client.textToSpeech.convert(forwarded);

// null, which the API schema allows for this field.
const fromJson = { text: "Hola", language: nullableLanguage };
void client.textToSpeech.convert(fromJson);

const literal: TTSRequest = { text: "Hola", language: "es-MX" };
void client.textToSpeech.convert(literal);
void client.textToSpeech.convertRealtime({ text: "", language: undefined }, []);

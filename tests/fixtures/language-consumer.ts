// Compiled by tests/tts-language-types.test.ts under strict settings: every
// shape below must keep type-checking for callers of `convert`, and each
// line marked with an expect-error directive must keep failing to compile.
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

// A number is not a language tag. If `language` were widened to accept it,
// this directive would be unused and the compile would report it.
// @ts-expect-error
void client.textToSpeech.convert({ text: "Hola", language: 123 });

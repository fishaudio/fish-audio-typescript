<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/fishaudio/fish-audio-typescript/refs/heads/main/.github/assets/banner-dark.svg" />
  <img alt="Fish Audio TypeScript SDK" src="https://raw.githubusercontent.com/fishaudio/fish-audio-typescript/refs/heads/main/.github/assets/banner-light.svg" />
</picture>

# Fish Audio TypeScript SDK

[![npm version](https://img.shields.io/npm/v/fish-audio)](https://www.npmjs.com/package/fish-audio)
[![npm downloads](https://img.shields.io/npm/dm/fish-audio)](https://www.npmjs.com/package/fish-audio)
[![Node.js](https://img.shields.io/badge/node-20+-blue)](https://www.npmjs.com/package/fish-audio)
[![License](https://img.shields.io/github/license/fishaudio/fish-audio-typescript)](https://github.com/fishaudio/fish-audio-typescript/blob/main/LICENSE)

The official TypeScript library for the [Fish Audio](https://fish.audio/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=intro) API: text-to-speech, speech-to-text, voice cloning and voice agents. Works in Node.js 20+ with ES modules and CommonJS.

**[Docs](https://docs.fish.audio/developer-guide/sdk-guide/quickstart?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=nav)** · [SDK guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md) · [API reference](https://docs.fish.audio/api-reference/sdk/javascript/api-reference?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=nav) · [Get an API key](https://fish.audio/app/api-keys/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=nav) · [Examples](https://github.com/fishaudio/fish-audio-typescript/tree/main/examples) · [Migrate from ElevenLabs](https://docs.fish.audio/developer-guide/compat/migrate-from-elevenlabs?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=nav) · [Discord](https://discord.gg/dF9Db2Tt3Y)

> **New: [S3 Pro](https://fish.audio/s3-pro/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=promo)**, our newest text-to-speech model, is the default in this SDK. Leave the model out and you get it.

## Install

```bash
npm install fish-audio
```

## Quick start

Get an API key from [fish.audio/app/api-keys](https://fish.audio/app/api-keys/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=quickstart) and set it as `FISH_API_KEY`:

```bash
export FISH_API_KEY=your_api_key_here
```

```typescript
import { writeFile } from "node:fs/promises";
import { FishAudioClient } from "fish-audio";

const fishAudio = new FishAudioClient();

// Generate audio (MP3 by default) and save it to a file
const audio = await fishAudio.textToSpeech.convert({ text: "Hello, world!" });
await writeFile("output.mp3", Buffer.from(await new Response(audio).arrayBuffer()));
```

Save it as `hello.mjs` and run `node hello.mjs`.

S3 Pro uses API credit, and on a $0 balance the call above answers `402`. To try it for free, pass the model as the second argument, `convert(request, "s3-pro-free")`: the same model, free under fair-use limits.

The [SDK guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#usage) covers other ways to pass the key and a custom base URL; [Text to speech](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#text-to-speech) shows how to play the audio.

## Building with an AI coding assistant?

Give your assistant the Fish Audio docs skills, which describe this SDK and the API:

```bash
npx skills add https://docs.fish.audio
```

Or point it at [docs.fish.audio/llms.txt](https://docs.fish.audio/llms.txt), or connect it to the docs MCP server at `https://docs.fish.audio/mcp`.

## What you can do

| Feature | In this SDK | Read more |
|---|---|---|
| Text-to-speech | `fishAudio.textToSpeech.convert()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#text-to-speech) · [Docs](https://docs.fish.audio/features/text-to-speech?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Speech-to-text | `fishAudio.speechToText.convert()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#speech-to-text-asr) · [Docs](https://docs.fish.audio/features/speech-to-text?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Real-time text-to-speech | `fishAudio.textToSpeech.convertRealtime()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#websocket) · [Docs](https://docs.fish.audio/features/text-to-speech/realtime?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Real-time speech-to-text | `fishAudio.speechToText.convertRealtime()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#realtime) · [Docs](https://docs.fish.audio/features/speech-to-text/realtime?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Voice cloning and your voices | `fishAudio.voices.ivc.create()`, `fishAudio.voices.search()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#voices) · [Docs](https://docs.fish.audio/features/voice-cloning?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Voice agents | `fishAudio.agents` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#agents) · [Docs](https://docs.fish.audio/agents/overview?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Verify agent webhooks and tool requests | `fish-audio/webhooks` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#webhooks) · [Docs](https://docs.fish.audio/agents/monitor/webhooks?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Tokens for browsers and apps | `fishAudio.auth.tokens.create()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#tokens-for-browsers-and-apps) · [Docs](https://docs.fish.audio/developer-guide/getting-started/ephemeral-tokens?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Account credit | `fishAudio.user.get_api_credit()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#user) |
| Errors, trace IDs, tracing | `FishAudioError` and its subclasses | [Errors](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#errors) · [Tracing](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#tracing) · [Docs](https://docs.fish.audio/api-reference/errors?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |

## Coming from ElevenLabs?

The [migration guide](https://docs.fish.audio/developer-guide/compat/migrate-from-elevenlabs?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=migrate) shows how to point the official ElevenLabs SDK at Fish Audio by changing the base URL and API key. Your `modelId` values keep working; voice IDs become your Fish voice IDs (or `default`).

## Contributing · Support · License

[Contributing](https://github.com/fishaudio/fish-audio-typescript/blob/main/CONTRIBUTING.md) · [Issues](https://github.com/fishaudio/fish-audio-typescript/issues) · [Discord](https://discord.gg/dF9Db2Tt3Y) · Licensed under [Apache-2.0](https://github.com/fishaudio/fish-audio-typescript/blob/main/LICENSE)

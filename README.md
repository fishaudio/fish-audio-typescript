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

**[Docs](https://docs.fish.audio/developer-guide/sdk-guide/quickstart?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=nav)** · [SDK guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md) · [API reference](https://docs.fish.audio/api-reference/sdk/javascript/api-reference?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=nav) · [Get an API key](https://fish.audio/app/api-keys/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=nav) · [Examples](https://github.com/fishaudio/fish-audio-typescript/tree/main/examples) · [Discord](https://discord.gg/dF9Db2Tt3Y)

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

The [SDK guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#usage) has the other ways to pass the key, a custom base URL, and how to play the audio.

## Building with an AI coding assistant?

Give your assistant the Fish Audio skill, so it writes current, correct SDK code:

```bash
npx skills add https://docs.fish.audio
```

Or point it at [docs.fish.audio/llms.txt](https://docs.fish.audio/llms.txt). An [MCP server](https://docs.fish.audio/overview/mcp?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=ai) is also available.

## What you can do

| | In this SDK | Read more |
|---|---|---|
| Text-to-speech | `textToSpeech.convert()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#text-to-speech) · [Docs](https://docs.fish.audio/features/text-to-speech?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Speech-to-text | `speechToText.convert()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#speech-to-text-asr) · [Docs](https://docs.fish.audio/features/speech-to-text?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Real-time streaming | `textToSpeech.convertRealtime()`, `speechToText.convertRealtime()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#websocket) · [Docs](https://docs.fish.audio/features/text-to-speech/realtime?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Voice cloning | `voices.ivc.create()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#voices) · [Docs](https://docs.fish.audio/features/voice-cloning?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Voice agents | `fishAudio.agents` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#agents) · [Docs](https://docs.fish.audio/agents/overview?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Webhooks from your agents | `fish-audio/webhooks` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#webhooks) · [Docs](https://docs.fish.audio/agents/monitor/webhooks?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Errors, trace IDs, tracing | `FishAudioError` and its subclasses | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#errors) |

## Coming from ElevenLabs?

The [migration guide](https://docs.fish.audio/developer-guide/compat/migrate-from-elevenlabs?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=migrate) moves ElevenLabs API code over by changing the base URL and key, with a voice and model mapping.

## Contributing · Support · License

[Contributing](https://github.com/fishaudio/fish-audio-typescript/blob/main/CONTRIBUTING.md) · [Issues](https://github.com/fishaudio/fish-audio-typescript/issues) · [Discord](https://discord.gg/dF9Db2Tt3Y) · Licensed under [Apache-2.0](https://github.com/fishaudio/fish-audio-typescript/blob/main/LICENSE)

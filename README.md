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
console.log("Saved output.mp3");
```

Save it as `hello.mjs` and run `node hello.mjs`.

S3 Pro uses API credit, and on a $0 balance the call above answers `402`. To try it for free, pass the model as the second argument, `convert(request, "s3-pro-free")`: the same model, free under fair-use limits.

The [SDK guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#usage) covers other ways to pass the key and a custom base URL; [Text to speech](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#text-to-speech) shows how to play the audio.

## Building with an AI coding assistant?

Give your assistant the Fish Audio docs skills, which describe this SDK and the API:

```bash
npx skills add fishaudio/docs
```

Or point it at [docs.fish.audio/llms.txt](https://docs.fish.audio/llms.txt), or connect it to the docs MCP server at `https://docs.fish.audio/mcp`.

## What you can do

| Feature | In this SDK | Read more |
|---|---|---|
| Text-to-speech, with word timestamps | `fishAudio.textToSpeech.convert()`, `fishAudio.textToSpeech.convertWithTimestamps()`, `fishAudio.textToSpeech.streamWithTimestamps()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#text-to-speech) · [Docs](https://docs.fish.audio/features/text-to-speech?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Speech-to-text | `fishAudio.speechToText.convert()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#speech-to-text-asr) · [Docs](https://docs.fish.audio/features/speech-to-text?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Real-time text-to-speech | `fishAudio.textToSpeech.convertRealtime()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#websocket) · [Docs](https://docs.fish.audio/features/text-to-speech/realtime?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Real-time speech-to-text | `fishAudio.speechToText.convertRealtime()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#realtime) · [Docs](https://docs.fish.audio/features/speech-to-text/realtime?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Voice cloning and your voices | `fishAudio.voices.ivc.create()`, `fishAudio.voices.search()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#voices) · [Docs](https://docs.fish.audio/features/voice-cloning?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Voice agent with your own LLM (Duplex API) | `fishAudio.duplex.converse()` | [Below](#voice-agent-with-your-own-llm) · [Docs](https://docs.fish.audio/features/duplex-api?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Voice agents | `fishAudio.agents` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#agents) · [Docs](https://docs.fish.audio/agents/overview?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Verify agent webhooks and tool requests | `fish-audio/webhooks` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#webhooks) · [Docs](https://docs.fish.audio/agents/monitor/webhooks?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Tokens for browsers and apps | `fishAudio.auth.tokens.create()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#tokens-for-browsers-and-apps) · [Docs](https://docs.fish.audio/developer-guide/getting-started/ephemeral-tokens?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Account credit and billing usage | `fishAudio.user.get_api_credit()`, `fishAudio.user.getBillingUsage()` | [Guide](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#user) · [Docs](https://docs.fish.audio/api-reference/endpoint/billing/get-billing-usage?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |
| Errors, trace IDs, tracing | `APIError` and its subclasses, all `FishAudioError` | [Errors](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#errors) · [Tracing](https://github.com/fishaudio/fish-audio-typescript/blob/main/docs/guide.md#tracing) · [Docs](https://docs.fish.audio/api-reference/errors?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=features) |

## Voice agent with your own LLM

The [Duplex API](https://docs.fish.audio/features/duplex-api?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=duplex) is the voice of an agent whose brain you run. One session per call: the caller's audio goes in, Fish detects the turns, your LLM writes the reply, and the agent's speech comes back on the same session. Here a phone-line backend answers each caller turn with its own LLM:

<!-- example: skip needs a phone line and an LLM -->
```typescript
import { FishAudioClient, type DuplexStream } from "fish-audio";
import { phoneLine, llm } from "./my-app.js"; // your telephony and your LLM

const fishAudio = new FishAudioClient();
const history: { role: "user" | "assistant"; content: string }[] = [];

// One session per call. The caller's audio: μ-law chunks of 20 ms at 8 kHz, as the line sends them.
const call = fishAudio.duplex.converse(
    {
        audio: { encoding: "mulaw", sample_rate: 8000 },
        voice: { reference_id: "1c8ce946e6c847e6a3b32a88cce2a1e4" }, // Clara
    },
    phoneLine.callerAudio(),
);

for await (const event of call) {
    if (event.type === "audio") {
        phoneLine.play(event.data); // 16-bit PCM at 8 kHz, a steady stream with silence included
    } else if (event.type === "reply.interrupted") {
        phoneLine.stopPlayback(); // the caller talked over the agent: drop the audio still queued
    } else if (event.type === "turn.committed" && event.kind === "turn" && event.text !== null) {
        // A turn for the agent; an "aside" is the caller talking to someone else.
        history.push({ role: "user", content: event.text });
        // Not awaited: never await slow work in this loop. The agent's audio keeps coming,
        // and a reply.interrupted would arrive late, behind it.
        answer(call, `r${event.seq}`).catch(console.error);
    } else if (event.type === "reply.done") {
        if (event.status === "failed" || event.status === "rejected") console.error(event.reason);
        // What the caller heard. A reply the caller talked over was cut short: never store unheard_text.
        history.push({ role: "assistant", content: event.heard_text });
    }
}

async function answer(call: DuplexStream, replyId: string) {
    for await (const text of llm.stream(history)) {
        await call.replyText(replyId, text);
    }
    await call.replyText(replyId, "", { last: true });
}
```

The session ends normally when the caller's audio ends (the caller hung up). To end the call yourself, send a goodbye reply, wait for its `reply.done` and for your line to finish playing it, then end the caller's audio or call `call.close()`: closing at once drops audio not played yet.

While the line sends nothing, the SDK sends silence, because the API closes a session after 30 s without audio. The fill only fills gaps: send the caller's audio as it arrives, in real time. It cannot repair jitter: audio more than 200 ms late gets silence added before it, and is then still sent. For a source that is bursty or runs ahead of real time, such as a file read without pacing, pass `{ silenceFill: false }` as the third argument. For eager replies that start while the caller pauses, see `turns.eager` in the [guide](https://docs.fish.audio/features/duplex-api?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=duplex). Node.js only: keep your API key on your backend.

To help recognize names or phrases, include `keyterms: ["Fish Audio"]` in the request. After `session.started`, use `await call.setKeyterms(["New York"])` to replace the list or `await call.setKeyterms([])` to clear it.

For an LLM that takes audio, set `turns: { transcription: false }` in the request and `{ silenceFill: false }` in the options. Turn events then carry `audio_start_ms` and `audio_end_ms`, the turn's place in the caller audio you sent, and `text` is `null`. If your source can go quiet, send silence yourself (the session ends after 30 s without audio) and keep it in your copy, so that the offsets match it. Check the offsets with `!= null`: they can be absent as well as `null`.

## Coming from ElevenLabs?

The [migration guide](https://docs.fish.audio/developer-guide/compat/migrate-from-elevenlabs?utm_source=sdk_readme&utm_medium=referral&utm_campaign=typescript&utm_content=migrate) shows how to point the official ElevenLabs SDK at Fish Audio by changing the base URL and API key. Your `modelId` values keep working; voice IDs become your Fish voice IDs (or `default`).

## Contributing · Support · License

[Contributing](https://github.com/fishaudio/fish-audio-typescript/blob/main/CONTRIBUTING.md) · [Issues](https://github.com/fishaudio/fish-audio-typescript/issues) · [Discord](https://discord.gg/dF9Db2Tt3Y) · Licensed under [Apache-2.0](https://github.com/fishaudio/fish-audio-typescript/blob/main/LICENSE)

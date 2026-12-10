# Examples

Each example imports the SDK by its package name, `import { FishAudioClient } from "fish-audio"`, as your own code would. In a clone of this repository, that name resolves to the local build through the package's own `exports` (a package can import itself by its name), so build once before you run them:

```bash
npm ci
npm run build
export FISH_API_KEY=your_api_key
```

Run them from the repository root. Files they write go to the current directory.

The text-to-speech examples use the default model, `s3-pro`, which uses API credit: on a $0 balance the API answers `402`. To try them for free, pass `"s3-pro-free"` as the model argument (`convert(request, "s3-pro-free")`, `convertRealtime(request, textStream, "s3-pro-free")`): the same model, free under fair-use limits.

| Example | Command |
| --- | --- |
| Account credit and package | `node examples/user.mjs` |
| Text to speech with the default voice, saved to `hello.mp3` | `node examples/text-to-speech.ts` |
| ... and with a voice by id, saved to `hello-voice.mp3` | `node examples/text-to-speech.ts <voice id>` |
| ... and with a voice from a reference recording, saved to `hello-reference.mp3` | `node examples/text-to-speech.ts "" reference.mp3 "words spoken in it"` (put a voice id in place of `""` to run both) |
| Realtime text to speech over a WebSocket, saved to `out.mp3` | `node examples/text-to-speech-websocket.ts [voice id]` |
| Speech to text | `node examples/asr.mjs speech.mp3` |
| Realtime speech to text from a WAV file | `node examples/speech-to-text-realtime.mjs speech.wav` |
| Clone a voice | `node examples/create-voice.mjs sample.mp3 [cover.png]` |

The `.ts` examples run directly on Node.js 22.18+ (22.x) or 23.6+. On older versions, run them with `npx tsx`, for example `npx tsx examples/text-to-speech.ts`.

No audio at hand? `text-to-speech-websocket.ts` writes `out.mp3`, which the speech-to-text and cloning examples accept. The realtime example needs a 16-bit PCM mono WAV: `ffmpeg -i out.mp3 -ac 1 -ar 16000 -c:a pcm_s16le -map_metadata -1 -bitexact speech.wav`.

`create-voice.mjs` adds a voice to your account. Delete it with `fishAudio.voices.delete(id)` or on [fish.audio](https://fish.audio) when you no longer need it.

CI type-checks the examples against the build with `npx tsc -p examples`.

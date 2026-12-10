# Examples

Each example imports the SDK by its package name, `import { FishAudioClient } from "fish-audio"`, as your own code would. In a clone of this repository, that name resolves to the local build through the package's own `exports` (a package can import itself by its name), so build once before you run them:

```bash
npm ci
npm run build
export FISH_API_KEY=your_api_key
```

Run them from the repository root. Files they write go to the current directory.

| Example | Command |
| --- | --- |
| Account credit and package | `node examples/user.mjs` |
| Text to speech, saved to `hello.mp3` | `node examples/text-to-speech.ts [voice id] [reference.mp3 "words spoken in it"]` |
| Realtime text to speech over a WebSocket, saved to `out.mp3` | `node examples/text-to-speech-websocket.ts [voice id]` |
| Speech to text | `node examples/asr.mjs speech.mp3` |
| Realtime speech to text from a WAV file | `node examples/speech-to-text-realtime.mjs speech.wav` |
| Clone a voice | `node examples/create-voice.mjs sample.mp3 [cover.png]` |

The `.ts` examples run directly on Node.js 22.18 or later. On Node.js 20, run them with `npx tsx examples/text-to-speech.ts`.

No audio at hand? `text-to-speech-websocket.ts` writes `out.mp3`, which the speech-to-text and cloning examples accept. The realtime example needs a 16-bit mono WAV: `ffmpeg -i out.mp3 -ac 1 -ar 16000 -c:a pcm_s16le -bitexact speech.wav`.

`create-voice.mjs` adds a voice to your account. Delete it with `fishAudio.voices.delete(id)` or on [fish.audio](https://fish.audio) when you no longer need it.

CI type-checks the examples against the build with `npx tsc -p examples`.

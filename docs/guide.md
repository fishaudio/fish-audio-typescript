# Fish Audio TypeScript SDK guide

The full guide to the SDK: every feature with working examples. The [README](https://github.com/fishaudio/fish-audio-typescript#readme) is the short version. The generated [API reference](https://docs.fish.audio/api-reference/sdk/javascript/api-reference) is on the docs site.

**Contents:** [Install](#install) · [Usage](#usage) · [Text to speech](#text-to-speech) · [Speech to text](#speech-to-text-asr) · [Voices](#voices) · [User](#user) · [Agents](#agents) · [Webhooks](#webhooks) · [Errors](#errors) · [Trace IDs](#trace-ids) · [Tracing](#tracing)

## Install

```bash
npm install fish-audio
```

## Usage

Initialize a `FishAudioClient` to use APIs. Authenticate by setting `FISH_API_KEY="your_api_key"`
in your environment or pass it in.

Get your API key from [fish.audio/app/api-keys](https://fish.audio/app/api-keys/?utm_source=github&utm_medium=sdk-readme&utm_content=typescript).

`apiKey` can also be a function or a promise, for example one that reads the key from a secret manager. It gives the bare key; the SDK adds `Bearer `. A function is asked again for every request and every retry, so it can return a rotated key; a promise gives the same key each time.

```typescript
import { FishAudioClient } from "fish-audio";

const fishAudio = new FishAudioClient();
```

Printing the client, a resource such as `fishAudio.voices`, a realtime connection or stream does not show the key or an `Authorization` header: `console.log`, `util.inspect` with its default options or any `depth`, `JSON.stringify`, `String()`, template strings, and loggers that walk `Object.keys` or spread the object. This includes `util.inspect` with `showHidden: true` and `console.log("%o", …)`. `console.dir` with `customInspect: false`, a debugger, and reading the options yourself still show them, and so does printing an options object you wrote the key into. A key read from `FISH_API_KEY` is not written into your options object.

Sometimes, you may need to change our endpoint to another address. You can use

```typescript
import { FishAudioClient } from "fish-audio";

const fishAudio = new FishAudioClient({apiKey: "your_api_key", baseUrl: "https://your-proxy-domain"});
```

The last argument of an HTTP call takes its options, such as `timeoutInSeconds`, `abortSignal`, `headers` and `queryParams`. `additionalBodyParameters` adds top-level fields to the request body, such as one this version of the SDK does not have yet; each replaces the SDK's field of that name. The names are those of the ElevenLabs SDK, so request options written for it keep working; its `stream` option has no counterpart here, and `client.agents` calls that create or change something take no `maxRetries`, since they are sent once (except `calls.create` and `campaigns.create`, which reuse their idempotency keys on retries):

```typescript
const audio = await fishAudio.textToSpeech.convert({ text: "Hello!" }, "s3-pro", {
    timeoutInSeconds: 60,
    additionalBodyParameters: { new_field: true },
});
```

In an upload (`speechToText.convert()`, `voices.ivc.create()`, `voices.update()`, and the uploads of `fishAudio.agents`) each field is a form field: a `File` or `Blob` as a file, a string, number or boolean as text; any other value throws a `TypeError` before anything is read or sent, and a `null` field leaves the SDK's field as it is. In a JSON or MessagePack body a `null` field is sent as null. A call that sends no body, such as `voices.get()` or `agents.delete()`, ignores the option, and so does any GET or HEAD; `additionalBodyParameters: null` changes nothing.

Only `fishAudio.agents`, `fishAudio.auth` and `fishAudio.request()` also take `bodyParams`, the SDK's own name for the same option; there `additionalBodyParameters` does what `bodyParams` does, except as in the ElevenLabs SDK: a call without a body and a GET or HEAD ignore it, and a JSON body that is not an object, such as an array, is sent unchanged. In a form, a `null` field leaves the form's field as it is, where `bodyParams` removes it, and a value that cannot be sent throws a `TypeError`. The other calls take only `additionalBodyParameters`. Passing both names to one call throws a `TypeError` before anything is sent.

### Tokens for browsers and apps

A browser, mobile or desktop app must not hold your API key. Your server mints a one-time `ek-fish-` token for it instead: the token works for one request or one WebSocket connection, and expires unused after `ttl_seconds`. Minting needs a Scoped API key with `tokens:mint` and the scopes the token gets; a Classic key gets a `ForbiddenError` (403).

Your endpoint, after it has checked the user's session:

<!-- example: skip needs a scoped API key with the tokens:mint scope; the test key is a classic key -->
```typescript
import { FishAudioClient } from "fish-audio";

const fishAudio = new FishAudioClient(); // FISH_API_KEY: a Scoped key with tokens:mint and stt:write

// Your endpoint returns this as JSON.
export async function fishToken(userId: string): Promise<{ token: string; expires_at: string }> {
    const minted = await fishAudio.auth.tokens.create({
        scopes: ["stt:write"],
        ttl_seconds: 60,
        // A session on the token ends after this; the default, 3600, would end
        // a realtime speech-to-text session after 1 hour of its 3.
        max_session_duration_seconds: 14400,
        allowed_origins: ["https://app.example.com"],
        end_user_id: userId,
    });
    return { token: minted.token, expires_at: minted.expires_at };
}
```

The page then opens realtime speech-to-text with the token:

<!-- example: skip runs in a browser and fetches a token from your own backend -->
```javascript
const res = await fetch("/api/fish-token", { method: "POST" });
if (!res.ok) throw new Error(`No token: HTTP ${res.status}`);
const { token } = await res.json();
const ws = new WebSocket("wss://api.fish.audio/v1/asr/realtime?model=transcribe-stream-2", ["bearer", token]);
```

Mint a new token for every connection and every retry: the first request spends the token, also when it then fails with a 429 or 5xx. A mint whose answer was lost cannot be looked up: mint a new token; the lost one expires unused. A one-time token is spent by its first use, so the SDK does not send a request made with one again, whatever `maxRetries` says: a 429 or 5xx reaches you as it came, and you retry with a new token. The realtime clients of this SDK run on Node.js only; in a browser, open the WebSocket as above. The browser side, the close codes and the errors are in [One-Time Tokens](https://docs.fish.audio/developer-guide/getting-started/ephemeral-tokens). In Node.js, `console.log` of the result hides the token (a browser console shows it); `minted.token` holds it, and `.withRawResponse()` also gives the response headers.

### Text to Speech

`convert` takes an optional second argument for the model name. It defaults to `"s3-pro"`; pass any other supported name when you need it, for example `"s2.1-pro"` to keep the previous default.

| Model | Notes |
| --- | --- |
| `s3-pro` | S3 Pro (default) |
| `s2.1-pro` | S2.1 Pro, the default before `s3-pro` |
| `s3-pro-free` | Free tier of `s3-pro`: the same model at $0 under fair-use limits |
| `s2.1-pro-free` | Replaced by `s3-pro-free`; send `s3-pro-free` instead |
| `drama-3` | Expressive model you direct in plain language |
| `s2-pro` | Previous generation |
| `s1` | Deprecated, retires on 2026-12-31; requests that specify it are then served by `s3-pro` |

```typescript
import { FishAudioClient, play } from "fish-audio";

const fishAudio = new FishAudioClient({ apiKey: "your_api_key" });

const request = { text: "Hello, world!" };
const audio = await fishAudio.textToSpeech.convert(request); // defaults to "s3-pro"

await play(audio); // needs ffplay, from ffmpeg

const drama = await fishAudio.textToSpeech.convert(request, "drama-3");
```

#### Language

`language` is a BCP-47 tag for the language of your text, such as `en`, `es-MX` or `zh-CN`. It only changes how numbers, dates, units and symbols are spelled out before synthesis; it does not change the voice or accent. Leave it unset, or give `null`, `""` or `"auto"`, to let the API detect the language of each chunk, which is also the right choice for text that mixes languages. With `normalize: false` it does not change the audio. On `convertRealtime` it applies to the whole session.

```typescript
// On s2.1-pro, "$300" is read as pesos with es-MX and as dólares with es.
// s3-pro, the default, normalizes a regional tag with its base language and
// reads this "$300" as pesos with es and es-MX alike.
const audio = await fishAudio.textToSpeech.convert(
    {
        text: "La entrada cuesta $300.",
        language: "es-MX",
    },
    "s2.1-pro",
);
```

A tag without normalization rules, such as `es-419` or `english`, gives no error: the text is then not normalized. A malformed tag is rejected: over 35 characters, or characters other than ASCII letters, digits, `-` and `_`. Use a tag from the [supported normalization languages](https://docs.fish.audio/features/text-to-speech#supported-normalization-languages).

#### Reference Audio

```typescript
import type { TTSRequest } from "fish-audio";

const request: TTSRequest = {
    text: "Hello, world!",
    reference_id: "your_model_id",
};
```

Or pass `ReferenceAudio` for zero-shot cloning:

```typescript
import { readFile } from "node:fs/promises";
import type { ReferenceAudio, TTSRequest } from "fish-audio";

// File is a global in Node.js 20 and later.
const audioBuffer = await readFile("path/to/your/audio/file.mp3");
const referenceFile = new File([audioBuffer], "audio_file_name.mp3");

const referenceAudio: ReferenceAudio = {
    audio: referenceFile,
    text: "reference audio text"
};

const request: TTSRequest = {
    text: "Hello, world!",
    references: [referenceAudio]
};
```

#### Multi-speaker

Pass an array of voice IDs and mark speaker turns in the text. This works with `s3-pro`, `s3-pro-free`, `s2.1-pro`, `s2-pro` and `drama-3`, not `s1`.

```typescript
const request: TTSRequest = {
    text: "<|speaker:0|>Hello!<|speaker:1|>Hi there!",
    reference_id: ["speaker-a-id", "speaker-b-id"],
};

const audio = await fishAudio.textToSpeech.convert(request, "s3-pro");
```

#### Word timestamps

`convertWithTimestamps` returns the audio together with the time each word is spoken, for captions, highlighting words during playback, or editing on a timeline. It takes the same arguments as `convert` and calls [`POST /v1/tts/stream/with-timestamp`](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech-stream-with-timestamps).

```typescript
const result = await fishAudio.textToSpeech.convertWithTimestamps({ text: "Hello! Welcome to Fish Audio." });
// result.audio is the whole MP3 file as a Uint8Array; new Blob([result.audio]) works.
for (const segment of result.segments) {
    console.log(`${segment.start.toFixed(2)}-${segment.end.toFixed(2)}  ${segment.text}`);
}
if (result.duration !== null) {
    console.log(`${result.duration.toFixed(2)} seconds`);
}
```

- `start` and `end` are seconds from the start of `result.audio`, also for long text that is generated in several chunks.
- A segment is usually one word without punctuation; text without spaces, such as Chinese, comes one character per segment. When the API cannot time the text (only a sound tag such as `[sigh]`), the audio is complete but `segments` is `[]` and `duration` is `null`.

To use audio and timings while they arrive, call `streamWithTimestamps` and iterate the stream. Each event carries the next piece of audio in `event.audio`, which can be empty, and `stream.segments` holds the timings received so far:

```typescript
const stream = await fishAudio.textToSpeech.streamWithTimestamps({ text: "A long passage...", format: "opus" });
for await (const event of stream) {
    // play or save event.audio here
    const latest = stream.segments.at(-1);
    if (latest) console.log(`timed up to ${latest.end.toFixed(2)} s: ${latest.text}`);
}
```

- Read `stream.segments` again after each event instead of keeping an earlier copy: later events can still correct the last entries. An event is yours to change; that does not change `stream.segments`.
- Leaving the loop (`break`, an error), `stream.close()` or the call's `abortSignal` closes the connection; no more events arrive after it, also none already received. It works in Node.js and in browsers.
- `stream.collect()` returns the same result as `convertWithTimestamps`; call it instead of iterating, not after. Called after iterating has started, it throws and leaves the stream open, so close it. A stream closed or aborted before its end never gives a result from `collect()`: it throws.
- Errors after the response headers carry them in `rawResponse`, and the trace id in `traceId`. A `TTSStreamError` tells by its `kind` what happened: `"server_error"` (the API reported an error inside the stream), `"malformed_event"` (an event the SDK cannot read), `"incomplete"` (the stream stopped in the middle of an event) or `"closed"` (`collect()` on a stream closed before its end). A lost connection throws `APIConnectionError`; your `abortSignal` throws its reason. A success answer that is not an event stream throws an `APIError` with its `statusCode`, `traceId` and `rawResponse`; its body is not read. A wrong use of the stream (`next()` during `collect()`, `collect()` twice or after iterating) throws a `FishAudioError` with `rawResponse` too.
- Both calls are sent again, as `convert()` is, after 408, 429 and 5xx, but not after a lost connection or a timeout before a status arrives. A resend after the synthesis began can be billed again; pass `maxRetries: 0` to send once. The SDK does not follow redirects, so a redirect never sends the request again: it throws an `APIError` with the status. The timeout ends with the response headers.

#### WebSocket

The TTS websocket provides real-time streaming.

```typescript
import { FishAudioClient, FishAudioError, RealtimeEvents } from "fish-audio";
import { writeFile } from "fs/promises";
import path from "path";

// Simple async generator that yields text chunks to speak
async function* makeTextStream() {
    const chunks = [
        "Hello from Fish Audio! ",
        "This is a realtime text-to-speech test. ",
        "We are streaming multiple chunks over WebSocket.",
    ];
    for (const chunk of chunks) {
        yield chunk;
        await new Promise((r) => setTimeout(r, 200));
    }
}

const client = new FishAudioClient();

// For realtime, set text to "" and stream the content via textStream instead
const request = {
    text: "",
    reference_id: "your_model_id"
};

// Defaults to backend: "s3-pro"
const connection = await client.textToSpeech.convertRealtime(request, makeTextStream());

// Collect audio and write to a file when the stream ends
const chunks: Buffer[] = [];
connection.on(RealtimeEvents.OPEN, () => console.log("WebSocket opened"));
connection.on(RealtimeEvents.AUDIO_CHUNK, (audio: Uint8Array) => {
    chunks.push(Buffer.from(audio));
});
let failed = false;
connection.on(RealtimeEvents.ERROR, (err) => {
    failed = true;
    // Log the message and the fields you need: the whole error object can
    // include the response headers (cookies among them), the body and the URL.
    const traceId = err instanceof FishAudioError ? err.traceId : undefined;
    console.error("WebSocket error:", err.message, traceId ? `(trace id ${traceId})` : "");
});
connection.on(RealtimeEvents.CLOSE, async () => {
    if (failed) {
        process.exitCode = 1;
        return;
    }
    const outPath = path.resolve(process.cwd(), "out.mp3");
    await writeFile(outPath, Buffer.concat(chunks));
    console.log("Saved to", outPath);
});
```

`CLOSE` marks the end of a stream. When the server fails a stream, `textStream` throws, or the connection closes during it, `ERROR` is emitted before `CLOSE`, so always attach an `ERROR` listener: like any Node.js `"error"` event, one with no listener is thrown. Nothing of a stream is emitted after its `CLOSE`, or after you call `connection.close()`. When a stream ends before its async `textStream` has finished or thrown, or you call `connection.close()`, the SDK calls `return()` on the iterator at once and does not wait for it. An async generator, a Node.js `Readable` or a web `ReadableStream` that is waiting for data cannot be interrupted this way: it stops only after that read settles, and the item it then gives is dropped.

The error `ERROR` carries:

- The class for the HTTP status, such as `UnauthorizedError` for 401 or `ServerError` for 5xx (see [Errors](#errors)), when the server refuses the connection, as for realtime speech to text. The message starts with the API's reason, such as `HTTP 401: Invalid Token`. A refusal is the stream's only `ERROR`: if the connection is lost while its body is still arriving, the message has the status phrase in place of the reason (`HTTP 401: Unauthorized`) and `body` holds what arrived. If you abort while it is arriving, the abort is reported instead.
- `RealtimeTTSError` when the stream fails after the connection was made: the server sent an error (its `error` message, such as `Reference not found`, or `finish` with reason `error`), or the connection closed before the stream finished (`closeCode`; 1006 means the connection was lost, by whichever side). Its `rawResponse` is the response the server sent to the handshake, and `traceId` the trace id in it.
- `RealtimeTTSError` with the message `The realtime connection timed out: it did not open within 30 s.` when nothing answers in time, for example behind a proxy that accepts the connection and stays silent. Pass `{ timeoutInSeconds: 10 }` as the fourth argument for another limit. It covers opening the connection only, not the stream, and counts from the call: when your API key or header functions have not answered by then, `await convertRealtime()` itself rejects with this error, since there is no connection yet to emit it on.
- Any other error as it is, not wrapped: the socket's own error when the connection cannot be made (`code` such as `ECONNREFUSED`), the decoder's error for a message that cannot be decoded, your text source's own error when `textStream` throws, and an error from encoding the start request.

After a stream that the server finished, the connection stays open: you can send another `StartEvent` on it, or call `connection.close()` when you no longer need it. After a stream that failed, the SDK closes the connection; call `convertRealtime()` again for the next one. The protocol has no stream id, so the SDK cannot tell a message of one stream that arrives late from a message of the next; messages that arrive while no stream is running are dropped.

#### Stopping synthesis: when the listener hangs up

Pass an `AbortSignal` as `abortSignal` in the options, the fourth argument here; `speechToText.convertRealtime()` and the HTTP methods take it in their own options argument. When it aborts, the SDK drops the connection at once and emits no more audio of the stream; the server sees the connection end. The stream then ends with `ERROR`, carrying the signal's reason (an `AbortError` unless you pass your own; a reason that is not an `Error` is wrapped, with the reason as `cause`), then `CLOSE`, on a later turn of the event loop, so listeners you attach right after `await convertRealtime()` receive them. If it aborts before `convertRealtime()` has returned, while your API key or header functions are still being awaited, or if it was aborted already, `convertRealtime()` rejects with that reason and nothing is sent. A connection waiting between streams is closed without events.

```typescript
import { FishAudioClient, RealtimeEvents } from "fish-audio";

const fishAudio = new FishAudioClient();
const controller = new AbortController(); // abort it when the caller hangs up or the page closes

const connection = await fishAudio.textToSpeech.convertRealtime(
    { text: "" },
    ["Here is a long answer. The listener will not hear all of it."],
    "s3-pro",
    { abortSignal: controller.signal },
);
connection.on(RealtimeEvents.AUDIO_CHUNK, () => controller.abort()); // here: stop after the first chunk
connection.on(RealtimeEvents.ERROR, (err) => {
    if (!controller.signal.aborted) console.error("WebSocket error:", err.message);
});
connection.on(RealtimeEvents.CLOSE, () => console.log("Synthesis stopped"));
```

#### Voice agents: when the reply pauses

The server collects text until it has about 50 characters, and it keeps the last sentence it received until more text, a flush or the end of the text arrives. When your text stream pauses, for example while an LLM runs a tool after "One moment.", that sentence would wait in silence.

By default (`autoFlush`), the SDK sends one flush when the text stream pauses for 300 ms after text that ends a sentence, so the server speaks it now. It flushes only at the end of a sentence, not after a digit and a period such as "3."; an abbreviation such as "Dr." just before a pause counts as an end. Turn it off with `{ autoFlush: false }` as the fourth argument.

When a line before a pause does not end with punctuation, put `new FlushEvent()` in the text stream yourself, at the place where the server should speak what it has:

```typescript
import { FishAudioClient, FlushEvent } from "fish-audio";

// Stands in for your tool call, which takes a while
async function lookUpFlight() {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return { time: "9:40" };
}

async function* reply() {
    yield "Let me check that for you";
    yield new FlushEvent(); // spoken now, not after the tool call
    const flight = await lookUpFlight(); // your tool call
    yield `Your flight leaves at ${flight.time}.`;
}

const connection = await client.textToSpeech.convertRealtime(request, reply());
// Without automatic flushes: convertRealtime(request, reply(), "s3-pro", { autoFlush: false })
```

### Speech to Text (ASR)

```typescript
import { FishAudioClient } from "fish-audio";
import { readFile } from "node:fs/promises";

const fishAudio = new FishAudioClient();

const audioFile = new File([await readFile("/path/to/your/audio/file.mp3")], "file.mp3");

try {
    const result = await fishAudio.speechToText.convert({
        audio: audioFile,
    });

    console.log("Transcription:", result.text);
    console.log("Duration (s):", result.duration);
    console.log("Segments:", result.segments);
} catch (err) {
    console.error("STT request failed:", err);
}
```

`result.segments` has the word timings. It can be empty when the API has no timings for a recording. Pass `ignore_timestamps: true` to leave the timings out.

Unless a `model` header is configured, `convert` runs on the API's default model, `transcribe-1`. `transcribe-1` is deprecated and retires on 2026-12-31; requests it serves are then served by `transcribe-2-pro`. A request that names `transcribe-1` emits a Node.js `DeprecationWarning`, and so does a request that sends no model, because it runs on the API's default model, which is `transcribe-1` until that date; each notice comes once. To silence the second one, pass any model, as the argument or as a `model` header. A model added outside the SDK, such as by a wrapper around the global `fetch` or by a proxy, is not seen, so that request still gets the notice. Pass `model` to choose another one, such as the recommended `transcribe-2-pro`; it takes precedence over a `model` header:

```typescript
const result = await fishAudio.speechToText.convert({
    audio: audioFile,
    model: "transcribe-2-pro",
});
```

#### Pro-model options

`transcribe-2-pro` marks speakers (`<|speaker:0|>`) and sound cues (`[laughter]`) in `text` by default. For a plain transcript, turn both off:

```typescript
const { text } = await fishAudio.speechToText.convert({
    audio: audioFile,
    model: "transcribe-2-pro",
    diarize: false,
    tag_audio_events: false,
});
```

The Pro models (`transcribe-1-pro`, `transcribe-2-pro`) also take `diarize: "auto"` (the default) or `true`, the speaker-count hints `num_speakers`, `min_speakers` and `max_speakers`, and, on `transcribe-2-pro` only, `text_format` (`"written"` or `"spoken"`), `verbatim` and `keyterms` (up to 128 terms to spell as listed). Other models ignore these fields. The API checks the values and answers an invalid one with a 400 that names the field. The result has `speaker_turns`, who spoke when, unless you set `ignore_timestamps: true` or `diarize: false`:

```typescript
const result = await fishAudio.speechToText.convert({
    audio: audioFile,
    model: "transcribe-2-pro",
    num_speakers: 2,
});

for (const turn of result.speaker_turns ?? []) {
    console.log(`[${turn.start.toFixed(2)}s] ${turn.speaker}: ${turn.text}`);
}
```

#### Realtime

`convertRealtime` streams live audio over a WebSocket and returns the transcript turn by turn, with `transcribe-stream-2` (the default) or `transcribe-stream-1`. Send 16-bit little-endian mono PCM in chunks of 20–40 ms as you capture it. The returned stream is an async iterable of events; narrow them by `type`.

```typescript
import { FishAudioClient } from "fish-audio";
import { createReadStream } from "fs";

const fishAudio = new FishAudioClient();

// Raw 16-bit mono PCM at 16 kHz, 40 ms (1280 bytes) per chunk.
// From a file this sends faster than real time; a microphone yields chunks as it captures them.
async function* audioChunks() {
    yield* createReadStream("speech.pcm", { highWaterMark: 1280 });
}

// diarize: false gives plain text. By default the text starts with a speaker tag: "<|speaker:0|> Hello."
// With tags on, a turn in which someone cuts in can hold several.
const stream = fishAudio.speechToText.convertRealtime(
    { model: "transcribe-stream-2", sample_rate: 16000, drafts: true, diarize: false },
    audioChunks(),
);

for await (const event of stream) {
    if (event.type === "draft") {
        console.log("...", event.text); // live text of the open turn, not final
    } else if (event.type === "committed") {
        // final transcript of the turn; degraded: the final pass failed and this is the last draft
        console.log(event.degraded ? `${event.text} (last draft)` : event.text);
    } else if (event.type === "error") {
        console.warn(`${event.error_type}: ${event.message}`); // recoverable: log it and keep reading
    }
}
```

`transcribe-stream-2` is the SDK's default since 0.9.0. The examples name it anyway, so that code copied from them gets the same model everywhere: the API serves a connection that names no model with `transcribe-stream-1`, and SDK versions before 0.9.0 send `transcribe-stream-1` by default. Pass `model: "transcribe-stream-1"` for the earlier model. `transcribe-stream-2` also takes `text_format`, the style for numbers, amounts and times: `"written"` (the default, "$25 at 3:30 PM") or `"spoken"` ("twenty-five dollars at three thirty PM"). `transcribe-stream-1` refuses `text_format`.

More options are `transcribe-stream-2` only:

- `primary_speaker: true` transcribes the person speaking to your agent and leaves out other voices in the background. `transcribe-stream-1` refuses it.
- `verbatim: false` leaves out fillers ("um", "uh"), stutters, accidental repetitions and short false starts; the default `true` keeps them, and numbers still follow `text_format`. Set it when the session starts; changing it during the session with `configure()` has no effect on the output and may be rejected. `transcribe-stream-1` refuses it.
- `diarization_mode: "pro"` separates several speakers better than `"standard"`, the default, only while `diarize` is on (the default; the example above turns it off). It is an add-on of $0.06 per session hour, billed per second from when it is on to the end of the session, even if you switch back to `"standard"` or turn `diarize` off. `transcribe-stream-1` refuses it.
- `language_hints: ["en"]` names the language you expect, so accented speech is transcribed in the right language. The server currently takes one language code; more than one, or a code it does not support, ends the session with an `invalid_config` error. `transcribe-stream-1` ignores it without an error. Mid-session, `stream.configure({ language_hints: ["ja"] })` changes it for the turns that open afterwards and `language_hints: []` clears it; there an invalid hint does not end the session: the `configured` event has `ok: false` and the previous hint stays. `configured.config.language_hints` shows the hint in effect (`"ja-JP"` comes back as `"ja"`).

An option you leave out is not sent. `session_started` shows the settings in effect, and its `config.model` is the model serving the session: the API serves a model name it does not know with `transcribe-stream-1`, without an error. The first time that happens for a name, the SDK emits a Node.js warning (code `FISH_AUDIO_OTHER_MODEL_SERVED`) that names both; read `config.model` to check each session.

<!-- example: skip replaces the call of the example above and uses its audioChunks() -->
```typescript
const stream = fishAudio.speechToText.convertRealtime(
    { model: "transcribe-stream-2", text_format: "spoken", primary_speaker: true, language_hints: ["en"] },
    audioChunks(),
);

for await (const event of stream) {
    if (event.type === "session_started") {
        console.log(event.config.model); // the model serving this session
        console.log(event.config.language_hints); // [ 'en' ]
    } else if (event.type === "committed") {
        console.log(event.text);
    }
}
```

The session ends with a `session_done` event once the audio source is exhausted. If the connection closes before `session_done`, the loop throws `RealtimeSTTError` after the events that did arrive. Leaving the loop early, or calling `stream.close()`, closes the connection and ends the loop without an error, keeping only what arrived before. So a loop that you did not stop yourself and that ends without an error has the whole transcript.

When the session ends for any reason, the stream calls `return()` on the audio source's iterator and does not wait for it, so `close()` never hangs on the source. An async generator that is suspended on a read cannot be interrupted this way: its `return()` only runs after that read settles. If your source can block, such as a microphone, give it an `AbortSignal` and abort it when you are done with the session:

<!-- example: skip needs your own microphone capture code -->
```typescript
async function* microphone(signal: AbortSignal) {
    const recorder = openRecorder(); // your own capture code
    try {
        while (!signal.aborted) {
            let stop!: () => void;
            const aborted = new Promise<undefined>((resolve) => {
                stop = () => resolve(undefined);
            });
            signal.addEventListener("abort", stop, { once: true });
            let chunk: Uint8Array | undefined;
            try {
                // read() resolves with the next 20–40 ms of PCM.
                chunk = await Promise.race([recorder.read(), aborted]);
            } finally {
                signal.removeEventListener("abort", stop);
            }
            if (chunk === undefined) {
                break; // aborted while waiting for audio
            }
            yield chunk;
        }
    } finally {
        recorder.close(); // releases the device, and a read that is still pending
    }
}

const controller = new AbortController();
const stream = fishAudio.speechToText.convertRealtime(
    { model: "transcribe-stream-2", diarize: false },
    microphone(controller.signal),
);
try {
    for await (const event of stream) {
        if (event.type === "committed") console.log(event.text);
    }
} finally {
    controller.abort(); // stops the microphone, however the loop ended
}
```

Racing the read only stops the generator from waiting; it is `recorder.close()` in the `finally` block that stops the capture, so release your device there. `controller.abort()` on its own ends the audio: the session then finishes with `session_done`, as it does when the source is exhausted.

The stream also sends control messages while the session runs:

<!-- example: skip uses the stream of the microphone example above -->
```typescript
await stream.finalize(); // commit the open turn now (push-to-talk, with turn_detection: "manual")
await stream.agentSpeaking(true); // voice agents: your agent started speaking
await stream.addContext([{ role: "assistant", text: "Which day works for you?" }]);
await stream.configure({ turn_detection: { mode: "vad", silence_timeout_ms: 900 } });
await stream.keepalive(); // a session closes after 30 seconds without any client message
```

Errors are thrown from the loop:

- `RealtimeSTTError` when the connection does not open in time (`timeoutInSeconds`, 30 s by default), the server ends the session or the connection is lost. It carries `errorType` (such as `unsupported_audio`), `statusCode`, `requestId` and the WebSocket `closeCode`.
- The class for the HTTP status, such as `UnauthorizedError` for 401 or `RateLimitError` for 429 (see [Errors](#errors)), when the connection is refused.
- The audio source's own error when the audio source throws.

An error the session survives arrives as an `error` event with `recoverable: true` instead.

`timeoutInSeconds` covers opening the connection only. To put a time limit on the whole session, pass an `abortSignal`; when it fires, the loop throws the signal's reason (for `AbortSignal.timeout()`, a `DOMException` named `TimeoutError`):

<!-- example: skip uses audioChunks() of the first realtime example -->
```typescript
const stream = fishAudio.speechToText.convertRealtime({ model: "transcribe-stream-2", diarize: false }, audioChunks(), {
    abortSignal: AbortSignal.timeout(60_000), // the whole session, in milliseconds
});
```

`convertRealtime` runs in Node.js only, like the TTS WebSocket: browsers cannot set the `Authorization` header on a WebSocket.

[Learn more](https://docs.fish.audio/features/speech-to-text/realtime)

### Voices

#### Clone a Voice
```typescript
import { FishAudioClient } from "fish-audio";
import { readFile } from "node:fs/promises";

const fishAudio = new FishAudioClient();

const title = "cloned-voice-name";
const audioFile = new File([await readFile("/path/to/your/audio/file.mp3")], "file.mp3");
const coverImageFile = new File([await readFile("/path/to/your/cover/image.png")], "image.png");

try {
    const response = await fishAudio.voices.ivc.create({
        title: title,
        voices: [audioFile],
        cover_image: coverImageFile,
    });

    console.log("Voice created:", {
        id: response._id,
        title: response.title,
        state: response.state,
    });
} catch (err) {
    console.error("Create voice request failed:", err);
}
```

#### List models

`search()` returns one page; `page_number` (from 1) picks which. Request the next while `has_more` is `true`. Read `total` as a count only when `total_is_exact` is `true`: when you browse the public voice library, it is a paging hint that stops at about 1,000.

```typescript
const page = await fishAudio.voices.search({ self: true, page_size: 20 });
for (const voice of page.items) {
    console.log(voice._id, voice.title);
}
if (page.total_is_exact) {
    console.log(`${page.total} voices`);
}
```

#### Get a model info by id

```typescript
fishAudio.voices.get("your_model_id")
```

#### Update a model

<!-- example: skip changes the voice you name -->
```typescript
fishAudio.voices.update("your_model_id", { title: "new_title" })
```

#### Delete a model

<!-- example: skip deletes the voice you name -->
```typescript
fishAudio.voices.delete("your_model_id")
```

### User

#### Get User API Credits

```typescript
fishAudio.user.get_api_credit()
```

#### Get User Package
```typescript
fishAudio.user.get_package()
```

#### Get Billing Usage

Daily usage and cost of the whole team, across all API keys. Needs a key with the `billing:read` scope, or a Classic key of a team owner, admin or billing member. Amounts are exact decimal strings in USD dollars, `null` when there is no data.

```typescript
const usage = await fishAudio.user.getBillingUsage(); // 30 UTC days up to today
console.log(usage.summary.cost_usd);
```

### Agents

`fishAudio.agents` creates and runs [voice agents](https://docs.fish.audio/agents/overview). Use it on your server: it needs your API key.

| What you want to do | `fishAudio.agents` |
| --- | --- |
| Create, rename, copy or delete an agent | `create`, `update`, `clone`, `delete`; `templates` to start from a ready one |
| Change its prompt, voice, model or other settings | `config.update` (the draft), `llmModels.list`, `backgroundSounds`, `disclosureClips` |
| Put the draft live, see what is live, go back | `publish`, `versions`, `deployments.list` |
| Give it documents to answer from | `knowledge.sources`, `knowledge.folders` |
| Give it a web page to answer from, read again on demand or daily or weekly | `knowledge.sources.createFromUrl({ url, refresh_frequency })`, `knowledge.sources.refresh` |
| Set how long its conversations are kept | `dataRetention.get`, `dataRetention.update(agentId, { hours })` (`0` deletes after each call, `null` follows the team default) |
| Let it call your server or another service | `tools`, `integrations` |
| Test it | `tests`, `tests.batches`, `tests.runs`, `tests.folders`, `tests.settings`, `tests.tools` |
| Let a user talk to it in the browser | `sessions.create` |
| Read conversations and recordings, listen in, hang up | `sessions.list`, `sessions.get`, `sessions.getRecording`, `sessions.listen`, `sessions.end` |
| Delete 1 to 100 sessions and get the outcome for each ID | `sessions.delete({ session_ids })` |
| Call a phone number, or be called | `calls.create`, `phoneNumbers`, `whatsappAccounts` |
| Run an outbound campaign and manage its contacts (Beta) | `campaigns`, `campaigns.contacts` |
| Sort a campaign's answered calls by what came of them (Beta) | `outcomes` of `campaigns.create` and `campaigns.update`; to change them, [send them back with their ids](#sort-a-campaigns-calls-by-outcome) |
| See what a campaign's calls reached and what came of its contacts (Beta) | `campaigns.getReport(campaignId)` |
| Sort earlier calls again after the outcomes changed, charged per call (Beta) | `campaigns.rejudgeOutcomes(campaignId)` returns what was charged; before it, `outcomes.outdated` of the report says how many calls and what it costs |
| Get a campaign's contacts as a CSV string, all or by status or outcome (Beta) | `campaigns.export(campaignId)`, `campaigns.export(campaignId, { outcome: outcomeId })` |
| Manage a workspace's do-not-call list | `doNotCall.list`, `doNotCall.add`, `doNotCall.remove` by number, `doNotCall.delete` by entry ID |

What the docs call a conversation is a `session` here. `sessions.create` returns the token that the browser SDK takes.

#### A first agent

The shortest path from nothing to a conversation: an agent, live, and a session a browser can join.

<!-- example: skip creates an agent, which stays when it stops halfway -->
```typescript
import { FishAudioClient } from "fish-audio";

const { agents } = new FishAudioClient();

const { agent_id } = await agents.create({
    name: "Hello agent",
    config: { prompt: { system_prompt: "You are a friendly assistant. Be brief." } },
});
await agents.publish(agent_id); // only a published agent takes conversations

const session = await agents.sessions.create({ agent_id });
const forBrowser = JSON.stringify(session); // give this to the browser SDK to join
```

Printing a response in Node shows its credentials (a session's `token`, a signed URL, a new signing secret, the values of stored or received headers) as `**********`, with header names kept, so they stay out of what you log; reading the field or `JSON.stringify` gives the value. A browser's console, `console.dir` and loggers that read the fields themselves still show it. A credential placed in a URL's query (a tool's `url`, a custom LLM's `base_url`) is printed with the URL, and a tool test's `response_body` is printed as received.

When the conversation is over, end the session and delete the agent. A session ended before anyone joined is cancelled.

<!-- example: skip needs the session and agent from the block above -->
```typescript
await agents.sessions.end(session.session_id);
await agents.delete(agent_id);
```

#### The life of an agent

Changes to its `config` go to a draft. `publish` puts the draft live, and only a published agent takes conversations. This script tests the draft, publishes it, changes it, goes back, and deletes everything. If it stops halfway, what it made stays. Test runs are billed.

<!-- example: skip creates an agent and other resources, which stay when it stops halfway -->
```typescript
import { ConflictError, FishAudioClient } from "fish-audio";

const { agents } = new FishAudioClient();

// What it knows, and what it can do.
const source = await agents.knowledge.sources.create({
    source: new File(["We are open Monday to Friday, 9:00 to 17:00."], "hours.md"),
});
const tool = await agents.tools.create({
    name: "lookup_order",
    description: "Look up the delivery status of an order by its number.",
    method: "POST",
    url: "https://example.com/orders/lookup", // your server
    parameters: {
        type: "object",
        properties: {
            order_number: { type: "string", description: "The order number" },
        },
        required: ["order_number"],
    },
    body_template: '{"order_number": "{{order_number}}"}',
});
const { agent_id } = await agents.create({
    name: "Order support",
    config: {
        prompt: {
            system_prompt: "You are the support agent of Acme. Keep answers short.",
            first_message_mode: "fixed",
            first_message: "Hi, this is Acme. How can I help?",
        },
        knowledge_base: {
            enabled: true,
            knowledge_source_ids: [source.knowledge_source_id],
        },
        tools: { enabled: true, tool_ids: [tool.tool_id] },
    },
});

// A test is a conversation and what the next reply must do.
const test = await agents.tests.create({
    name: "Knows the opening hours",
    conversation: [{ role: "user", text: "Are you open on Sunday?" }],
    expectation: "Says that the shop is closed on Sunday.",
    agent_ids: [agent_id],
});

async function testAndPublish(version_title: string) {
    const { batch_id } = await agents.tests.batches.create(agent_id, { all: true });
    // Returns when every run has finished. A failed test does not throw:
    // check the counts.
    const batch = await agents.tests.batches.wait(agent_id, batch_id);
    if (batch.run_count === 0 || batch.passed !== batch.run_count) {
        throw new Error(`Not published: ${batch.passed} of ${batch.run_count} passed.`);
    }
    // Publish the draft that was tested. If someone saved another since,
    // the API refuses.
    try {
        return await agents.publish(agent_id, {
            version_title,
            expected_config_hash: batch.runs[0]?.config_hash,
        });
    } catch (error) {
        if (error instanceof ConflictError && error.reason === "draft_changed") {
            throw new Error("Not published: the draft changed during the tests.");
        }
        throw error;
    }
}

const first = await testAndPublish("First version");

// Send only what changes. A list, such as tool_ids, is replaced as a whole.
await agents.config.update(agent_id, {
    prompt: { system_prompt: "You are the support agent of Acme. Be warm and brief." },
});
await testAndPublish("Warmer");

// Go back. New conversations use the first version at once; the draft stays as it is.
await agents.versions.rollback(agent_id, first.version_number);

// Read what is live. `config.get` is the draft.
for await (const { is_live, version_number } of agents.versions.list(agent_id)) {
    if (is_live) {
        const live = await agents.versions.get(agent_id, version_number);
        const { system_prompt } = live.config.prompt;
        console.log(`Version ${version_number} is live:`, system_prompt);
    }
}

// Clean up, in this order: a tool cannot be deleted while an agent uses it.
// Leave this out to keep the agent: the examples below need its id.
console.log(`FISH_AGENT_ID=${agent_id}`);
await agents.tests.delete(test.test_id);
await agents.delete(agent_id);
await agents.tools.delete(tool.tool_id);
await agents.knowledge.sources.delete(source.knowledge_source_id);
```

Deleting an agent does not delete its conversations or test runs.

#### Let a user talk to it

Make one session per conversation in a route of your server, and return it to the browser as it is. Conversations are billed to you, so check who is asking first.

<!-- example: skip needs a web server -->
```typescript
// app/api/voice-session/route.ts (Next.js)
import { FishAudioClient } from "fish-audio";
import { getUser } from "@/lib/auth"; // your sign-in check

const fishAudio = new FishAudioClient();

export async function POST(request: Request) {
    const user = await getUser(request);
    if (!user) {
        return Response.json({ error: "Sign in first" }, { status: 401 });
    }
    const session = await fishAudio.agents.sessions.create({
        agent_id: process.env.FISH_AGENT_ID!,
        end_user_id: user.id, // your own id, to find this user's conversations later
    });
    return Response.json(session);
}
```

In the browser, the [web SDK](https://docs.fish.audio/agents/deploy/web-sdk) joins with it:

<!-- example: skip needs a browser and a microphone -->
```typescript
import { AgentSession } from "@fishaudio/agent-client";

// Call it from a click: the browser then asks for the microphone.
async function startCall() {
    const response = await fetch("/api/voice-session", { method: "POST" });
    if (!response.ok) {
        throw new Error(`No session: HTTP ${response.status}`);
    }
    return AgentSession.start({ sessionToken: await response.json() });
}
```

#### Read conversations and recordings

Loop over a list to get every item; the SDK requests the next page when the loop reaches it. `await` the same call for one page, with `items`, `has_more` and `next_cursor`.

```typescript
import { FishAudioClient } from "fish-audio";

const fishAudio = new FishAudioClient();

// All of this user's conversations, missed ones too.
// `status: "completed"` leaves those out.
const sessions = fishAudio.agents.sessions.list({ end_user_id: "user-42" });
for await (const { session_id, status } of sessions) {
    const session = await fishAudio.agents.sessions.get(session_id);
    const { duration_seconds, analysis } = session;
    console.log(session_id, status, duration_seconds, analysis?.summary);

    for (const item of session.items ?? []) {
        if (item.type === "message") {
            console.log(`  ${item.role}: ${item.content}`);
        }
    }
}
```

A recording has a `status` and a track each for the agent and the user. A track that was saved has a `url`, also when the recording as a whole `failed`:

<!-- example: skip needs a session with a recording -->
```typescript
import { writeFile } from "node:fs/promises";

const sessionId = "sess_..."; // from the list above
const recording = await fishAudio.agents.sessions.getRecording(sessionId);
console.log(recording.status, recording.error_code); // "processing": ask again later
for (const [number, { role, url }] of recording.tracks.entries()) {
    if (url) {
        // the link expires
        const audio = await fetch(url);
        if (!audio.ok) {
            throw new Error(`Download failed: HTTP ${audio.status}`);
        }
        const file = `${sessionId}-${number}-${role}.ogg`;
        await writeFile(file, Buffer.from(await audio.arrayBuffer()));
    }
}
```

For a conversation that was not recorded (`conversation.record_audio` in the agent, or `record_audio` in `sessions.create`), the call throws a `NotFoundError`.

#### Call a phone number

<!-- example: skip rings a real phone -->
```typescript
import { ConflictError, FishAudioClient } from "fish-audio";

const fishAudio = new FishAudioClient();

try {
    const call = await fishAudio.agents.calls.create(
        {
            agent_id: process.env.FISH_AGENT_ID!,
            // from agents.phoneNumbers.list()
            phone_number_id: process.env.FISH_PHONE_NUMBER_ID!,
            to_number: "+14155550123",
        },
        { idempotencyKey: "order-4711-reminder" }, // the same each time this job runs
    );
    console.log(call.session_id); // sessions.get() has the outcome in dial_status
} catch (error) {
    if (error instanceof ConflictError && error.reason === "idempotency_key_conflict") {
        const message =
            "The first request is still being handled. " +
            "Run the job again later, with the same key.";
        throw new Error(message, { cause: error });
    }
    if (error instanceof ConflictError && error.reason === "agent_not_published") {
        const message = "Publish the agent first. Trying again does not help.";
        throw new Error(message, { cause: error });
    }
    throw error;
}
```

**Pass your own `idempotencyKey` when your job may run again.** Without one, the SDK makes a key per call, which covers only its own resends. For 24 hours, the same key with the same body returns the call already placed; with a changed body it is refused (422, `reason` `idempotency_key_reuse`). [All reasons](https://docs.fish.audio/agents/telephony/outbound-calls#errors).

#### Sort a campaign's calls by outcome

Give a campaign `outcomes`, and each call a person answers is sorted into one of them, or into `other`. The campaign returned has the `id` of each outcome.

> **Send outcomes back with their ids.** In `campaigns.update`, `outcomes` is replaced whole. Send each existing outcome back with its `id`: one without an `id` becomes a new outcome, also under the same name, and the contacts already sorted under the old one fall to `other`. Sorting them again is a paid `campaigns.rejudgeOutcomes`. So read the campaign, change what you read, and send all of it. Names must differ within a campaign, funnel steps included and ignoring case.

<!-- example: skip needs a campaign with outcomes, and charges -->
```typescript
import { FishAudioClient } from "fish-audio";

const { campaigns } = new FishAudioClient().agents;
const campaignId = process.env.FISH_CAMPAIGN_ID!;

// Reword one outcome and add another if it is missing. What was read has its ids; the new one has none.
const { outcomes } = await campaigns.get(campaignId);
const steps = outcomes.funnels?.flatMap((funnel) => funnel.steps) ?? [];
const booked = steps.find((step) => step.name === "Booked");
if (!booked) throw new Error('The campaign has no step named "Booked".');
booked.prompt = "The person agreed to a date and a time.";
const others = outcomes.others ?? [];
const added = others.some((other) => other.name === "Wrong number") ? [] : [{ name: "Wrong number" }];
await campaigns.update(campaignId, { outcomes: { ...outcomes, others: [...others, ...added] } });

// Filters take the id of an outcome, not its name.
for await (const contact of campaigns.contacts.list(campaignId, { outcome: booked.id })) {
    console.log(contact.to_number, contact.outcome?.name);
}
const csv = await campaigns.export(campaignId, { funnel_step: booked.id });
console.log(csv);

// The calls sorted before the change keep their outcome. Sort them again, for a charge.
const report = await campaigns.getReport(campaignId);
const { calls, amount_usd } = report.outcomes.outdated;
if (calls > 0 && Number(amount_usd) < 5) {
    const charged = await campaigns.rejudgeOutcomes(campaignId);
    console.log(`Sorting ${charged.calls} calls again for $${charged.amount_usd}`);
}
```

- **Filters take ids.** `outcome` of `campaigns.contacts.list` and `campaigns.export` is the `id` of one of the campaign's outcomes, `other` or `do_not_call`; `funnel_step` is the `id` of a funnel step: the contacts at that step or at a later one of its funnel. A name matches nothing: the result has no contacts, and there is no error.
- **Calls answered before the change that were never sorted are sorted now**, at no charge, as far as their content is still kept. A call that was sorted keeps its outcome until `campaigns.rejudgeOutcomes`.
- **`rejudgeOutcomes` answers before the calls are sorted**, with what it charged. The report still moves while `outcomes_judging` of the campaign is true. 402 `insufficient_credit` when the balance does not cover it, 409 `outcomes_changed` when the outcomes changed while it ran, 503 `billing_maintenance` while billing is under maintenance: nothing is charged then.
- **After a lost connection**, `rejudgeOutcomes` may have started: `outcomes.outdated.calls` of the report is 0 soon after the request was taken. Asked again for the same outcomes, it charges nothing more, and answers 0 calls. For `campaigns.update` with a new outcome, read the campaign before you send it again: the new outcome may be there, with its `id`.
- **Options of `export` go after its filters**: `campaigns.export(campaignId, { outcome: outcomeId }, { timeoutInSeconds: 60 })`. In plain JavaScript, options in the same object as a filter are ignored.

#### Good to know

- **Which writes are sent again:** `voices.ivc.create()`, `voices.update()`, `voices.delete()`, `speechToText.convert()`, `textToSpeech.convert()`, `textToSpeech.streamWithTimestamps()` and `textToSpeech.convertWithTimestamps()` are sent again after 408, 429 and 5xx, but not after a lost connection or a timeout before a status arrives; the API does not recognise a repeat, so a gateway error after the work was done can mean a second voice, transcription or synthesis (set `maxRetries: 0`, on the call or on `new FishAudioClient()`, to send once; see [Errors](#errors)). `fishAudio.agents` never resends a write, except `calls.create` and `campaigns.create`, each with its own key. Node's fetch itself sends any request once more after a 421 (Misdirected Request), but a 421 means the server did not process the request, so the write still takes effect at most once. For other creates, the API does not recognise a repeat (except `agents.create` with an `import_id`, which answers 409 to a repeat). After a `FishAudioTimeoutError` or `APIConnectionError`, look whether it exists before you create it again, with the `list` beside the `create`, such as `agents.tools.list()`.
- **Reads are sent again** after a failed connection, 408, 429 or 5xx (`maxRetries`, 2 by default), but not after a timeout, when the API asks for a wait of more than 60 s (`error.retryAfter`), or when made with a one-time `ek-fish-` token.
- **`timeoutInSeconds` bounds one attempt**, to the last byte of the response: 240 by default, longer for a few slow operations. For the audio stream of `textToSpeech.convert()`, `streamWithTimestamps()` and `convertWithTimestamps()` it ends with the response headers.
- **Options go in the last argument of a call**: `timeoutInSeconds`, `maxRetries`, `abortSignal` or `headers`. Pass the first two to `new FishAudioClient()` for every HTTP call, `textToSpeech.convert()` and `speechToText.convert()` included; an option on the call wins over the client's.
- **Node's fetch stops waiting after 300 s**, whatever `timeoutInSeconds` says: 300 s without response headers, or without more of the body, ends the call with `FishAudioTimeoutError`. This can cut `tools.test` short, which may take up to 330 s. To wait longer, raise Node's limits with the `undici` package: `setGlobalDispatcher(new Agent({ headersTimeout: 600_000, bodyTimeout: 600_000 }))`.
- **`undefined` is left out, `null` is sent** in a JSON body. In a query or an upload, both are left out.
- **Types** are in one namespace: `import type { agents } from "fish-audio"`, then `agents.AgentConfig`. Where the API has a list of values, most types also take any other string, so that new values work; a wrong one in a body is answered with a 422 that names the field (`error.errors`).
- **An endpoint or field your version does not have yet**: `fishAudio.request("GET", "/v1/new/endpoint")`, and `queryParams` and `bodyParams` in the last argument of a call of `fishAudio.agents`, `fishAudio.auth` or `fishAudio.request()` (`additionalBodyParameters`, its name in the ElevenLabs SDK, works there too). The other calls take `additionalBodyParameters` only.

The [Agents guide](https://docs.fish.audio/agents/overview) on docs.fish.audio explains prompts, voices, tools, knowledge and phone numbers, with every option of the API.

### Webhooks

A voice agent sends requests to your server: [webhooks](https://docs.fish.audio/agents/monitor/webhooks) when a call ends or its analysis is ready, a request before an inbound call is answered, and [webhook-tool](https://docs.fish.audio/agents/build/webhook-tools) requests during a call. `fish-audio/webhooks` checks that a request comes from Fish Audio and gives you its content. It needs the signing secret of the endpoint or the tool, not an API key, and runs on Node.js, Bun, Workers and the Next.js edge runtime.

Each kind of request has its own URL and signing secret:

| Request | Where you set its URL | Where its secret comes from | Read it with |
|---|---|---|---|
| Webhooks: `call.ended`, `call.analyzed`, `phone_call.dial_finished`, `call.llm_fallback` | `webhooks.post_call` in the agent's config | You choose it and set it as `secret` next to the URL | `unwrap()` |
| Inbound call: `call.inbound` | `webhooks.conversation_init` in the agent's config | You choose it and set it as `secret` next to the URL | `unwrap()` |
| Webhook tool | `url` of the tool | `client.agents.tools.rotateSigningSecret()` turns signing on and returns the secret, only this once | `verify()` |

A change to the agent's config takes effect when you publish the agent. Without a secret the platform does not sign the request, and both functions refuse it.

All three can share one route. Give the tool a secret of its own. Call `unwrap()` with the other secrets first; if it throws `WebhookSignatureError`, call `verify()` with the tool's secret. Tell a tool request from the others by the secret that matched, not by its body: a tool's body can hold anything. Among the others, `kind` tells a webhook from an inbound call.

In a Next.js route handler:

<!-- example: skip needs a request from the platform -->
```typescript
// app/fish/webhooks/route.ts
import { isKnownEvent, unwrap, WebhookSignatureError } from "fish-audio/webhooks";

export async function POST(req: Request) {
    try {
        // The raw body: the signature cannot be checked on `await req.json()`.
        const event = await unwrap(await req.arrayBuffer(), req.headers, {
            secret: process.env.FISH_WEBHOOK_SECRET!,
        });
        if (!isKnownEvent(event)) {
            // An event newer than this SDK. Its payload is untyped and can hold
            // a caller's messages: log its name only.
            console.log("not handled:", event.kind);
            return new Response(null, { status: 204 });
        }
        // After isKnownEvent(), checking kind narrows payload to its event's type.
        switch (event.kind) {
            case "call.ended": {
                const { session, ended_reason } = event.payload;
                console.log(session.session_id, ended_reason);
                break;
            }
            case "call.analyzed": {
                const { session, analysis } = event.payload;
                console.log(session.session_id, analysis.summary);
                break;
            }
        }
        return new Response(null, { status: 204 });
    } catch (error) {
        if (error instanceof WebhookSignatureError) {
            return new Response(null, { status: 401 });
        }
        throw error;
    }
}
```

In Express 5, with `express.raw()` on these routes and before any `express.json()`:

<!-- example: skip needs a web framework and a request from the platform -->
```typescript
import express from "express";
import {
    isKnownEvent,
    unwrap,
    verify,
    WebhookSignatureError,
    type InboundCallResponse,
} from "fish-audio/webhooks";

const customers: Record<string, string> = { "+15551234567": "Ada" }; // your database

const app = express();
// req.body is the raw body. A long call's transcript is over the 100 KB default.
app.use("/fish", express.raw({ type: () => true, limit: "10mb" }));

app.post("/fish/inbound", async (req, res) => {
    const secret = process.env.FISH_INBOUND_SECRET!;
    const event = await unwrap(req.body, req.headers, { secret });
    if (!isKnownEvent(event) || event.kind !== "call.inbound") {
        res.json({});
        return;
    }
    const caller = event.payload.call.caller_number;
    const customer = customers[caller];
    const answer: InboundCallResponse = customer
        ? {
              dynamic_variables: { customer_name: customer },
              overrides: { prompt: { first_message: `Welcome back, ${customer}.` } },
              end_user_id: caller,
          }
        : {};
    res.json(answer);
});

app.post("/fish/tools/lookup-order", async (req, res) => {
    const secret = process.env.FISH_TOOL_SECRET!;
    const args = await verify(req.body, req.headers, { secret });
    res.json({ order: args.order_number, status: "shipped" });
});

const onError: express.ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof WebhookSignatureError) res.sendStatus(401);
    else next(error);
};
app.use("/fish", onError);

app.listen(3000);
```

- `unwrap()` returns an event: `kind` is its name, `payload.event`, and `payload` the body as it was sent. `isKnownEvent(event)` is true for `call.ended`, `call.analyzed`, `phone_call.dial_finished`, `call.llm_fallback` and `call.inbound`; after it, checking `kind` narrows `payload` to `CallEndedEvent`, `CallAnalyzedEvent`, `PhoneCallDialFinishedEvent`, `CallLlmFallbackEvent` or `CallInboundEvent`, which `fish-audio/webhooks` also exports. An event that is newer than your SDK version arrives too, with an untyped `payload`. Answer 2xx to events you do not handle.
- `verify()` returns the body of a webhook-tool request: the parsed JSON, `null` when it is empty, or the text when its content type is not JSON. A request without a content type is read as JSON. The signature covers the body only. Do not rely on a value in the URL of a tool, and prefer POST to GET.
- `WebhookSignatureError` means that the request is not proven to come from Fish Audio, or is older than 5 minutes. `WebhookPayloadError` means that the signature is right and the body is not what the function reads. Both are a `WebhookError`.

**Delivery.** Store a webhook, answer 2xx within 10 seconds and do slow work afterwards. After a timeout, a failed connection, 408, 429 or 5xx, the platform sends it again, up to 6 times in about 18 hours. Any other answer, 401 included, ends the delivery, and so does a host name that does not resolve. Each attempt is signed again with its own time, so a late one passes the 5-minute check. The same webhook can arrive more than once: store `payload.event_id` and skip the ones you have seen. The `X-Fish-Webhook-Id` header has the same id, but the signature does not cover headers.

A caller is waiting during `call.inbound`: the platform waits 5 seconds (`timeout_seconds` in the config, at most 8) and then connects the call without your answer. With `variables.on_missing` set to `reject` in the agent's config, a placeholder left with no value and no default refuses the call instead, so give those placeholders a default. It tries once more, at once, after a failed connection or an answer that is not 2xx, but not after a timeout. This request has no `event_id`.

The answer can set `dynamic_variables`, `overrides` (the agent's config for this call, in the shape of `overrides` in `sessions.create`), `end_user_id`, `metadata` and `llm_extra_body`. A part that is not valid is left out and the call still connects: `init_webhook_ignored` of the session (`sessions.get`) lists each one with the reason.

**Rotating a secret.**

1. Get the new secret. For webhooks and inbound calls, you choose it. For a tool, `rotateSigningSecret()` returns it; for 24 hours (`previous_secret_expires_in_seconds`) the platform signs new tool requests with both secrets, so the old one keeps working meanwhile.
2. Let your server accept both: `{ secret: [newSecret, oldSecret] }`.
3. For webhooks and inbound calls, set the new secret in the agent's config and publish the agent. To have the platform sign with both for a while, set `keep_previous_secret_for_seconds` (counted from the config update).
4. Keep accepting both for two days after the change. A call that started before it keeps signing with the old secret only, for its tool requests and for its webhooks with all their retries.
5. Then accept only the new one: `{ secret: newSecret }`. One exception has no time limit: when you run the analysis of a call from before the change again, its `call.analyzed` is signed with the old secret. Keep `{ secret: [newSecret, oldSecret] }` while you may still do that, or that delivery fails. Rolling the agent back to a version from before the change also brings back its old webhook and inbound secrets: accept both again before you roll back.

### Errors

An HTTP request the API refuses throws a subclass of `APIError` for its status, with the API's reason as the message (`HTTP 404: Model not found`) and `statusCode`, `body` and `rawResponse`:

| Status | Class |
|---|---|
| 400 | `BadRequestError` |
| 401 | `UnauthorizedError` |
| 402 | `PaymentRequiredError` |
| 403 | `ForbiddenError` |
| 404 | `NotFoundError` |
| 409 | `ConflictError` |
| 422 | `UnprocessableEntityError` |
| 425 | `TooEarlyError` |
| 429 | `RateLimitError` |
| 500–599 | `ServerError` |
| any other | `APIError` |

Each of them is also a `FishAudioError`. An `APIError` means the API answered. It is thrown as itself also for a redirect, which the SDK does not follow, and for a success whose body is not what the call returns. A failed connection, a timeout and an error on an open realtime connection are not one.

When the response has them, the error also carries `traceId` (the `x-fish-trace-id` header), `errorCode` (a machine-readable code such as `invalid_api_key`: the `x-fish-error-code` header, else the body's `reason`, else its `code`; on an `APIError` only), `reason` (the code in the body, such as `concurrency_limit_exceeded`), `errors` (the fields that failed validation), `retryAfter` (seconds) and `requestId`.

`body` is the JSON the API sent, the text when it is not JSON (such as a proxy's error page), or `undefined` when it could not be read (then `cause` is the read error). It is typed `unknown`: check it before reading a field such as `body.request_id`.

After `HTTP 404: ` the message has the first of the JSON body's `message`, its `detail`, its validation entries as `loc: msg` (never their `input`), `detail.message`, `detail.code`, `error` and `code`; else the status phrase, in an HTTP call with its method and path (`Not Found on GET /model`). This part is one line of at most 300 characters, with control characters escaped. When a 401 has an error code about the API key (over HTTP, in the header or in a body not labelled as something other than JSON), or no error code but a reason in its JSON body, a sentence after it says where the SDK takes the key from; when a 403 has the `x-fish-required-scope` header, one names the missing scope (`Missing scope: tts:write.`). To tell errors apart in code, use the class and `errorCode`, not the message. Apart from these two sentences and the method and path, the text after the status comes from the API's JSON fields or is the status phrase. A non-JSON body is only in `error.body`: a plain-text 404 gives `HTTP 404: Not Found on GET /model`, and `body` keeps the whole response.

`RateLimitError` and `APIConnectionError` are available since 0.24.0. The older names `TooManyRequestsError` (now `RateLimitError`) and `FishAudioConnectionError` (now `APIConnectionError`) still work: each pair is one class, and its `error.name` is still the older name. The SDK's own request timeout (`timeoutInSeconds`) throws `FishAudioTimeoutError`, which is not an `APIConnectionError`, unlike in the Python and Go SDKs: catch it too. A connect timeout of the runtime, such as Node.js giving up on opening the connection, is an `APIConnectionError`.

An HTTP request answered with 408, 429 or 5xx is retried twice before the error is thrown (`maxRetries`), writes such as `voices.delete()` included; a request made with a one-time `ek-fish-` token is not sent again. Writes of `fishAudio.agents` and `fishAudio.auth.tokens.create()` are the exception, see [Good to know](#good-to-know). An HTTP request that does not complete within its timeout (`timeoutInSeconds`, 240 s by default) throws `FishAudioTimeoutError` (`name` is `"TimeoutError"`). In every HTTP call, a connection that cannot be made or is lost throws `APIConnectionError`; a read is then sent again, a write (`voices.ivc.create()`, `voices.update()`, `voices.delete()`, `speechToText.convert()`, `textToSpeech.convert()`, `textToSpeech.streamWithTimestamps()`, `textToSpeech.convertWithTimestamps()`) is not, and its error says what to do for that kind of call (`voices.delete()`: `It may already be deleted; sending it again is safe, and returns 404 if it was.`), unless the connection never opened (such as a refused connection). The timeout applies to each attempt and covers the header functions, an `apiKey` function included, the request, and reading the response body. An upload given as a stream (`voices.ivc.create()`, `voices.update()`, `speechToText.convert()`) is read whole when the call starts, before that: the timeout starts, and `abortSignal` is checked, when the request is sent. Audio from `textToSpeech.convert()`, `streamWithTimestamps()` and `convertWithTimestamps()` is a stream that can take longer than the timeout in all, so there the timeout ends with the response headers. After them, the runtime's own limit applies (on Node.js, 300 s with no data); pass an `abortSignal` to stop a stream sooner. A request stopped by your `abortSignal` before a status arrives, also while a header function is still running, throws a `FishAudioError` with the message `The user aborted a request`; once an error status has been received, the status error wins over a later abort, with the abort as `cause`. An error thrown by a header function is wrapped in a `FishAudioError` carrying its message.

Not every error is a `FishAudioError`. An invalid argument the SDK checks itself, such as a `keyterms` that is not an array, throws a plain `TypeError` before any request.

The audio stream that `textToSpeech.convert()` returns is the response body itself, handed over when the response headers arrive. A break while you read it is the runtime's own error, as in 0.13.1: a `TypeError` with the message `terminated` when the connection is lost, and your `abortSignal`'s reason when it aborts: a `DOMException` named `AbortError` for `controller.abort()`, `TimeoutError` for `AbortSignal.timeout()`. Cancel the stream, or abort, to stop it and free the connection. To keep the trace id for such a break, take it with the headers:

```ts
const { data: audio, rawResponse } = await fishAudio.textToSpeech.convert({ text: "Hello" }).withRawResponse();
const traceId = rawResponse.headers.get("x-fish-trace-id");
try {
    for await (const chunk of audio) process.stdout.write(chunk);
} catch (err) {
    console.error("The audio stopped early. Trace id:", traceId);
    throw err;
}
```

`play()` throws a `PlaybackError` when `ffplay` fails or stops before the end, with the complete audio in `audio`. It is thrown once the audio has ended; if `ffplay` has stopped when the next audio is sent to it, a process warning with the code `FISH_AUDIO_PLAYBACK_FAILED` says so before that. A failure is noticed when `ffplay` stops taking audio before its end or exits with an error. It can accept a short clip that it cannot read, such as raw PCM, in full; `play()` then ends without a sound and without an error. `play()` keeps the whole audio in memory: with audio that never ends, stop it yourself, for example with an `abortSignal`; you then get the abort's error, without the audio. Audio without any bytes is not an error, whatever `ffplay` says. When `ffplay` is missing or cannot be started, `play()` throws a plain `FishAudioError` at once and does not read the audio, so you can still save it.

```ts
import { writeFile } from "node:fs/promises";
import { PlaybackError, play } from "fish-audio";

const audio = await fishAudio.textToSpeech.convert({ text: "Hello" });
try {
    await play(audio);
} catch (err) {
    if (!(err instanceof PlaybackError)) throw err;
    await writeFile("hello.mp3", err.audio);
}
```

`instanceof` does not hold between the package's CommonJS and ES module builds: an error thrown by one build (for example through a CommonJS dependency) is not an instance of the class imported from the other. `statusCode` is the check that works across that boundary; for a `PlaybackError`, which has none, check `err.name`.

A refused realtime speech-to-text connection throws the class the table gives for its status, with `statusCode`, `body` and `rawResponse`, from the loop. The SDK does not retry it. An error status gets its message by the same rule as an HTTP call, read only from a body received whole; `body` holds at most the first 64 KiB. Any other answer, such as a 200 page or a redirect, gives `The realtime connection was refused. HTTP 302: Found`. A compressed refusal body is not decoded, so its message has the status phrase in place of the API's reason. A refused realtime text-to-speech connection gives the same error, as its `ERROR` event. A realtime connection that does not open within 30 s (`timeoutInSeconds`) gives a `RealtimeSTTError` or a `RealtimeTTSError`, not a `FishAudioTimeoutError`. When you contact support, include `traceId` and `errorCode`. Either is `undefined` when the API did not send it. Both come from the response, so only short plain tokens are accepted: anything else counts as not sent. A `RealtimeSTTError` never has `traceId`: read it from `stream.rawResponse` (see [Trace IDs](#trace-ids)).

<!-- example: expects-api-error 404 -->
```ts
import { APIError, NotFoundError } from "fish-audio";

try {
    await client.voices.get("0123456789abcdef0123456789abcdef"); // no voice has this id
} catch (err) {
    if (err instanceof NotFoundError) {
        // the voice does not exist
    } else if (err instanceof APIError) {
        console.error(err.message, err.traceId, err.errorCode);
    } else {
        throw err; // no answer from the API, such as a lost connection or a timeout
    }
}
```

### Trace IDs

Responses to speech and transcription requests carry an `x-fish-trace-id` header. Include it when you contact support about a request, also one that succeeded but sounds wrong. Read it from the raw response of a call:

```typescript
const { data: audio, rawResponse } = await fishAudio.textToSpeech
    .convert({ text: "Hello!" })
    .withRawResponse();
const traceId = rawResponse.headers.get("x-fish-trace-id"); // null if not sent
```

`speechToText.convert()`, `textToSpeech.streamWithTimestamps()` and `convertWithTimestamps()` work the same way (the stream also has `stream.rawResponse`, and its errors carry it); the result of `speechToText.convert()` has `request_id` when the API returns one. A realtime transcription stream has the handshake response as `stream.rawResponse` once the first event has arrived; it stays there after the session has ended or failed. On `textToSpeech.convertRealtime()`, a `RealtimeTTSError` carries it as `error.rawResponse`, and its trace id as `error.traceId`.

## Tracing

To continue your trace in the Fish Audio API, send a W3C `traceparent` header. Let exactly one thing add it to each request: with two `traceparent` headers the API starts a new trace.

**With OpenTelemetry auto-instrumentation**, there is nothing to do. Register `@opentelemetry/instrumentation-undici` (HTTP requests, which use `fetch`) and `@opentelemetry/instrumentation-http` (the WebSocket handshakes) before your application's imports, for example with `node --import ./instrumentation.mjs`. Do not also set `traceparent` yourself.

**Without it**, pass the header yourself. A function is called for each HTTP request and each WebSocket connection, so it can return the current trace:

```typescript
const fishAudio = new FishAudioClient({
    headers: { traceparent: () => currentTraceparent() },
});
```

Or per call. A per-call header replaces the client's header written the same way, and `null` removes it; use the client's spelling of the name. A per-call `Authorization` replaces the API key, on the WebSocket handshakes too; there `model` is always the model the call chooses:

```typescript
await fishAudio.textToSpeech.convert(request, "s3-pro", { headers: { traceparent } });
await fishAudio.textToSpeech.convertRealtime(request, textStream, "s3-pro", { headers: { traceparent } });
fishAudio.speechToText.convertRealtime({ model: "transcribe-stream-2" }, audio, { headers: { traceparent } });
```

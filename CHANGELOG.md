# Changelog

All notable changes to the `fish-audio` npm package are listed here.
This project follows [Semantic Versioning](https://semver.org/). Before 1.0, a minor version may contain breaking changes; they are listed under "Upgrade notes".

## [Unreleased]

### Features

- **New TTS model `s3-pro`.** `s3-pro` is named in the `Backends` type, so editors suggest it for `convert()` and `convertRealtime()`. ([#13](https://github.com/fishaudio/fish-audio-typescript/pull/13))
- **`language` on text-to-speech requests.** `TTSRequest.language` takes a BCP-47 tag such as `es-MX`, on `textToSpeech.convert()` and `textToSpeech.convertRealtime()`, where it applies to the whole session. It changes how numbers, dates, units and symbols are spelled out before synthesis, not the voice. Unset, `null`, `""` or `"auto"` let the API detect the language of each chunk, as before. ([#17](https://github.com/fishaudio/fish-audio-typescript/pull/17))

### Fixes

- **A text-to-speech request field set to `undefined` is no longer sent.** On `textToSpeech.convert()` and `textToSpeech.convertRealtime()` it was sent as MessagePack nil, which the API rejects for a field that does not allow null: `{ text, format: undefined }` got HTTP 400 from `convert()`, and on `convertRealtime()` the server closed the socket with no audio. Such a field is now left out, as `JSON.stringify` does. A `null` is still sent. ([#17](https://github.com/fishaudio/fish-audio-typescript/pull/17))
- **The open connection of `textToSpeech.convertRealtime()` no longer keeps a script running after its stream is over.** Before, it kept Node.js running until `connection.close()` was called. The connection still stays open after a stream, and another `StartEvent` can be sent on it. ([#19](https://github.com/fishaudio/fish-audio-typescript/pull/19))
- **`convertRealtime()` reports a request the server rejects.** The server's `error` message, for example `Reference not found` for a `reference_id` that does not exist, is emitted as `RealtimeEvents.ERROR`, followed by `CLOSE`. Before, nothing was emitted.
- **`RealtimeEvents.CLOSE` now also follows a stream the server ends with `finish` and reason `error`.** Before, only `ERROR` was emitted.

### Upgrade notes

- **The default TTS model is now `s3-pro`**, for both `textToSpeech.convert()` and `textToSpeech.convertRealtime()`. Before, it was `s2.1-pro`. Code that passes a model is not affected. To keep `s2.1-pro`, pass it as the second argument, for example `convert(request, "s2.1-pro")` or `convertRealtime(request, textStream, "s2.1-pro")`.
- **`TTSRequest` has a new optional field.** A type that extends `TTSRequest`, or a value assigned to it, with a `language` that is not a string, `null` or `undefined` no longer compiles, and code that goes over every key of `TTSRequest`, such as `Record<keyof TTSRequest, …>` or `Required<TTSRequest>`, must account for `language`. ([#17](https://github.com/fishaudio/fish-audio-typescript/pull/17))
- **A connection that closes during a stream now emits `RealtimeEvents.ERROR` before `CLOSE`**, with the message `WebSocket closed before the stream finished (code <code>)`. Before, `CLOSE` was emitted alone. It is not emitted when you called `connection.close()` after the connection opened, or when the socket reported an error of its own: that error is emitted as `ERROR`, as before. This includes `connection.close()` before the connection is open, which emits `WebSocket was closed before the connection was established`. A connection with no `ERROR` listener throws this error, as Node.js does for any `"error"` event: attach an `ERROR` listener.
- **`RealtimeEvents.CLOSE` is emitted once per stream.** Before, it was emitted a second time when the socket closed after a finished stream, for example after `connection.close()`.

## [0.3.0] - 2026-11-30

### Changed

- **The licence is now Apache-2.0.** `package.json` states `"license": "Apache-2.0"` and the repository and the npm package contain a `LICENSE` file with the Apache License 2.0 text. Versions 0.1.0 and 0.2.0 were published with `"license": "MIT"` in their metadata and without a `LICENSE` file. ([#12](https://github.com/fishaudio/fish-audio-typescript/pull/12))
- **The SDK identifies itself as `fish-audio-typescript/<version>`.** Every HTTP request and the handshakes of the TTS and realtime speech-to-text WebSockets send `User-Agent: fish-audio-typescript/<version> (<runtime> <runtime-version>; <os>)`, for example `fish-audio-typescript/0.3.0 (node 24.1.0; darwin)`, the format all Fish Audio SDKs use. The comment names only the runtime (`node`, `bun`, `deno`, `workerd`, `edge-runtime`), its version and the OS family. Before, HTTP requests and the realtime speech-to-text handshake sent `fish-audio` and the TTS handshake sent none. A `User-Agent` you set in the client's or a request's `headers` is appended after it (`fish-audio-typescript/0.3.0 (node 24.1.0; darwin) my-app/1.0`) instead of replacing it. In a browser the SDK sets no `User-Agent`: browsers send their own, and the API's CORS rules do not allow a page to set one. ([#16](https://github.com/fishaudio/fish-audio-typescript/pull/16))

### Fixes

- **A failed request no longer keeps Node.js running.** When `fetch` rejected (a refused connection, a request aborted through `abortSignal`), the request's timeout timer stayed armed, so a script with nothing else to do kept running until it fired: 240 seconds with the default timeout. The timer is now cleared whether `fetch` resolves or rejects, and a failed request also removes the listener it put on the caller's `abortSignal`, so a signal reused across requests no longer collects one listener per failed request. ([#21](https://github.com/fishaudio/fish-audio-typescript/pull/21))

### Upgrade notes

- **A `User-Agent` you set is no longer sent on its own.** If you pass `User-Agent` in the client's or a request's `headers`, the server now receives `fish-audio-typescript/0.3.0 (<runtime> <runtime-version>; <os>) <your value>`. A proxy, firewall rule or log query that matches your exact value must match it as a suffix instead. The SDK's part cannot be turned off outside a browser. ([#16](https://github.com/fishaudio/fish-audio-typescript/pull/16))
- **Licence checks report Apache-2.0.** A dependency-licence allowlist that accepted `fish-audio` as MIT sees `Apache-2.0` from this version on. ([#12](https://github.com/fishaudio/fish-audio-typescript/pull/12))

## [0.2.0] - 2026-11-25

### Features

- **Realtime speech-to-text (Preview).** `client.speechToText.convertRealtime(request, audioStream)` streams 16-bit PCM audio to the `transcribe-stream-1` model and returns the session as an async iterable of typed events (`draft`, `committed`, `session_done` and others). The session object also sends control messages: `finalize()`, `agentSpeaking()`, `addContext()`, `configure()` and `keepalive()`. Failures are thrown as the new `RealtimeSTTError`. Node.js only. ([#8](https://github.com/fishaudio/fish-audio-typescript/pull/8))
- **Model selection for batch speech-to-text.** `speechToText.convert()` accepts an optional `model` (`"transcribe-1"` or `"transcribe-1-pro"`). ([#8](https://github.com/fishaudio/fish-audio-typescript/pull/8))
- **New TTS models.** `s2.1-pro`, `s2.1-pro-free` and `drama-3` are named in the `Backends` type. `Backends` now also accepts any other string, so a model released later works without an SDK update. ([#2](https://github.com/fishaudio/fish-audio-typescript/pull/2), [#9](https://github.com/fishaudio/fish-audio-typescript/pull/9))
- **Multi-speaker TTS.** `TTSRequest.reference_id` accepts an array of voice IDs, and `TTSRequest.references` accepts one array of samples per speaker. ([#4](https://github.com/fishaudio/fish-audio-typescript/pull/4))
- **More TTS request fields.** `prosody.normalize_loudness`, `latency: "low"`, `max_new_tokens`, `repetition_penalty`, `min_chunk_length`, `condition_on_previous_chunks`, `early_stop_threshold` and `features`. The `ProsodyControl` type is exported. ([#4](https://github.com/fishaudio/fish-audio-typescript/pull/4))

### Fixes

- **CommonJS works again.** In 0.1.0, `require("fish-audio")` threw `ReferenceError: exports is not defined in ES module scope`. The CommonJS build is now marked as CommonJS, and it ships its own type declarations. ([#3](https://github.com/fishaudio/fish-audio-typescript/pull/3), fixes [#1](https://github.com/fishaudio/fish-audio-typescript/issues/1))
- **TypeScript finds the types under every module setting.** The `exports` map now has a `types` entry for `require` and for `import`. ([#3](https://github.com/fishaudio/fish-audio-typescript/pull/3))
- **Types of the realtime TTS connection resolve without extra setup.** `@types/ws` is now a dependency, so a project with `skipLibCheck: false` no longer gets `TS7016: Could not find a declaration file for module 'ws'`.
- **Reference audio for zero-shot cloning is sent correctly** when `File` comes from `node:buffer`, and inside multi-speaker `references`. ([#4](https://github.com/fishaudio/fish-audio-typescript/pull/4))

### Upgrade notes

- **The default TTS model is now `s2.1-pro`**, for both `textToSpeech.convert()` and `textToSpeech.convertRealtime()`. The 0.1.0 package on npm sent `s1`: its source set `s2-pro`, but the published build did not include that change. To choose another model, pass it as the second argument, for example `convert(request, "s2-pro")`. Passing `"s1"` keeps the model that npm 0.1.0 used, but `s1` retires on 2026-12-31. ([#2](https://github.com/fishaudio/fish-audio-typescript/pull/2))
- **`TTSRequest.opus_bitrate` is in bits per second.** The type now allows `-1000 | 24000 | 32000 | 48000 | 64000` (it was `24 | 32 | 48 | 64`), which is what the API expects. TypeScript code that passes `24`, `32`, `48` or `64` no longer compiles: multiply the value by 1000. ([#4](https://github.com/fishaudio/fish-audio-typescript/pull/4))
- **`ReferenceAudio.audio` must be a `File` or `Blob`.** The type always said `File`, but 0.1.0 also sent any other value unchanged. A `Buffer` or `Uint8Array` passed with a type cast now fails with `ref.audio.arrayBuffer is not a function`. Wrap it: `new File([new Uint8Array(buffer)], "sample.mp3")`. ([#4](https://github.com/fishaudio/fish-audio-typescript/pull/4))
- **Old model names were removed from the `Backends` type** (`speech-1.5`, `speech-1.6`, `agent-x0`, `s1-mini`). This does not break compilation, because any string is accepted, but these names no longer autocomplete. `s1` retires on 2026-12-31; use `s2.1-pro`. ([#9](https://github.com/fishaudio/fish-audio-typescript/pull/9))
- **Node.js 20 or later is required**, and is now declared in `engines`.

## [0.1.0] - 2026-03-10

- Default TTS model `s2-pro` in the source; the package published to npm sends `s1`.

[0.3.0]: https://github.com/fishaudio/fish-audio-typescript/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/fishaudio/fish-audio-typescript/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/fishaudio/fish-audio-typescript/releases/tag/v0.1.0

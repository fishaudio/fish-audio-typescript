# Realtime TTS: text buffering and flush (cross-SDK rule)

This page states what is decided for realtime text to speech (`/v1/tts/live`) in all Fish Audio SDKs. The same page exists in each SDK repository (Python, TypeScript, Go) and is kept in step by hand: change it in all of them together.

## What the server does

The client sends `start`, then `text` events, then `stop`. The server collects text until it has about 50 characters, and it keeps the last sentence it received until more text, a `flush` event or `stop` arrives. A text source that pauses after a sentence therefore leaves that sentence unspoken until the pause ends.

## Explicit flush

The SDK accepts an explicit flush in the text stream. It is sent as the `flush` event at its place in the order of the text.

| SDK | Explicit flush |
| --- | --- |
| Python | `FlushEvent()` |
| TypeScript | `new FlushEvent()` |
| Go | `fishaudio.Flush` |

## Automatic flush

- The SDK keeps the tail of the text sent since the last flush (the last 32 characters are enough).
- After a text chunk is sent, if that tail ends a sentence, the SDK starts a 300 ms timer. If the timer fires before the text stream yields its next item, the SDK sends one `flush` event and clears the tail. So there is at most one flush per pause.
- A sentence ends with `!` `?` `…` `。` `！` `？` `．`, or with `.` that does not directly follow an ASCII digit (so "3." is not an end), optionally followed by closing quotes or brackets and whitespace:
  `/(?:[!?…。！？．]|(?<![0-9])\.)["'”’)\]}」』》]*\s*$/u`
- Whitespace-only chunks append to the tail like any text.
- Any new item (text or explicit flush) cancels a pending timer. An explicit flush clears the tail.
- The end of the text stream cancels the timer: the `stop` that follows makes the server speak the rest.
- A stream that is over cancels the timer and never sends a flush afterwards. A connection that is not open gets no flush.
- The 300 ms delay is not configurable.
- The automatic flush is on by default. The default is set in one constant in each SDK, so changing it is a one-line change.

| SDK | Option that turns it off |
| --- | --- |
| Python | `auto_flush` |
| TypeScript | `autoFlush` |
| Go | `WebSocketOptions.AutoFlush` (`*bool`) |

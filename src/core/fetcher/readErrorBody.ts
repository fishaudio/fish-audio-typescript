/** The most bytes of an error body that are parsed as JSON for the error's message. */
export const ERROR_MESSAGE_JSON_LIMIT = 64 * 1024;

/** What an error's message is built from: the body's JSON, when the body is read for the message. */
export interface ErrorBodyJson {
    /** Whether the body was complete, valid UTF-8, at most 64 KiB, and parsed as JSON. */
    parsed: boolean;
    /** The parsed JSON when `parsed` is true. */
    json?: unknown;
}

type Parse = { ok: true; value: unknown } | { ok: false };

function tryParse(text: string): Parse {
    try {
        return { ok: true, value: JSON.parse(text) };
    } catch {
        return { ok: false };
    }
}

/**
 * Reads an error response's body once, for `error.body` and for the message.
 *
 * `error.body` comes from `bodyText`, decoded as it always was: with
 * `bodyParses`, an empty text is `undefined`, else its JSON when it parses,
 * else the text; without, the text itself.
 *
 * The message reads JSON only from a body that was received whole
 * (`complete`), is at most 64 KiB and is valid UTF-8 (one optional byte
 * order mark). Where both read the same text, it is parsed once.
 */
export function readErrorBody(
    bytes: Uint8Array,
    bodyText: string,
    options: { complete: boolean; bodyParses: boolean },
): { body: unknown; json: ErrorBodyJson } {
    let messageText: string | undefined;
    if (options.complete && bytes.byteLength <= ERROR_MESSAGE_JSON_LIMIT) {
        try {
            messageText = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        } catch {
            // Not valid UTF-8: not read for the message.
        }
    }
    const bodyParse = options.bodyParses && bodyText !== "" ? tryParse(bodyText) : undefined;
    let messageParse: Parse = { ok: false };
    if (messageText !== undefined && messageText !== "") {
        messageParse = bodyParse !== undefined && messageText === bodyText ? bodyParse : tryParse(messageText);
    }
    const body = !options.bodyParses
        ? bodyText
        : bodyParse === undefined
          ? undefined
          : bodyParse.ok
            ? bodyParse.value
            : bodyText;
    return { body, json: messageParse.ok ? { parsed: true, json: messageParse.value } : { parsed: false } };
}

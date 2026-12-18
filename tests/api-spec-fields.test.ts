/// <reference types="node" />
// Fields of the API specification (https://api.fish.audio/openapi.json and the
// realtime speech-to-text AsyncAPI) that the hand-written calls send or return.
// tests/types/api-spec-fields.ts checks their types; it fails `tsc`, run by
// tests/additional-body-parameters.test.ts, when a type is wrong.
import { decode, encode } from "@msgpack/msgpack";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, type RealtimeSTTCommittedSpeakerTurn } from "../src/index.js";
import { serializeTtsRequest } from "../src/api/resources/textToSpeech/serialize.js";
import { buildConfigMessage, decodeServerEvent, encodeClientMessage } from "../src/client/websocket/RealtimeSTTStream.js";

const fetchMock = vi.fn<typeof fetch>();
const client = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.test" });
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
});

function stubFetch(body: unknown): void {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => json(body));
}

const sent = () => {
    const [url, init] = fetchMock.mock.calls[0]!;
    return { url: new URL(String(url)), body: init?.body };
};

describe("textToSpeech: pronunciation_dictionary", () => {
    it("sends inline dictionaries and references as given, and leaves the field out when unset", async () => {
        const inline = [{ items: [{ key: "Fish Audio", value: "fish audio", type: "alias" as const, case_sensitive: true }] }];
        const refs = [{ id: "dict_1", version: "v2" }];
        for (const pronunciation_dictionary of [inline, refs, null]) {
            const body = decode(await serializeTtsRequest({ text: "Hi", pronunciation_dictionary })) as Record<string, unknown>;
            expect(body).toEqual({ text: "Hi", pronunciation_dictionary });
        }
        expect(decode(await serializeTtsRequest({ text: "Hi" }))).toEqual({ text: "Hi" });
    });
});

describe("speechToText.convert: language_code and language", () => {
    it("returns them as the API sends them", async () => {
        stubFetch({ text: "Hola.", duration: 1, segments: [], language_code: "es", language: "Spanish" });
        const result = await client.speechToText.convert({ audio: new File([Uint8Array.of(1)], "a.wav"), model: "transcribe-2-pro" }, { maxRetries: 0 });
        expect([result.language_code, result.language]).toEqual(["es", "Spanish"]);
    });
});

describe("voices.search: licensed and source", () => {
    it("sends licensed, and one source parameter per value", async () => {
        stubFetch({ total: 0, items: [] });
        await client.voices.search({ licensed: true, source: ["pvc", "voice_design"] }, { maxRetries: 0 });
        const { searchParams } = sent().url;
        expect(searchParams.get("licensed")).toBe("true");
        expect(searchParams.getAll("source")).toEqual(["pvc", "voice_design"]);
    });

    it("sends a single source as one parameter", async () => {
        stubFetch({ total: 0, items: [] });
        await client.voices.search({ source: "licensed" }, { maxRetries: 0 });
        expect(sent().url.searchParams.getAll("source")).toEqual(["licensed"]);
    });
});

describe("voices.ivc.create: generate_sample", () => {
    it.each([
        [true, "true"],
        [false, "false"],
        [undefined, null],
    ])("sends generate_sample %s as %j", async (generate_sample, field) => {
        stubFetch({ _id: "v" });
        await client.voices.ivc.create(
            { title: "t", voices: [new File([Uint8Array.of(1)], "v.wav")], generate_sample },
            { maxRetries: 0 },
        );
        const form = sent().body as FormData;
        expect(form.get("generate_sample")).toBe(field);
    });
});

describe("speechToText.convertRealtime: speaker_turns", () => {
    it("sends results.speaker_turns only when set", () => {
        const results = (request: Parameters<typeof buildConfigMessage>[0]) =>
            (decode(encodeClientMessage(buildConfigMessage(request))) as { results?: Record<string, unknown> }).results;
        expect(results({ results: { speaker_turns: true } })).toEqual({ speaker_turns: true });
        expect(results({})).toBeUndefined();
    });

    it("gives the speaker_turns of draft, eager_end_of_turn and committed", () => {
        const turns: RealtimeSTTCommittedSpeakerTurn[] = [
            { speaker: "speaker:0", text: "Hi.", start: 0, end: 0.6, confidence: 0.91, new: true },
            { speaker: "speaker:1", text: "Hello.", new: true },
        ];
        const committed = decodeServerEvent(
            encode({
                type: "committed",
                seq: 3,
                turn_index: 0,
                text: "<|speaker:0|> Hi. <|speaker:1|> Hello.",
                speaker_turns: turns,
                audio_start_ms: 0,
                audio_end_ms: 1500,
                reason: "eot",
                degraded: false,
                user_turn: true,
                turn_kind: "user",
            }),
        );
        expect(committed?.type === "committed" && committed.speaker_turns).toEqual(turns);

        const draft = decodeServerEvent(
            encode({ type: "draft", seq: 1, turn_index: 0, text: "<|speaker:0|> Hi", settled_text: "", audio_ms: 400, speaker_turns: [{ speaker: "speaker:0", new: true }] }),
        );
        expect(draft?.type === "draft" && draft.speaker_turns).toEqual([{ speaker: "speaker:0", new: true }]);

        const eager = decodeServerEvent(
            encode({ type: "eager_end_of_turn", seq: 2, turn_index: 0, text: "<|speaker:0|> Hi.", speaker_turns: [{ speaker: "speaker:0", text: "Hi.", new: false }] }),
        );
        expect(eager?.type === "eager_end_of_turn" && eager.speaker_turns).toEqual([{ speaker: "speaker:0", text: "Hi.", new: false }]);
    });
});

describe("agents: transfer destination and calling hours fields", () => {
    it("sends post_dial_digits, the connected tone and announcement, and excluded_dates as given", async () => {
        stubFetch({});
        const destination = {
            type: "phone" as const,
            label: "front desk",
            phone_number: "+14155550123",
            post_dial_digits: "ww1w{{extension}}#",
            warm_connected_tone: true,
            warm_connected_announcement_mode: "fixed" as const,
            warm_connected_announcement_message: "Connecting you to {{team_name}}.",
        };
        await client.agents.config.update("a", { conversation: { transfer_destinations: [destination] } }, { maxRetries: 0 });
        expect(JSON.parse(String(sent().body))).toEqual({ conversation: { transfer_destinations: [destination] } });
    });

    it("sends a campaign's excluded_dates as given", async () => {
        stubFetch({});
        const calling_hours = { timezone: "America/New_York", excluded_dates: ["2026-12-25", "2027-01-01"] };
        await client.agents.campaigns.update("c", { calling_hours }, { maxRetries: 0 });
        expect(JSON.parse(String(sent().body))).toEqual({ calling_hours });
    });
});

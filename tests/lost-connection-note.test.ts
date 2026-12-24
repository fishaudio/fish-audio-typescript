/// <reference types="node" />
/**
 * What the error of a write says to do when its connection is lost after the
 * request was sent: one note per kind of write (`src/http/lostConnection.ts`).
 * Only the words depend on the kind; when the note appears does not.
 *
 * The tags follow the API reference and the live tests in the SDK notes
 * (lost-connection-ops.md).
 */
import { readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join, relative, sep } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HttpClient } from "../src/http/HttpClient.js";
import { AGENT_WRITE_NOTES, lostNote, type LostNote } from "../src/http/lostConnection.js";
import { FishAudioClient, FishAudioConnectionError } from "../src/index.js";

const SENTENCE = {
    createVoice: "The API may have created the voice: list your voices before you create it again, or you may get two.",
    createTool: "The API may have created the tool: list your tools before you create it again, or you may get two.",
    update: "The API may have applied the change; sending it again is safe.",
    delete: "It may already be deleted; sending it again is safe, and returns 404 if it was.",
    billedAudio: "The API may have generated the audio; sending it again is safe, but may bill it twice.",
    billedTranscript: "The API may have transcribed the audio; sending it again is safe, but may bill it twice.",
    keyed: "Send it again with the same idempotency key within 24 hours: the API places the call once per key in that time.",
    other: (endpoint: string) => `The API may have processed ${endpoint}: check before you send it again.`,
};

let server: Server;
let baseUrl: string;
const requests: IncomingMessage[] = [];

beforeAll(async () => {
    // Reads the whole request, then closes the connection without an answer.
    server = createServer((request) => {
        requests.push(request);
        request.resume();
        request.on("end", () => request.socket.destroy());
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

const client = () => new FishAudioClient({ apiKey: "key", baseUrl, maxRetries: 0 });
const audioFile = () => new File([new Uint8Array([1, 2, 3])], "a.wav", { type: "audio/wav" });
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The error of a write whose connection was lost after it was sent: the failure, then the note, and nothing after it. */
async function expectNote(call: Promise<unknown>, endpoint: string, sentence: string) {
    const error = await call.then(
        () => undefined,
        (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(FishAudioConnectionError);
    expect((error as Error).message).toMatch(new RegExp(`^Connection failed on ${escape(endpoint)}: .*\\. ${escape(sentence)}$`));
}

describe("each kind of write says its own sentence", () => {
    it("create(voice, voices): voices.ivc.create", async () => {
        await expectNote(client().voices.ivc.create({ title: "t", voices: [audioFile()] }), "POST /model", SENTENCE.createVoice);
    });

    it("create(tool, tools): agents.tools.create", async () => {
        await expectNote(client().agents.tools.create({ name: "t" } as never), "POST /v1/agent/tools", SENTENCE.createTool);
    });

    it("update: voices.update", async () => {
        await expectNote(client().voices.update("v1", { title: "t" }), "PATCH /model/{voice_id}", SENTENCE.update);
    });

    it("update: agents.tests.attach (PUT)", async () => {
        await expectNote(client().agents.tests.attach("a", "t"), "PUT /v1/agent/agents/{agent_id}/tests/{test_id}", SENTENCE.update);
    });

    it("delete: voices.delete", async () => {
        await expectNote(client().voices.delete("v1"), "DELETE /model/{voice_id}", SENTENCE.delete);
    });

    it("delete: agents.delete", async () => {
        await expectNote(client().agents.delete("a"), "DELETE /v1/agent/agents/{agent_id}", SENTENCE.delete);
    });

    it("billed(audio): textToSpeech.convert", async () => {
        await expectNote(client().textToSpeech.convert({ text: "hi" }), "POST /v1/tts", SENTENCE.billedAudio);
    });

    it("billed(transcript): speechToText.convert", async () => {
        await expectNote(client().speechToText.convert({ audio: audioFile(), model: "transcribe-2-pro" }), "POST /v1/asr", SENTENCE.billedTranscript);
    });

    const DIAL = { agent_id: "a", phone_number_id: "p", to_number: "+14155550123" };

    it("keyed: agents.campaigns.create with the caller's idempotencyKey", async () => {
        const draft = { name: "Reminder", agent_id: "a", phone_number_ids: ["p"], calling_hours: { timezone: "UTC" } };
        await expectNote(
            client().agents.campaigns.create(draft, { idempotencyKey: "k1" }),
            "POST /v1/agent/campaigns",
            "Send it again with the same idempotency key and body within 24 hours: the API returns the campaign already created.",
        );
    });

    it("keyed: agents.calls.create with the caller's idempotencyKey", async () => {
        await expectNote(client().agents.calls.create(DIAL, { idempotencyKey: "k1" }), "POST /v1/agent/phone-calls", SENTENCE.keyed);
    });

    it("keyed: agents.calls.create with the caller's Idempotency-Key header", async () => {
        await expectNote(
            client().agents.calls.create(DIAL, { headers: { "Idempotency-Key": "k2" } }),
            "POST /v1/agent/phone-calls",
            SENTENCE.keyed,
        );
    });

    it("keyed, with a key the SDK made: the sentence of other", async () => {
        await expectNote(client().agents.calls.create(DIAL), "POST /v1/agent/phone-calls", SENTENCE.other("POST /v1/agent/phone-calls"));
    });

    it("keyed, with a null key from JavaScript: the SDK makes a key, as before, and the sentence of other", async () => {
        const before = requests.length;
        await expectNote(
            client().agents.calls.create(DIAL, { idempotencyKey: null as never }),
            "POST /v1/agent/phone-calls",
            SENTENCE.other("POST /v1/agent/phone-calls"),
        );
        expect(requests[before]!.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("other: agents.publish names its method and path", async () => {
        await expectNote(
            client().agents.publish("a"),
            "POST /v1/agent/agents/{agent_id}/publish",
            SENTENCE.other("POST /v1/agent/agents/{agent_id}/publish"),
        );
    });

    it("other: client.request, even on the path of a create of client.agents", async () => {
        await expectNote(client().request("POST", "/v1/agent/tools", { body: {} }), "POST /v1/agent/tools", SENTENCE.other("POST /v1/agent/tools"));
    });

    it("other: a write with no note of its own and a path not in the list", async () => {
        const http = new HttpClient({ apiKey: "key", baseUrl, maxRetries: 0 });
        await expectNote(
            http.request({ method: "POST", path: "/v1/new/{id}", pathParams: { id: "x" }, retry: "never" }, {}),
            "POST /v1/new/{id}",
            SENTENCE.other("POST /v1/new/{id}"),
        );
    });

    it("a missing note is never one that says sending again is safe", () => {
        expect(lostNote(undefined, "PATCH /v1/unknown/{id}", true)).toBe(` ${SENTENCE.other("PATCH /v1/unknown/{id}")}`);
        expect(lostNote(undefined, "toString", true)).toBe(` ${SENTENCE.other("toString")}`);
    });
});

/** The note of every write of `client.agents`, by SDK name. */
const create = (noun: string, plural: string): LostNote => ({ kind: "create", noun, plural });
const UPDATE: LostNote = { kind: "update" };
const DELETE: LostNote = { kind: "delete" };
const OTHER: LostNote = { kind: "other" };
const AGENT_WRITES: Record<string, [string, LostNote]> = {
    "agents.create": ["POST /v1/agent/agents", create("agent", "agents")],
    "agents.update": ["PATCH /v1/agent/agents/{agent_id}", UPDATE],
    "agents.delete": ["DELETE /v1/agent/agents/{agent_id}", DELETE],
    "agents.clone": ["POST /v1/agent/agents/{agent_id}/clone", OTHER],
    "agents.test_custom_llm": ["POST /v1/agent/agents/{agent_id}/llm/custom/test", OTHER],
    "agents.publish": ["POST /v1/agent/agents/{agent_id}/publish", OTHER],
    "agents.config.update": ["PATCH /v1/agent/agents/{agent_id}/config", UPDATE],
    "agents.data_retention.update": ["PUT /v1/agent/agents/{agent_id}/data-retention", UPDATE],
    "agents.versions.update": ["PATCH /v1/agent/agents/{agent_id}/versions/{version_number}", UPDATE],
    "agents.versions.rollback": ["POST /v1/agent/agents/{agent_id}/versions/{version_number}/rollback", OTHER],
    "agents.calls.create": ["POST /v1/agent/phone-calls", { kind: "keyed" }],
    "agents.sessions.create": ["POST /v1/agent/sessions", OTHER],
    "agents.sessions.delete": ["POST /v1/agent/sessions/delete", UPDATE],
    "agents.sessions.end": ["POST /v1/agent/sessions/{session_id}/end", OTHER],
    "agents.sessions.listen": ["POST /v1/agent/sessions/{session_id}/listen", OTHER],
    "agents.sessions.rerun_analysis": ["POST /v1/agent/sessions/{session_id}/analysis/rerun", OTHER],
    "agents.knowledge.folders.create": ["POST /v1/agent/knowledge-folders", OTHER],
    "agents.knowledge.folders.update": ["PATCH /v1/agent/knowledge-folders/{folder_id}", UPDATE],
    "agents.knowledge.folders.delete": ["DELETE /v1/agent/knowledge-folders/{folder_id}", DELETE],
    "agents.knowledge.sources.create": ["POST /v1/agent/knowledge-sources", create("knowledge source", "knowledge sources")],
    "agents.knowledge.sources.create_from_url": ["POST /v1/agent/knowledge-sources", create("knowledge source", "knowledge sources")],
    "agents.knowledge.sources.update": ["PATCH /v1/agent/knowledge-sources/{source_id}", UPDATE],
    "agents.knowledge.sources.delete": ["DELETE /v1/agent/knowledge-sources/{source_id}", DELETE],
    "agents.knowledge.sources.refresh": ["POST /v1/agent/knowledge-sources/{source_id}/refresh", OTHER],
    "agents.tools.create": ["POST /v1/agent/tools", create("tool", "tools")],
    "agents.tools.update": ["PATCH /v1/agent/tools/{tool_id}", UPDATE],
    "agents.tools.delete": ["DELETE /v1/agent/tools/{tool_id}", DELETE],
    "agents.tools.test": ["POST /v1/agent/tools/{tool_id}/test", OTHER],
    "agents.tools.delete_signing_secret": ["DELETE /v1/agent/tools/{tool_id}/signing-secret", OTHER],
    "agents.tools.rotate_signing_secret": ["POST /v1/agent/tools/{tool_id}/signing-secret/rotate", OTHER],
    "agents.tools.delete_previous_signing_secret": ["DELETE /v1/agent/tools/{tool_id}/signing-secret/previous", OTHER],
    "agents.tests.create": ["POST /v1/agent/tests", create("test", "tests")],
    "agents.tests.update": ["PATCH /v1/agent/tests/{test_id}", UPDATE],
    "agents.tests.delete": ["DELETE /v1/agent/tests/{test_id}", DELETE],
    "agents.tests.attach": ["PUT /v1/agent/agents/{agent_id}/tests/{test_id}", UPDATE],
    "agents.tests.detach": ["DELETE /v1/agent/agents/{agent_id}/tests/{test_id}", OTHER],
    "agents.tests.batches.create": ["POST /v1/agent/agents/{agent_id}/tests/run", OTHER],
    "agents.tests.batches.update": ["PATCH /v1/agent/agents/{agent_id}/test-batches/{batch_id}", OTHER],
    "agents.tests.batches.cancel": ["POST /v1/agent/agents/{agent_id}/test-batches/{batch_id}/cancel", OTHER],
    "agents.tests.folders.create": ["POST /v1/agent/test-folders", OTHER],
    "agents.tests.folders.update": ["PATCH /v1/agent/test-folders/{folder_id}", UPDATE],
    "agents.tests.folders.delete": ["DELETE /v1/agent/test-folders/{folder_id}", DELETE],
    "agents.tests.settings.update": ["PATCH /v1/agent/test-settings", OTHER],
    "agents.background_sounds.create": ["POST /v1/agent/background-sounds", create("background sound", "background sounds")],
    "agents.background_sounds.delete": ["DELETE /v1/agent/background-sounds/{asset_id}", DELETE],
    "agents.disclosure_clips.create": ["POST /v1/agent/disclosure-clips", create("disclosure clip", "disclosure clips")],
    "agents.disclosure_clips.delete": ["DELETE /v1/agent/disclosure-clips/{asset_id}", DELETE],
    "agents.integrations.connections.create": ["POST /v1/agent/integration-connections", OTHER],
    "agents.integrations.connections.update": ["PATCH /v1/agent/integration-connections/{connection_id}", OTHER],
    "agents.integrations.connections.delete": ["DELETE /v1/agent/integration-connections/{connection_id}", OTHER],
    "agents.integrations.connections.attach": ["PUT /v1/agent/integration-connections/{connection_id}/agents/{agent_id}", OTHER],
    "agents.integrations.connections.detach": ["DELETE /v1/agent/integration-connections/{connection_id}/agents/{agent_id}", OTHER],
    "agents.integrations.connections.update_credentials": ["PUT /v1/agent/integration-connections/{connection_id}/credentials", OTHER],
    "agents.phone_numbers.create": ["POST /v1/agent/phone-numbers", OTHER],
    "agents.phone_numbers.update": ["PATCH /v1/agent/phone-numbers/{phone_number_id}", OTHER],
    "agents.phone_numbers.delete": ["DELETE /v1/agent/phone-numbers/{phone_number_id}", OTHER],
    "agents.phone_numbers.update_sip_config": ["PUT /v1/agent/phone-numbers/{phone_number_id}/sip-config", OTHER],
    "agents.whatsapp_accounts.create": ["POST /v1/agent/whatsapp-accounts", OTHER],
    "agents.whatsapp_accounts.delete": ["DELETE /v1/agent/whatsapp-accounts/{account_id}", OTHER],
    "agents.campaigns.create": ["POST /v1/agent/campaigns", { kind: "keyed" }],
    "agents.campaigns.update": ["PATCH /v1/agent/campaigns/{campaign_id}", UPDATE],
    "agents.campaigns.delete": ["DELETE /v1/agent/campaigns/{campaign_id}", DELETE],
    "agents.campaigns.start": ["POST /v1/agent/campaigns/{campaign_id}/start", UPDATE],
    "agents.campaigns.pause": ["POST /v1/agent/campaigns/{campaign_id}/pause", OTHER],
    "agents.campaigns.resume": ["POST /v1/agent/campaigns/{campaign_id}/resume", OTHER],
    "agents.campaigns.stop": ["POST /v1/agent/campaigns/{campaign_id}/stop", OTHER],
    "agents.campaigns.rejudge_outcomes": ["POST /v1/agent/campaigns/{campaign_id}/outcomes/rejudge", OTHER],
    "agents.campaigns.contacts.add": ["POST /v1/agent/campaigns/{campaign_id}/contacts", UPDATE],
    "agents.campaigns.contacts.delete": ["DELETE /v1/agent/campaigns/{campaign_id}/contacts/{contact_id}", OTHER],
    "agents.campaigns.contacts.clear": ["DELETE /v1/agent/campaigns/{campaign_id}/contacts", OTHER],
    "agents.do_not_call.add": ["POST /v1/agent/do-not-call", UPDATE],
    "agents.do_not_call.remove": ["POST /v1/agent/do-not-call/remove", OTHER],
    "agents.do_not_call.delete": ["DELETE /v1/agent/do-not-call/{entry_id}", DELETE],
};

/** Every operation of `src/agents/` that is not a read, as "METHOD path" (they are generated, one block each). */
function generatedWrites(): string[] {
    const folder = join(import.meta.dirname, "../src/agents");
    const writes: string[] = [];
    for (const file of readdirSync(folder).filter((name) => name.endsWith(".ts"))) {
        const source = readFileSync(join(folder, file), "utf8");
        for (const block of source.matchAll(/\{\s*method: "(\w+)",\s*path: "([^"]+)",([^{}]|\{[^{}]*\})*?retry: "(\w+)"/g)) {
            if (block[4] !== "read") {
                writes.push(`${block[1]} ${block[2]}`);
            }
        }
    }
    return writes.sort();
}

describe("the operation list: every write has its note", () => {
    it("every write of src/agents/ is listed in AGENT_WRITE_NOTES, and nothing else is", () => {
        const writes = generatedWrites();
        expect(writes.length).toBe(Object.keys(AGENT_WRITES).length);
        const shared = writes.filter((w, i) => writes.indexOf(w) !== i);
        expect(shared).toEqual(["POST /v1/agent/knowledge-sources"]);
        expect(Object.keys(AGENT_WRITE_NOTES).sort()).toEqual([...new Set(writes)]);
    });

    it.each(Object.entries(AGENT_WRITES))("%s has its expected note", (_name, [endpoint, note]) => {
        expect(AGENT_WRITE_NOTES[endpoint]).toEqual(note);
    });

    it("the SDK names of the list are those of the generated fixtures, on the same method and path", () => {
        const fixtures = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/agents.json"), "utf8")) as {
            name: string;
            request: { method: string; path: string };
        }[];
        const writes = new Map<string, string>();
        for (const { name, request } of fixtures) {
            if (request.method !== "GET") {
                writes.set(name, `${request.method} ${request.path}`);
            }
        }
        expect([...writes.keys()].sort()).toEqual(Object.keys(AGENT_WRITES).sort());
        for (const [name, sent] of writes) {
            const [endpoint] = AGENT_WRITES[name]!;
            const pattern = escape(endpoint).replace(/\\\{\w+\\\}/g, "[^/]+");
            expect(sent, name).toMatch(new RegExp(`^${pattern}$`));
        }
    });

    it("every hand-written operation that is not a read sets its note", () => {
        // An operation of src/ whose method is not GET, or is a variable, has a `lost`; outside src/agents/
        // (the list above), src/http/ (the core) and src/core/ (the fetcher of 0.13.x, which no call uses).
        const files: string[] = [];
        const walk = (folder: string) => {
            for (const entry of readdirSync(folder, { withFileTypes: true })) {
                const path = join(folder, entry.name);
                if (entry.isDirectory() && !["agents", "core", "http"].includes(entry.name)) walk(path);
                else if (entry.name.endsWith(".ts")) files.push(path);
            }
        };
        const source = join(import.meta.dirname, "../src");
        walk(source);
        const counted: Record<string, [number, number]> = {};
        for (const file of files) {
            const code = readFileSync(file, "utf8")
                .split("\n")
                .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
                .join("\n");
            const writes = [...code.matchAll(/\bmethod: (?!"GET"|string\b)("\w+"|\w+)[,\s]/g)].length;
            const notes = [...code.matchAll(/\blost: \{/g)].length;
            if (writes > 0 || notes > 0) counted[`src/${relative(source, file).split(sep).join("/")}`] = [writes, notes];
        }
        expect(counted).toEqual({
            "src/api/resources/speechToText/Client.ts": [1, 1],
            "src/api/resources/textToSpeech/Client.ts": [1, 1],
            "src/api/resources/voices/Client.ts": [2, 2],
            "src/api/resources/voices/ivc/Client.ts": [1, 1],
            "src/auth/Auth.ts": [1, 1],
            "src/client/FishAudioClient.ts": [1, 1],
        });
    });

    it("every hand-written write has its own note", async () => {
        const fish = client();
        const writes: [() => Promise<unknown>, string, string][] = [
            [() => fish.textToSpeech.convert({ text: "hi" }), "POST /v1/tts", SENTENCE.billedAudio],
            [() => fish.speechToText.convert({ audio: audioFile(), model: "transcribe-2-pro" }), "POST /v1/asr", SENTENCE.billedTranscript],
            [() => fish.voices.ivc.create({ title: "t", voices: [audioFile()] }), "POST /model", SENTENCE.createVoice],
            [() => fish.voices.update("v1", { title: "t" }), "PATCH /model/{voice_id}", SENTENCE.update],
            [() => fish.voices.delete("v1"), "DELETE /model/{voice_id}", SENTENCE.delete],
            [() => fish.auth.tokens.create({ scopes: ["stt:write"] }), "POST /v1/auth/tokens", SENTENCE.other("POST /v1/auth/tokens")],
            ...(["POST", "PUT", "PATCH", "DELETE"] as const).map((method): [() => Promise<unknown>, string, string] => [
                () => fish.request(method, "/v1/x"),
                `${method} /v1/x`,
                SENTENCE.other(`${method} /v1/x`),
            ]),
        ];
        for (const [call, endpoint, sentence] of writes) {
            await expectNote(call(), endpoint, sentence);
        }
    });
});

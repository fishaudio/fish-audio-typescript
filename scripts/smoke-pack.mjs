// Installs a tarball the way a user does, then checks it from a consumer's side:
// it loads from CommonJS and from ESM, and a TypeScript consumer type-checks
// against it under both module systems, with the strictest optional-property
// setting a caller may use. fish-audio/webhooks must also bundle for a runtime
// without Node.js built-ins, and a browser page that imports fish-audio must
// bundle with Vite, esbuild and webpack 5 as they are (browser-bundles.mjs). A line marked with an expect-error directive must
// keep failing to compile.
// Usage: node scripts/smoke-pack.mjs [tarball path or URL]   (default: npm pack of this checkout)
// Run `npm ci` first: the type check uses this checkout's TypeScript and @types/node.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { checkBrowserBundles } from "./browser-bundles.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = mkdtempSync(join(tmpdir(), "fish-audio-smoke-"));
const run = (cmd, args, cwd = dir) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: "pipe" });

// What a consumer writes. Kept to the public surface: the client, TTS, realtime STT, Duplex, and voices.
const usage = `
const client = new FishAudioClient({ apiKey: "key" });
const request: TTSRequest = { text: "Hello", format: "mp3" };
declare const maybeLanguage: string | undefined;
// Built in a variable, so the check is the type of TTSRequest.language,
// not the excess-property check of an object literal.
const forwarded = { text: "Hola", language: maybeLanguage };
const numericLanguage = { text: "Hola", language: 123 };

export async function main(): Promise<void> {
    const audio = await client.textToSpeech.convert(request, "s2.1-pro");
    await client.textToSpeech.convert(forwarded);
    await client.textToSpeech.convert({ text: "Hola", language: null });
    // @ts-expect-error A number is not a language tag.
    await client.textToSpeech.convert(numericLanguage);
    await play(audio);
    // Timestamps: the audio is ArrayBuffer-backed, so a Blob takes it; errors are told apart by kind.
    try {
        const timed = await client.textToSpeech.convertWithTimestamps(request);
        console.log(new Blob([timed.audio]).size, timed.segments[0]?.start, timed.duration);
    } catch (error) {
        if (error instanceof TTSStreamError) {
            const kind: TTSStreamErrorKind = error.kind;
            console.log(kind, error.rawResponse.headers.get("x-fish-trace-id"));
        }
    }
    const transcript = await client.speechToText.convert({ audio: new File([], "audio.wav") });
    const requestId: string | undefined = transcript.request_id;
    const stream = client.speechToText.convertRealtime({ diarize: false }, [new Uint8Array(1280)]);
    await stream.configure({ language_hints: ["ja"] });
    try {
        for await (const event of stream) {
            const typed: RealtimeSTTEvent = event;
            if (typed.type === "committed") console.log(typed.text);
        }
    } catch (error) {
        if (error instanceof RealtimeSTTError) console.log(error.closeCode);
    }
    console.log(requestId, stream.rawResponse?.headers.get("x-fish-trace-id"));

    // Duplex: switch (event.type) narrows the known event types; an unknown one arrives as "unknown".
    const call = client.duplex.converse({ audio: { encoding: "mulaw", sample_rate: 8000 } }, [new Uint8Array(160)], {
        silenceFill: false,
    });
    try {
        for await (const event of call) {
            switch (event.type) {
                case "audio": {
                    const bytes: Uint8Array = event.data;
                    console.log(bytes.length);
                    break;
                }
                case "turn.committed":
                    if (event.text === null) break;
                    call.replyText(\`r\${event.seq}\`, event.text, { for: event.approved_eager_id ?? undefined, last: true }).catch(console.error);
                    break;
                case "unknown": {
                    const wireType: string = event.wire_type;
                    console.log(wireType, event.raw);
                    break;
                }
                default:
                    console.log(event.type);
            }
        }
    } catch (error) {
        if (error instanceof DuplexError) console.log(error.code, error.closeCode, error.sessionId);
    }

    // Realtime listeners typed per event.
    const keyed = new FishAudioClient({ apiKey: async () => "key" });
    const connection = await keyed.textToSpeech.convertRealtime({ text: "" }, ["Hi"]);
    connection.on(RealtimeEvents.AUDIO_CHUNK, (chunk: Uint8Array) => console.log(chunk.length));
    connection.on(RealtimeEvents.ERROR, (error: Error) => console.log(error.message));
    connection.on(RealtimeEvents.CLOSE, () => connection.close());
    // @ts-expect-error An audio chunk is bytes, not text.
    connection.on(RealtimeEvents.AUDIO_CHUNK, (chunk: string) => console.log(chunk));
    const credit: APICreditResponse = await client.user.get_api_credit();
    const freeCredit: boolean | null | undefined = credit.has_free_credit;
    const nullable: null extends APICreditResponse["has_free_credit"] ? true : never = true;
    console.log(freeCredit, nullable);

    // Voice types as the API returns them: samples is a list, and delete and
    // update answer 204 with no body.
    const voice: ModelEntity = await client.voices.get("voice-id");
    const first: ModelSample | undefined = voice.samples?.[0];
    const fromNamespace: voices.ModelSample | undefined = first;
    const sampleAudio: string | undefined = first?.audio;
    // @ts-expect-error samples is a list: read an item, not a field.
    console.log(voice.samples?.title);
    const deleted: void = await client.voices.delete("voice-id");
    const updated: void = await client.voices.update("voice-id", { title: "New" });
    // @ts-expect-error delete() resolves to nothing.
    console.log(deleted.status);
    console.log(fromNamespace, sampleAudio, updated);

    // Agent types, which both module systems read from one file.
    const create: agents.AgentSessionCreatePayload = { agent_id: "agent-id" };
    const session: agents.AgentSessionToken = await client.agents.sessions.create(create);
    for await (const item of client.agents.sessions.list({ agent_id: "agent-id" })) {
        const summary: agents.AgentSessionSummary = item;
        console.log(summary.session_id, session.token);
    }
    // A campaign's outcomes go back as they were read, with their ids, beside a new one without.
    const { outcomes }: agents.Campaign = await client.agents.campaigns.get("campaign-id");
    const others: agents.CampaignOutcomeInput[] = [...(outcomes.others ?? []), { name: "Wrong number" }];
    await client.agents.campaigns.update("campaign-id", { outcomes: { ...outcomes, others } });
    // A test double of export(): the one signature takes both forms of the call.
    const double: Pick<typeof client.agents.campaigns, "export"> = {
        export: (id: string, _filtersOrOptions?: object, _options?: object) => client.agents.campaigns.export(id),
    };
    console.log(double);
    // @ts-expect-error agent_id is required.
    await client.agents.sessions.create({});
}

export function unchecked(event: Awaited<ReturnType<typeof unwrap>>): void {
    if (event.kind === "sms.received") {
        // @ts-expect-error Without isKnownEvent(), a name does not make the payload a known type.
        const wrong: CallEndedEvent = event.payload;
        console.log(wrong);
    }
}

// What the three usual sources of a request give: Express, a fetch handler, Node.js.
export async function webhook(buffer: Buffer, request: Request, incoming: IncomingMessage): Promise<InboundCallResponse> {
    const event = await unwrap(buffer, incoming.headers, { secret: "secret" });
    await verify(await request.arrayBuffer(), request.headers, { secret: ["new", "old"] as const });
    // @ts-expect-error The secret is required.
    await unwrap(await request.arrayBuffer(), request.headers, {});
    if (!isKnownEvent(event)) {
        // A newer event: its body is there, untyped.
        const text: unknown = event.payload.text;
        console.log(event.kind, event.payload.event, text);
        return {};
    }
    switch (event.kind) {
        case "call.ended": {
            const id: string = event.payload.session.session_id;
            // @ts-expect-error A call.ended event has no analysis.
            console.log(id, event.payload.analysis);
            // A value newer than the SDK still type-checks.
            const ended: CallEndedEvent = { ...event.payload, ended_reason: "a_reason_from_next_year" };
            console.log(ended);
            break;
        }
        case "call.inbound": {
            const answer: InboundCallResponse = {
                dynamic_variables: { name: event.payload.call.caller_number },
                overrides: { prompt: { first_message: "Welcome back." }, voice: { voice_id: "voice-id" } },
                end_user_id: "customer-42",
                metadata: { order: { id: 7 } },
                llm_extra_body: { seed: 7 },
            };
            // The fields are those of a session: each takes the same values there.
            const session: agents.AgentSessionCreatePayload = { agent_id: "agent-id", ...answer };
            console.log(session);
            // @ts-expect-error A section of the config, not its text.
            const wrong: InboundCallResponse = { overrides: { prompt: "Be brief." } };
            console.log(wrong);
            return answer;
        }
    }
    return {};
}
`;

try {
    const arg = process.argv[2];
    let tarball = arg && (/^https?:/.test(arg) ? arg : resolve(arg));
    if (!tarball) {
        const [{ filename }] = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", dir], root));
        tarball = join(dir, filename);
    }
    writeFileSync(join(dir, "package.json"), "{}");
    run("npm", ["install", "--no-audit", "--no-fund", tarball]);

    writeFileSync(join(dir, "consumer.cjs"), "require('fish-audio').FishAudioClient.name; require('fish-audio/webhooks').unwrap.name;\n");
    writeFileSync(join(dir, "consumer.mjs"), "(await import('fish-audio')).FishAudioClient.name; (await import('fish-audio/webhooks')).unwrap.name;\n");
    for (const file of ["consumer.cjs", "consumer.mjs"]) {
        run("node", [file]);
        console.log(`ok    node ${file}`);
    }

    // "neutral" resolves no Node.js built-in, so an import of one fails the build.
    writeFileSync(join(dir, "edge.mjs"), "export * from 'fish-audio/webhooks';\n");
    await build({ entryPoints: [join(dir, "edge.mjs")], bundle: true, platform: "neutral", write: false });
    console.log("ok    esbuild --platform=neutral fish-audio/webhooks");

    await checkBrowserBundles(dir);

    // .cts resolves the package's "require" types, .mts its "import" types.
    // skipLibCheck is off so that a type the package needs but does not ship fails here.
    writeFileSync(
        join(dir, "types.cts"),
        `import fishAudio = require("fish-audio");\nimport type { agents, APICreditResponse, ModelEntity, ModelSample, RealtimeSTTEvent, TTSRequest, TTSStreamErrorKind, voices } from "fish-audio";\nimport webhooks = require("fish-audio/webhooks");\nimport type { CallEndedEvent, InboundCallResponse } from "fish-audio/webhooks";\nimport type { IncomingMessage } from "node:http";\nconst { DuplexError, FishAudioClient, RealtimeEvents, RealtimeSTTError, TTSStreamError, play } = fishAudio;\nconst { isKnownEvent, unwrap, verify } = webhooks;\n${usage}`,
    );
    writeFileSync(
        join(dir, "types.mts"),
        `import { DuplexError, FishAudioClient, RealtimeEvents, RealtimeSTTError, TTSStreamError, play } from "fish-audio";\nimport type { agents, APICreditResponse, ModelEntity, ModelSample, RealtimeSTTEvent, TTSRequest, TTSStreamErrorKind, voices } from "fish-audio";\nimport { isKnownEvent, unwrap, verify, type CallEndedEvent, type InboundCallResponse } from "fish-audio/webhooks";\nimport type { IncomingMessage } from "node:http";\n${usage}`,
    );
    writeFileSync(
        join(dir, "tsconfig.json"),
        JSON.stringify({
            compilerOptions: {
                module: "nodenext",
                target: "es2022",
                strict: true,
                exactOptionalPropertyTypes: true,
                noEmit: true,
                skipLibCheck: false,
                types: ["node"],
                typeRoots: [join(root, "node_modules", "@types")],
            },
            include: ["types.cts", "types.mts"],
        }),
    );
    run("node", [join(root, "node_modules", "typescript", "bin", "tsc"), "--project", dir]);
    console.log("ok    tsc --noEmit types.cts types.mts");
} catch (error) {
    console.error(`${error.stdout ?? ""}${error.stderr ?? ""}` || error.message);
    process.exitCode = 1;
} finally {
    rmSync(dir, { recursive: true, force: true });
}

// Generated from the Fish Audio API specification. Do not edit.

import type { OpenEnum } from "../http/types.js";

export interface Agent {
    agent_id: string;
    workspace_id: string;
    name: string;
    description?: string | undefined;
    status: OpenEnum<"active" | "archived">;
    /** `live` once at least one version is published; `draft` agents cannot take sessions yet. */
    publication_state: OpenEnum<"live" | "draft">;
    public_enabled?: boolean | undefined;
    allowed_origins?: string[] | undefined;
    /** Whether public access is limited to `allowed_origins`. When false, any origin can start a public session. */
    restrict_origins?: boolean | undefined;
    /** What a visitor without an API key may override when the agent is public: `voice_id` lets it pick the voice (`overrides.voice.voice_id`), `language` the language (`overrides.voice.speaking_language`). Sessions created with an API key are not limited by this list. `first_message`, `system_prompt`, `asr.model` and `llm.fallback` are deprecated: still accepted and returned, they no longer do anything. */
    overrides_allowed?: OpenEnum<"first_message" | "system_prompt" | "voice_id" | "language" | "asr.model" | "llm.fallback">[] | undefined;
    /** Custom avatar for the agent: either a two-color gradient orb or an HTTPS image URL. Null when using the built-in default avatar. */
    avatar?: AgentOrbAvatar | AgentImageAvatar | null | undefined;
    /** The template this agent was created from, and which version of it. This is a record only: the agent is not kept in sync with later changes to the template. Null when the agent was not created from a template. Set when the agent is created and cannot be changed afterwards. */
    template: AgentTemplateRef | null;
    created_at: string;
    updated_at: string;
}

export interface AgentAnalysisConfig {
    summary?: AgentAnalysisSummaryConfig | undefined;
    data_fields?: AgentAnalysisDataField[] | undefined;
    criteria?: AgentAnalysisCriterion[] | undefined;
}

export interface AgentAnalysisCriterion {
    name: string;
    description?: string | undefined;
}

export interface AgentAnalysisCriterionInput {
    name: string;
    description?: string | undefined;
}

export interface AgentAnalysisDataField {
    name: string;
    type?: OpenEnum<"boolean" | "text" | "number" | "enum"> | undefined;
    description?: string | undefined;
    enum_options?: string[] | null | undefined;
}

export interface AgentAnalysisDataFieldInput {
    name: string;
    type?: OpenEnum<"boolean" | "text" | "number" | "enum"> | undefined;
    description?: string | undefined;
    enum_options?: string[] | null | undefined;
}

export interface AgentAnalysisPatch {
    summary?: AgentAnalysisSummaryPatch | null | undefined;
    data_fields?: AgentAnalysisDataFieldInput[] | null | undefined;
    criteria?: AgentAnalysisCriterionInput[] | null | undefined;
}

export interface AgentAnalysisSummaryConfig {
    enabled?: boolean | undefined;
    prompt?: string | null | undefined;
    language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | undefined;
}

export interface AgentAnalysisSummaryPatch {
    enabled?: boolean | undefined;
    prompt?: string | null | undefined;
    language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | undefined;
}

/**
 * The asr section as the public API reads it: without the console-only
 * noise cancellation and speaker label switches.
 */
export interface AgentAsrConfig {
    model?: OpenEnum<"deepgram:nova-3" | "elevenlabs:scribe_v2_realtime" | "elevenlabs:scribe_v2_medical" | "fish_audio:transcribe-stream-1" | "fish_audio:transcribe-stream-2" | "fish_audio:transcribe-stream-1-dev"> | undefined;
    multilingual?: boolean | undefined;
    /** Enforces voice.speaking_language whatever multilingual says: speech recognized as another language reaches the agent as [unintelligible speech]. Language is detected per utterance, so a short or heavily accented phrase in the speaking language can occasionally be detected as another language and replaced too. With deepgram:nova-3, speech in another language is usually not transcribed at all. Only enable it when you explicitly need to stop the agent from understanding other languages. */
    strict_language?: boolean | undefined;
    keyterms?: string[] | undefined;
}

export interface AgentAsrPatch {
    model?: OpenEnum<"deepgram:nova-3" | "elevenlabs:scribe_v2_realtime" | "elevenlabs:scribe_v2_medical" | "fish_audio:transcribe-stream-1" | "fish_audio:transcribe-stream-2" | "fish_audio:transcribe-stream-1-dev"> | null | undefined;
    multilingual?: boolean | null | undefined;
    /** Enforces voice.speaking_language whatever multilingual says: speech recognized as another language reaches the agent as [unintelligible speech]. Language is detected per utterance, so a short or heavily accented phrase in the speaking language can occasionally be detected as another language and replaced too. With deepgram:nova-3, speech in another language is usually not transcribed at all. Only enable it when you explicitly need to stop the agent from understanding other languages. */
    strict_language?: boolean | null | undefined;
    keyterms?: string[] | null | undefined;
}

/**
 * The agent's own backchannels, on a speech engine that makes them. Named
 * for what the agent does, not for the engine, so the next engine that
 * backchannels reads the same object.
 */
export interface AgentBackchannelConfig {
    /** Whether the agent backchannels. Default true. false turns them off: the agent may still add one now and then, and the first sound after the caller stops can come a little later. */
    enabled?: boolean | undefined;
    /** How readily the agent backchannels, a whole number from 1 (rarely) to 10 (at nearly every pause). null (default): the speech engine's own setting, 6 on live3. Send null to go back to it. Not used while enabled is false. */
    strength?: number | null | undefined;
}

export interface AgentBackchannelPatch {
    /** Whether the agent backchannels. Default true. false turns them off: the agent may still add one now and then, and the first sound after the caller stops can come a little later. */
    enabled?: boolean | null | undefined;
    /** How readily the agent backchannels, a whole number from 1 (rarely) to 10 (at nearly every pause). null (default): the speech engine's own setting, 6 on live3. Send null to go back to it. Not used while enabled is false. */
    strength?: number | null | undefined;
}

export interface AgentBackgroundSound {
    _id: string;
    name: string;
    duration_seconds: number;
    size_bytes: number;
    created_at: string;
}

export interface AgentBackgroundSoundConfig {
    preset?: OpenEnum<"off" | "office" | "call_center" | "restaurant" | "cafe" | "city_street" | "phone_line" | "phone_line_digital" | "custom"> | undefined;
    volume?: number | undefined;
    custom_asset_id?: string | null | undefined;
}

/**
 * Write shape: replaces voice.background_sound as a whole (AgentVoicePatch
 * null resets to the default). Strict, unlike the read model: a bad pairing
 * 422s instead of silently falling back.
 */
export interface AgentBackgroundSoundPayload {
    preset?: OpenEnum<"off" | "office" | "call_center" | "restaurant" | "cafe" | "city_street" | "phone_line" | "phone_line_digital" | "custom"> | undefined;
    volume?: number | undefined;
    custom_asset_id?: string | null | undefined;
}

export interface AgentBackgroundSoundPreview {
    url: string;
    expires_at: string;
}

export interface AgentConfig {
    agent_id: string;
    /** Opaque content hash of this configuration as stored. On a draft it is the config_hash the next publish gives the version, so it equals the live version's config_hash when nothing is unpublished. Pass it to Publish Agent as expected_config_hash. */
    config_hash: string;
    /** What runs the agent's voice calls. pipeline, the default, chains the agent's speech recognition (asr), language model (llm) and speech model (voice.engine). realtime puts Fish Audio's realtime voice model, realtime-1-mini, on the call. One model listens, takes turns, writes the replies and speaks them in the agent's voice (voice.voice_id), with the agent's prompt and tools. Under realtime the agent keeps its llm, asr, voice.engine, voice.tts_model and turn-taking settings. They do not act on a realtime call and run the agent's text conversations, its tests and the calls the realtime model does not take. It runs sessions in every language. A call it cannot take runs as pipeline with the agent's text-to-speech model. Knowledge base documents are not used on realtime calls. */
    mode?: OpenEnum<"pipeline" | "realtime"> | undefined;
    prompt: AgentPromptConfigView;
    voice: AgentVoiceConfig;
    asr: AgentAsrConfig;
    conversation: AgentConversationConfig;
    tools: AgentToolsConfig;
    webhooks: AgentWebhooksConfig;
    knowledge_base: AgentKnowledgeBaseConfig;
    analysis: AgentAnalysisConfig;
    guardrails: AgentGuardrailsConfig;
    context: AgentContextConfig;
    llm: AgentLLMConfigRedacted;
    variables?: AgentVariablesConfig | undefined;
    updated_at: string;
}

export interface AgentConfigPatch {
    /** What runs the agent's voice calls. pipeline, the default, chains the agent's speech recognition (asr), language model (llm) and speech model (voice.engine). realtime puts Fish Audio's realtime voice model, realtime-1-mini, on the call. One model listens, takes turns, writes the replies and speaks them in the agent's voice (voice.voice_id), with the agent's prompt and tools. Under realtime the agent keeps its llm, asr, voice.engine, voice.tts_model and turn-taking settings. They do not act on a realtime call and run the agent's text conversations, its tests and the calls the realtime model does not take. It runs sessions in every language. A call it cannot take runs as pipeline with the agent's text-to-speech model. Knowledge base documents are not used on realtime calls. */
    mode?: OpenEnum<"pipeline" | "realtime"> | null | undefined;
    prompt?: AgentPromptPatch | null | undefined;
    voice?: AgentVoicePatch | null | undefined;
    asr?: AgentAsrPatch | null | undefined;
    conversation?: AgentConversationPatch | null | undefined;
    tools?: AgentToolsPatch | null | undefined;
    webhooks?: AgentWebhooksPatch | null | undefined;
    knowledge_base?: AgentKnowledgeBasePatch | null | undefined;
    analysis?: AgentAnalysisPatch | null | undefined;
    guardrails?: AgentGuardrailsPatch | null | undefined;
    context?: AgentContextPatch | null | undefined;
    llm?: AgentLLMPatch | null | undefined;
    /** Default values for the {{placeholders}} in the configured text, used when the session supplies none (the map replaces as a whole), and on_missing for a placeholder with neither: keep leaves it as written (default), empty renders it as empty text, reject refuses the session. */
    variables?: AgentVariablesPatch | null | undefined;
}

/**
 * Facts the platform tells the agent on its own, one switch per fact.
 * The same mechanism as a guardrail with the opposite sign: a guardrail is
 * a prompt addition that constrains, a context switch is one that informs.
 */
export interface AgentContextConfig {
    current_time?: boolean | undefined;
}

export interface AgentContextPatch {
    current_time?: boolean | null | undefined;
}

export interface AgentConversationConfig {
    max_duration_seconds?: number | undefined;
    response_wait_ms?: number | undefined;
    eagerness?: OpenEnum<"relaxed" | "balanced" | "eager"> | undefined;
    response_max_wait_ms?: number | null | undefined;
    interruptible?: boolean | undefined;
    /** How much caller speech counts as an interruption while the agent speaks. With `low` the agent stops only for a firm, worded interjection and talks through background noise and short acknowledgements. `balanced` (default) interrupts on normal speech. With `high` the agent stops on the caller's first word. With `immediate` the agent stops at the caller's first sound, so backchannels such as "okay" and "yeah" stop it too, and it picks up where it stopped when the caller was only backchanneling or did not take the turn. `immediate` is only available to teams it has been enabled for, other teams get a 403 when they set it. */
    interruption_sensitivity?: OpenEnum<"low" | "balanced" | "high" | "immediate"> | undefined;
    interruption_ignore_phrases?: string[] | undefined;
    /** The agent's backchannels: a short "mm-hmm" or "okay" when the caller pauses. Applies to speech engines that backchannel, which is live3 today, and is ignored on the others. */
    backchannel?: AgentBackchannelConfig | undefined;
    speculative_response?: boolean | undefined;
    /** Silence follow-ups: whether the agent speaks up while the caller stays silent, when, what it says, and what happens after the last follow-up. */
    reengage?: AgentReengageConfig | undefined;
    hangup_after_seconds?: number | undefined;
    /** What the agent says before a silence hangup. `off` (default) hangs up without a word, `generated` says a short goodbye, `fixed` says hangup_farewell_message. A `fixed` mode with an empty message falls back to `generated`. If the caller speaks during the goodbye, the call goes on. */
    hangup_farewell_mode?: OpenEnum<"generated" | "fixed" | "off"> | undefined;
    /** The goodbye said verbatim in the `fixed` hangup_farewell_mode, at most 500 characters. `{{variable}}` placeholders are filled in for each session. "" clears it. */
    hangup_farewell_message?: string | undefined;
    record_audio?: boolean | undefined;
    timezone?: string | undefined;
    transfer_destinations?: AgentTransferDestination[] | undefined;
    transfer_refuse_questions?: boolean | undefined;
    outbound?: AgentOutboundConfig | null | undefined;
    keypad_menu?: AgentKeypadMenu | undefined;
    keypad_input?: AgentKeypadInput | undefined;
    /** Echo guard. For the first 3 seconds after the agent first starts talking in a call, the caller cannot interrupt it and anything the caller says while the agent is talking is not heard. This stops the agent's own voice, echoing back from a speakerphone or laptop, from cutting it off. Per channel: true on, false off, null uses the default (on for web_voice and phone_inbound, off for phone_outbound). */
    echo_guard?: AgentEchoGuard | null | undefined;
    /** Turn detector: how the agent decides the caller has finished speaking, so it can answer. Applies to agents whose `voice.engine` is `fish_tts`. It has no effect when `asr.model` is a Fish realtime model (`fish_audio:transcribe-stream-1` or `fish_audio:transcribe-stream-2`), which detects the end of the turn itself. */
    turn_detector?: AgentTurnDetector | null | undefined;
}

export interface AgentConversationPatch {
    max_duration_seconds?: number | null | undefined;
    response_wait_ms?: number | null | undefined;
    eagerness?: OpenEnum<"relaxed" | "balanced" | "eager"> | null | undefined;
    response_max_wait_ms?: number | null | undefined;
    interruptible?: boolean | null | undefined;
    /** How much caller speech counts as an interruption while the agent speaks. With `low` the agent stops only for a firm, worded interjection and talks through background noise and short acknowledgements. `balanced` (default) interrupts on normal speech. With `high` the agent stops on the caller's first word. With `immediate` the agent stops at the caller's first sound, so backchannels such as "okay" and "yeah" stop it too, and it picks up where it stopped when the caller was only backchanneling or did not take the turn. `immediate` is only available to teams it has been enabled for, other teams get a 403 when they set it. */
    interruption_sensitivity?: OpenEnum<"low" | "balanced" | "high" | "immediate"> | null | undefined;
    interruption_ignore_phrases?: string[] | null | undefined;
    /** The agent's backchannels: a short "mm-hmm" or "okay" when the caller pauses. Applies to speech engines that backchannel, which is live3 today, and is ignored on the others. Fields you leave out keep their value. */
    backchannel?: AgentBackchannelPatch | null | undefined;
    speculative_response?: boolean | null | undefined;
    /** Silence follow-ups: whether the agent speaks up while the caller stays silent, when, what it says, and what happens after the last follow-up. Fields you send replace the stored value, fields you leave out are kept. */
    reengage?: AgentReengagePatch | null | undefined;
    hangup_after_seconds?: number | null | undefined;
    /** What the agent says before a silence hangup. `off` (default) hangs up without a word, `generated` says a short goodbye, `fixed` says hangup_farewell_message. A `fixed` mode with an empty message falls back to `generated`. If the caller speaks during the goodbye, the call goes on. */
    hangup_farewell_mode?: OpenEnum<"generated" | "fixed" | "off"> | null | undefined;
    /** The goodbye said verbatim in the `fixed` hangup_farewell_mode, at most 500 characters. `{{variable}}` placeholders are filled in for each session. "" clears it. */
    hangup_farewell_message?: string | null | undefined;
    record_audio?: boolean | null | undefined;
    timezone?: string | null | undefined;
    transfer_destinations?: AgentTransferDestinationPatch[] | null | undefined;
    transfer_refuse_questions?: boolean | null | undefined;
    outbound?: AgentOutboundPatch | null | undefined;
    keypad_menu?: AgentKeypadMenuPatch | null | undefined;
    keypad_input?: AgentKeypadInputPatch | null | undefined;
    /** Echo guard. For the first 3 seconds after the agent first starts talking in a call, the caller cannot interrupt it and anything the caller says while the agent is talking is not heard. This stops the agent's own voice, echoing back from a speakerphone or laptop, from cutting it off. Per channel: true on, false off, null uses the default (on for web_voice and phone_inbound, off for phone_outbound). Channels you send replace the stored value, null on a channel resets it to the default, channels you leave out are kept. null resets every channel. */
    echo_guard?: AgentEchoGuardPatch | null | undefined;
    /** Turn detector: how the agent decides the caller has finished speaking, so it can answer. Applies to agents whose `voice.engine` is `fish_tts`. It has no effect when `asr.model` is a Fish realtime model (`fish_audio:transcribe-stream-1` or `fish_audio:transcribe-stream-2`), which detects the end of the turn itself. Fields you send replace the stored values, fields you leave out are kept. null on a field, or for the whole object, goes back to the default, which the response reports. */
    turn_detector?: AgentTurnDetectorPatch | null | undefined;
}

export interface AgentCreatePayload {
    /** Guard creation against a changed default workspace. A mismatch returns 409 before writing. */
    expected_workspace_id?: string | null | undefined;
    /** Optional random 32-character lowercase hex transfer ID. Reuse for retries. Only one agent can be created for this ID per team. Replays return 409. After a timeout, GET the first 32 hex digits of SHA-256 of the UTF-8 string agent-import-v1:{team_id}:{import_id} as the agent ID and verify the draft. */
    import_id?: string | null | undefined;
    name: string;
    description?: string | undefined;
    /** Start from a published template. The agent's config is laid in this order, each layer over the one before: the platform defaults, the template's `config` in `template.language`, then this request's `config` (a setting you send replaces the template's setting, a list replaces the whole list, `variables.defaults` replaces the whole map, and `llm.custom`, `llm.fallback` and `webhooks.conversation_init` are replaced whole; a `null` means what it means in the config PATCH, which is to leave the template's value except where the PATCH clears the setting). The field values in `template.fields` are written into `variables.defaults` last, key by key. The result goes through the same checks as a `config` sent without a template, before anything is created. The agent records `{key, version}` and returns it as `template`. The console's own rules (speaking language, engine, voice, opener mode, summary language) are not added: write them in `config`. The template's test cases are not created. */
    template?: AgentCreateTemplate | null | undefined;
    /** Optional initial draft configuration, applied atop the platform defaults (and atop the template's config, when `template` is sent); one call provisions a fully configured agent. */
    config?: AgentConfigPatch | null | undefined;
    /** Optional custom avatar for the agent: either a two-color gradient orb or an HTTPS image URL. Omit or send null for the default avatar. */
    avatar?: AgentOrbAvatar | AgentImageAvatar | null | undefined;
}

/**
 * The template to start a new agent from. The server lays the template's
 * config for one conversation language under the request's `config`, and
 * records the template on the agent.
 */
export interface AgentCreateTemplate {
    /** Key of a published template, as `GET /v1/agent/templates` lists it. An unknown or unpublished key is a 422. */
    key: string;
    /** The template version you read. Optional. Only the latest version is supported for now: when sent it must equal the template's current version, else 409 with the current version in the message. Reading and creating from an earlier version will be supported later. */
    version?: number | null | undefined;
    /** The conversation language whose content of the template is used. Default `"en"`. A language the template has no content in is a 422 that lists the ones it has. */
    language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | null | undefined;
    /** Values for the fields the template declares (`GET /v1/agent/templates/{key}` lists them), by field key. A key the template does not declare is a 422, and so is a required field that is missing or only whitespace. Each value is written into `config.variables.defaults` under its key, over the default of the same name; an optional field left out is written as an empty string, so its `{{placeholder}}` renders as empty text. */
    fields?: Record<string, string> | null | undefined;
}

/**
 * Result of testing a custom LLM endpoint. A problem with your endpoint is
 * reported here, not as an HTTP error: `error` explains it and `type` and
 * `reason` name it.
 */
export interface AgentCustomLLMTestResult {
    /** HTTP status your endpoint returned; null when it was never reached. */
    status_code?: number | null | undefined;
    /** True when your endpoint streamed at least one chunk with text or a tool call. */
    streams_content?: boolean | undefined;
    /** Number of the agent's tools included in the request, in OpenAI function format. */
    tools_sent?: number | undefined;
    /** Number of distinct tool calls your endpoint streamed back. */
    tool_calls_returned?: number | undefined;
    /** Milliseconds from sending the request to the first chunk with text or a tool call; null when none arrived. */
    ttft_ms?: number | null | undefined;
    /** Total test time in milliseconds. */
    latency_ms: number;
    /** Readable explanation when the test failed; null on success. It is written for people and may change, so branch on `type` and `reason` instead. */
    error?: string | null | undefined;
    /** Kind of failure, with the same values as `type` in a session's `llm_endpoint_errors`: `http_error` (your endpoint answered with a non-2xx status), `timeout`, `connection_error` (no answer) or `invalid_response` (a 2xx reply that was not usable). Null when the test succeeded. */
    type?: OpenEnum<"http_error" | "timeout" | "connection_error" | "invalid_response"> | null | undefined;
    /** Detail for `connection_error` and `invalid_response`, with the same values as `reason` in `llm_endpoint_errors`. For `connection_error`: `dns_failed`, `connection_refused`, `connection_reset`, `tls_failed`, `address_not_allowed` (an address Fish does not call) or `unknown`. For `invalid_response`: `not_event_stream` (the reply was not a stream), `empty_reply` (no text and no tool call) or `unknown` (the stream carried an error). Null otherwise. */
    reason?: OpenEnum<"dns_failed" | "connection_refused" | "connection_reset" | "tls_failed" | "address_not_allowed" | "not_event_stream" | "stream_incomplete" | "empty_reply" | "refused" | "unknown"> | null | undefined;
}

/** An agent's data retention setting together with the team policy that bounds it. */
export interface AgentDataRetention {
    /** The agent ID. */
    agent_id: string;
    /** The agent's configured retention in hours. Null follows the team default. 0 deletes session content right after each call. */
    hours: number | null;
    /** The retention in hours applied to new sessions after enforcing the team policy. Null means content is kept indefinitely. */
    effective_hours: number | null;
    /** The team policy that determines defaults and allowed bounds. */
    policy: AgentDataRetentionPolicy;
}

/** The team policy bounding how long an agent may keep session content. */
export interface AgentDataRetentionPolicy {
    /** Whether the team has Zero Data Retention enabled. */
    zero_data_retention: boolean;
    /** The team's default retention in hours when an agent leaves `hours` as null. Null means content is kept indefinitely. */
    default_hours: number | null;
    /** Shortest retention in hours an agent may choose. 0 deletes session content right after each call. */
    min_hours: number;
    /** Longest retention in hours an agent may choose under the team's current policy. */
    max_hours: number;
}

export interface AgentDataRetentionUpdatePayload {
    /** Data retention duration in integer hours, bounded by `policy.min_hours` and `policy.max_hours`. Pass `0` to delete session content right after each call, or `null` to reset the agent to the team default. */
    hours: number | null;
}

export interface AgentDataRetentionUpdateResult {
    /** The agent ID. */
    agent_id: string;
    /** The agent's configured retention in hours. Null follows the team default. 0 deletes session content right after each call. */
    hours: number | null;
    /** The retention in hours applied to new sessions after enforcing the team policy. Null means content is kept indefinitely. */
    effective_hours: number | null;
    /** The team policy that determines defaults and allowed bounds. */
    policy: AgentDataRetentionPolicy;
    /** Number of existing unpurged sessions whose retention this change shortened. Their content is deleted once the new period has passed since each call ended. */
    rescheduled_sessions?: number | undefined;
}

/** One change of the live version. */
export interface AgentDeployment {
    deployment_id: string;
    /** `publish`: a published draft became a new version and went live. `rollback`: the live version moved to an existing version. */
    action: OpenEnum<"publish" | "rollback">;
    /** The version that went live. */
    version_number: number;
    /** The version that was live before; null on the first publish. */
    previous_version_number?: number | null | undefined;
    /** Where the change was made. `unknown` marks changes from before deployments were recorded. */
    source: OpenEnum<"console" | "api" | "unknown">;
    /** The `reason` given on a rollback; null otherwise. */
    reason?: string | null | undefined;
    created_at: string;
}

export interface AgentDisclosureClip {
    _id: string;
    name: string;
    duration_seconds: number;
    size_bytes: number;
    created_at: string;
}

export interface AgentDisclosureConfig {
    /** `off` (default): no notice. `text`: the agent says `text`. `audio`: the clip named by `audio_asset_id` is played. */
    mode?: OpenEnum<"off" | "text" | "audio"> | undefined;
    /** With `mode` `text`, the words the agent says. With `mode` `audio`, what the clip says, which is what the transcript shows. Takes `{{variables}}` like `first_message`. Required when `mode` is `text` or `audio`. Up to 2,000 characters. */
    text?: string | undefined;
    /** `text` mode: the voice the notice is said in. A Voice Library voice or one of your clones by id, or one of the live3 speech model's own voices by its lowercase name (clara, nora, owen, marco, milo, jonah, harper, patricia, maddie, ethan, tyler, brianna), whatever `voice.engine` is: the notice is then said in that voice's Voice Library counterpart. `null` (default): the agent's voice. An id your workspace cannot use is rejected with 422, as `voice.voice_id` is, when the notice starts to use it. */
    voice_id?: string | null | undefined;
    /** `text` mode: speaking rate of the notice, 0.5 to 2.0. It takes the place of `voice.speed` for the notice, it does not multiply it. `null` (default): `voice.speed`. */
    speed?: number | null | undefined;
    /** `audio` mode: the id of a clip uploaded through `POST /v1/agent/disclosure-clips`. Required when `mode` is `audio`. If the clip is deleted, the agent says no notice until another clip is set. */
    audio_asset_id?: string | null | undefined;
}

export interface AgentDisclosurePatch {
    /** `off` (default): no notice. `text`: the agent says `text`. `audio`: the clip named by `audio_asset_id` is played. */
    mode?: OpenEnum<"off" | "text" | "audio"> | null | undefined;
    /** With `mode` `text`, the words the agent says. With `mode` `audio`, what the clip says, which is what the transcript shows. Takes `{{variables}}` like `first_message`. Required when `mode` is `text` or `audio`. Up to 2,000 characters. */
    text?: string | null | undefined;
    /** `text` mode: the voice the notice is said in. A Voice Library voice or one of your clones by id, or one of the live3 speech model's own voices by its lowercase name (clara, nora, owen, marco, milo, jonah, harper, patricia, maddie, ethan, tyler, brianna), whatever `voice.engine` is: the notice is then said in that voice's Voice Library counterpart. `null` (default): the agent's voice. An id your workspace cannot use is rejected with 422, as `voice.voice_id` is, when the notice starts to use it. */
    voice_id?: string | null | undefined;
    /** `text` mode: speaking rate of the notice, 0.5 to 2.0. It takes the place of `voice.speed` for the notice, it does not multiply it. `null` (default): `voice.speed`. */
    speed?: number | null | undefined;
    /** `audio` mode: the id of a clip uploaded through `POST /v1/agent/disclosure-clips`. Required when `mode` is `audio`. If the clip is deleted, the agent says no notice until another clip is set. */
    audio_asset_id?: string | null | undefined;
}

/** Echo guard per call channel: true on, false off, null uses the default. */
export interface AgentEchoGuard {
    /** Voice calls in a browser or app (web widget, SDK, test calls). Null uses the default (on). */
    web_voice?: boolean | null | undefined;
    /** Inbound phone calls. Null uses the default (on). */
    phone_inbound?: boolean | null | undefined;
    /** Outbound phone calls. Null uses the default (off). */
    phone_outbound?: boolean | null | undefined;
}

export interface AgentEchoGuardPatch {
    /** Voice calls in a browser or app (web widget, SDK, test calls). Null uses the default (on). */
    web_voice?: boolean | null | undefined;
    /** Inbound phone calls. Null uses the default (on). */
    phone_inbound?: boolean | null | undefined;
    /** Outbound phone calls. Null uses the default (off). */
    phone_outbound?: boolean | null | undefined;
}

export interface AgentGuardrailsConfig {
    focus?: boolean | undefined;
    manipulation?: boolean | undefined;
    pre_tool_speech?: boolean | undefined;
}

export interface AgentGuardrailsPatch {
    focus?: boolean | null | undefined;
    manipulation?: boolean | null | undefined;
    pre_tool_speech?: boolean | null | undefined;
}

export interface AgentImageAvatar {
    type: "image";
    /** HTTPS image URL displayed in place of the default avatar (`https://` only, no embedded credentials or whitespace, up to 2,048 characters). */
    url: string;
}

/**
 * An integration connection mounted on the agent, as it was when it was
 * mounted. Read-only here: mount and unmount through the connection.
 */
export interface AgentIntegration {
    /** The integration connection this mount uses. Read the connection for its live status; a mount keeps listing a connection that has since failed or been revoked. */
    connection_id: string;
    /** Which provider the connection belongs to, e.g. `calcom`. */
    provider_key: string;
    /** The connection's name when it was mounted (a rename refreshes it on the draft). Part of the mount snapshot, not a live read. */
    connection_name: string;
    /** The provider account's email when it was mounted. Part of the mount snapshot, not a live read. */
    account_email: string;
    /** The provider tools the agent may call through this mount. */
    enabled_tools: string[];
    /** Whether the agent confirms with the caller before a tool that creates, changes or deletes something. */
    confirm_before_write: boolean;
    /** Whether the agent says a short line while one of this mount's tools runs. `off` is also what a mount made before the setting existed reads as. */
    pre_tool_speech: AgentIntegrationPreToolSpeech;
    /** This mount's overrides of the connection's settings, as set when mounted. No credentials are stored here. */
    settings: Record<string, unknown>;
}

export interface AgentIntegrationAttachment {
    connection_id: string;
    provider_key: string;
    connection_name: string;
    account_email: string;
    status?: OpenEnum<"active" | "refresh_failed" | "revoked" | "credential_invalid"> | null | undefined;
    enabled_tools: string[];
    confirm_before_write: boolean;
    /** What the caller hears as one of this attachment's tools starts, one setting for all of them. `auto` (the default for a new attachment): the platform decides for each call whether a line is worth saying, and the model writes the line when one is said. `off`: nothing (what an attachment made before this field reads as). */
    pre_tool_speech: AgentIntegrationPreToolSpeech;
    settings: Record<string, unknown>;
    agent_id: string;
}

/**
 * An integration attachment's setting, the same shape as a tool's so both
 * can grow the same options. No `static`: there is no line to say.
 */
export interface AgentIntegrationPreToolSpeech {
    mode: OpenEnum<"auto" | "off">;
}

/**
 * Keypad input for phone calls: digits the caller types during the
 * conversation reach the agent as one user turn, ended by `terminator` or
 * by a pause of `inter_digit_timeout_seconds` (`none`: the pause only).
 */
export interface AgentKeypadInput {
    enabled?: boolean | undefined;
    terminator?: OpenEnum<"#" | "*" | "none"> | undefined;
    inter_digit_timeout_seconds?: number | undefined;
}

export interface AgentKeypadInputPatch {
    enabled?: boolean | undefined;
    terminator?: OpenEnum<"#" | "*" | "none"> | undefined;
    inter_digit_timeout_seconds?: number | undefined;
}

/**
 * Keypad menu for inbound phone calls. Before the agent's first turn it
 * speaks `prompt` in the agent's voice, collects one key press (or, with
 * `accept_speech`, the option's value said aloud) and stores the chosen
 * option's `value` in the dynamic variable named by `variable`. The system
 * prompt, first message, transfer texts, farewell and webhook tools can use
 * `{{variable}}` to act on the choice. Outbound calls, web, API and test
 * sessions skip the menu, and the variable renders from its default.
 */
export interface AgentKeypadMenu {
    enabled?: boolean | undefined;
    prompt?: string | undefined;
    options?: AgentKeypadMenuOption[] | undefined;
    accept_speech?: boolean | undefined;
    variable?: string | undefined;
    no_input_timeout_seconds?: number | undefined;
    max_attempts?: number | undefined;
    retry_message?: string | undefined;
    fallback_value?: string | undefined;
}

export interface AgentKeypadMenuOption {
    key?: string | undefined;
    value?: string | undefined;
}

export interface AgentKeypadMenuOptionPatch {
    key: string;
    value: string;
}

export interface AgentKeypadMenuPatch {
    enabled?: boolean | undefined;
    prompt?: string | undefined;
    options?: AgentKeypadMenuOptionPatch[] | undefined;
    accept_speech?: boolean | undefined;
    variable?: string | undefined;
    no_input_timeout_seconds?: number | undefined;
    max_attempts?: number | undefined;
    retry_message?: string | undefined;
    fallback_value?: string | undefined;
}

export interface AgentKnowledgeBaseConfig {
    enabled?: boolean | undefined;
    knowledge_source_ids?: string[] | undefined;
    /** Read-only: one entry per attached knowledge source, in knowledge_source_ids order, with the name, file name, pinned revision_number, chunk count and size stored in this config. Not accepted on write: to send a GET knowledge_base back in PATCH, drop this field first, or the request is rejected with 422. */
    knowledge_sources?: AgentKnowledgeSourceSnapshot[] | undefined;
}

export interface AgentKnowledgeBasePatch {
    /** Whether the agent retrieves from its attached sources. Defaults to true when omitted alongside a non-empty knowledge_source_ids; send false explicitly to attach sources without using them yet. */
    enabled?: boolean | null | undefined;
    /** Replaces the attached knowledge sources wholesale. Every id must be an existing knowledge source visible to the agent, else 422: a workspace knowledge source, or this agent's own private one. Another agent's private knowledge source is refused. Leaving a private id out only unmounts it from the draft; it is not deleted. To delete it, use `DELETE /v1/agent/knowledge-sources/{source_id}`. The read-only knowledge_sources field returned by GET is not accepted here: remove it before sending a GET knowledge_base back. */
    knowledge_source_ids?: string[] | null | undefined;
}

export interface AgentKnowledgeSourceSnapshot {
    knowledge_source_id: string;
    name?: string | undefined;
    file_name?: string | undefined;
    /** The revision this config pins. On the draft it is the source's current revision as of the last save; on a published version it is the revision frozen at publish time. */
    revision_number?: number | undefined;
    chunk_count?: number | undefined;
    size_bytes?: number | undefined;
    /** True for a source imported from a web page whose `refresh_frequency` was `daily` or `weekly` when this config was saved. Sessions of this config then use the source's newest revision, not `revision_number`: a page that was refreshed needs no publish. A session keeps the revision it started with. Turning the automatic refresh on or off is a change to the draft like any other, and reaches live sessions with the next publish. */
    follows_latest?: boolean | undefined;
}

export interface AgentLLMConfigRedacted {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "fishaudio/realtime-1-mini" | "anthropic/claude-haiku-5.5" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast" | "google/gemma-4-26b-a4b-it"> | undefined;
    custom?: AgentLLMCustomConfigRedacted | null | undefined;
    fallback?: AgentLLMFallbackRedacted | undefined;
}

export interface AgentLLMCustomConfig {
    base_url: string;
    model: string;
    /** Sent to your endpoint as the Authorization bearer token; write-only, reads return null. Required when introducing `custom`; omit to keep the stored key when updating. */
    api_key?: string | null | undefined;
    /** Extra headers sent on every request to your endpoint, such as `x-vercel-protection-bypass`. Reads return the stored map. Omit to keep the stored headers, `{}` clears them. */
    headers?: Record<string, string> | null | undefined;
    /** Milliseconds each request waits for your endpoint to start its response (the response headers, not the first token), 1000 to 60000. Past it the request fails as a `timeout` and is sent once more; once the response has started nothing limits it. Default 10000 (10 seconds). Omit to keep the stored value; send 10000 to go back to the default. With `llm.fallback.mode` `manual` the endpoint's `llm.fallback.primary.ttft_timeout_ms` applies instead. */
    response_timeout_ms?: number | null | undefined;
}

/**
 * Read entity: the stored api_key never leaves the collection. The headers
 * read back as stored, like the non-credential headers of a webhook tool.
 */
export interface AgentLLMCustomConfigRedacted {
    base_url: string;
    model: string;
    api_key?: null | undefined;
    headers?: Record<string, string> | null | undefined;
    /** Milliseconds each request waits for your endpoint to start its response. Null: the default, 10000 ms (10 seconds). */
    response_timeout_ms?: number | null | undefined;
}

/** @deprecated use `AgentLLMCustomConfig`. */
export type AgentLLMCustomPayload = AgentLLMCustomConfig;

export interface AgentLLMFallback {
    mode: OpenEnum<"platform" | "manual" | "off">;
    /** Fallback models in order, 1 to 3. Only with mode `manual`. */
    models?: AgentLLMFallbackModel[] | null | undefined;
    /** The agent's own model's timeouts. Only with mode `manual`. */
    primary?: AgentLLMTimeoutsPayload | null | undefined;
}

export interface AgentLLMFallbackModel {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "fishaudio/realtime-1-mini" | "anthropic/claude-haiku-5.5" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast" | "google/gemma-4-26b-a4b-it"> | null | undefined;
    /** A customer endpoint, with the same rules as `llm.custom`. Omit `api_key` to keep the stored key of the fallback with the same `base_url` and `model`. */
    custom?: AgentLLMCustomConfig | null | undefined;
    /** Milliseconds the model gets to start its reply (first text or tool call). Past it, the reply moves to the next fallback model. Not set: defaults to 5000 ms (5 seconds). */
    ttft_timeout_ms?: number | null | undefined;
    /** Milliseconds the model gets to finish its reply. Past it, a reply nothing of which was spoken yet moves to the next fallback model; one already being spoken fails like any failed reply. At least `ttft_timeout_ms` when both are set. Not set: no limit. */
    total_timeout_ms?: number | null | undefined;
    /** First entry only: request this model together with the agent's own model. Both requests bill their tokens. */
    parallel?: AgentLLMParallelPayload | null | undefined;
}

/** @deprecated use `AgentLLMFallbackModel`. */
export type AgentLLMFallbackModelPayload = AgentLLMFallbackModel;

export interface AgentLLMFallbackModelRedacted {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "fishaudio/realtime-1-mini" | "anthropic/claude-haiku-5.5" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast" | "google/gemma-4-26b-a4b-it"> | null | undefined;
    custom?: AgentLLMCustomConfigRedacted | null | undefined;
    ttft_timeout_ms?: number | null | undefined;
    total_timeout_ms?: number | null | undefined;
    parallel?: AgentLLMParallel | null | undefined;
}

/** @deprecated use `AgentLLMFallback`. */
export type AgentLLMFallbackPayload = AgentLLMFallback;

export interface AgentLLMFallbackRedacted {
    mode?: OpenEnum<"platform" | "manual" | "off"> | undefined;
    models?: AgentLLMFallbackModelRedacted[] | null | undefined;
    primary?: AgentLLMTimeouts | null | undefined;
}

export interface AgentLLMParallel {
    kick_in_ms?: number | undefined;
}

export interface AgentLLMParallelPayload {
    /** The agent's own model keeps the reply if its first token comes within this many milliseconds; past it, this fallback's reply is used. The other request is cancelled. */
    kick_in_ms?: number | undefined;
}

export interface AgentLLMPatch {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "fishaudio/realtime-1-mini" | "anthropic/claude-haiku-5.5" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast" | "google/gemma-4-26b-a4b-it"> | null | undefined;
    /** Your own OpenAI-compatible endpoint; mutually exclusive with `model`, explicit null reverts to the platform model. It has no fallback by default: if it keeps failing, the call ends. To have other models answer, set `fallback` to mode `manual` with `models`. */
    custom?: AgentLLMCustomConfig | null | undefined;
    /** What the agent tries after its model fails. `platform` (default): the platform's built-in fallback for platform models, none for `custom`. `manual`: `models` in order. `off`: no other model. Replaces the whole fallback; null means `platform`. */
    fallback?: AgentLLMFallback | null | undefined;
}

/** How long one model gets per reply (manual only), read model. */
export interface AgentLLMTimeouts {
    ttft_timeout_ms?: number | null | undefined;
    total_timeout_ms?: number | null | undefined;
}

/**
 * The agent's own model's timeouts, write model. Unset ttft_timeout_ms =
 * 5000 ms (5 seconds); unset total_timeout_ms = no limit. The two are compared
 * only when both are set.
 */
export interface AgentLLMTimeoutsPayload {
    /** Milliseconds the model gets to start its reply (first text or tool call). Past it, the reply moves to the next fallback model. Not set: defaults to 5000 ms (5 seconds). */
    ttft_timeout_ms?: number | null | undefined;
    /** Milliseconds the model gets to finish its reply. Past it, a reply nothing of which was spoken yet moves to the next fallback model; one already being spoken fails like any failed reply. At least `ttft_timeout_ms` when both are set. Not set: no limit. */
    total_timeout_ms?: number | null | undefined;
}

export interface AgentOrbAvatar {
    type: "orb";
    /** Primary orb gradient color as a 6-digit hex value (e.g. `#7cc4ff`). */
    color_1: string;
    /** Secondary orb gradient color as a 6-digit hex value (e.g. `#0a3f8f`). */
    color_2: string;
}

/**
 * Settings for outbound phone calls. `voicemail_detection` is the one in
 * use. `amd_enabled` and `voicemail` are deprecated (2026-09-07), kept for
 * compatibility only, and no longer change call behavior.
 */
export interface AgentOutboundConfig {
    amd_enabled?: boolean | undefined;
    voicemail?: AgentOutboundVoicemailConfig | null | undefined;
    /** Voicemail detection on outbound phone calls. When it is on and the call reaches a voicemail greeting, the agent does what `action` says. A call screener, a phone menu or a hold queue is not voicemail and does not trigger it. Inbound calls and web and API sessions ignore it. */
    voicemail_detection?: AgentVoicemailDetectionConfig | undefined;
}

export interface AgentOutboundPatch {
    amd_enabled?: boolean | undefined;
    voicemail?: AgentOutboundVoicemailPatch | null | undefined;
    /** Voicemail detection on outbound phone calls. When it is on and the call reaches a voicemail greeting, the agent does what `action` says. A call screener, a phone menu or a hold queue is not voicemail and does not trigger it. Inbound calls and web and API sessions ignore it. Fields you leave out keep their value. */
    voicemail_detection?: AgentVoicemailDetectionPatch | null | undefined;
}

/**
 * Deprecated (2026-09-07): answering-machine detection was removed from the
 * call runtime, so voicemail actions never fire. The node is still accepted
 * and stored so existing configs and API callers keep working; the worker
 * no longer receives it.
 */
export interface AgentOutboundVoicemailConfig {
    action?: OpenEnum<"hangup" | "leave_message" | "leave_prompt_message"> | undefined;
    message?: string | undefined;
}

export interface AgentOutboundVoicemailPatch {
    action?: OpenEnum<"hangup" | "leave_message" | "leave_prompt_message"> | undefined;
    message?: string | undefined;
}

export interface AgentPressKeysConfig {
    /** When true, the agent gets two tools on outbound phone calls. `_press_keys` presses phone keys to get through an automated phone menu, and `_skip_turn` stays silent for a turn while a menu or a hold message plays. An agent test on the `phone_outbound` channel has them as well. Inbound calls and web and API sessions ignore it. */
    enabled?: boolean | undefined;
}

/**
 * The prompt section as a read returns it: the opener's interruption choice
 * is always `true` or `false`. Nothing is stored for it (a stored `null` and
 * a row from before the field both read `true`), so a write and the config
 * hash are untouched.
 */
export interface AgentPromptConfigView {
    system_prompt?: string | undefined;
    first_message_mode?: OpenEnum<"off" | "fixed" | "prompt"> | undefined;
    first_message?: string | undefined;
    first_message_prompt?: string | undefined;
    /** When the opener plays. `agent_first` (default): the agent speaks as soon as the call connects. `wait_for_caller`: the agent waits for the caller to speak first and plays the opener anyway once `first_message_max_wait_ms` has passed. `wait_for_caller` needs a `fixed` or `prompt` opener: with `first_message_mode` `off` the write is rejected with 422, and the stored values stay as they were. With a `fixed` opener the agent speaks after the caller does, or when the wait runs out; with a `prompt` opener it answers what the caller said first. */
    first_message_start?: OpenEnum<"agent_first" | "wait_for_caller"> | undefined;
    /** Milliseconds (1000-5000, default 3000) a `wait_for_caller` agent waits before it speaks anyway. Stored but has no effect while `first_message_start` is `agent_first`. */
    first_message_max_wait_ms?: number | undefined;
    /** Whether the caller can cut the opener off. `true`: interruptible. `false`: protected, the opener always plays to the end and what the caller says meanwhile is dropped, not answered afterwards. `null` or omitted (default): interruptible, the same as `true`. It does not follow `conversation.interruptible`. Reads always return `true` or `false`. */
    first_message_interruptible?: boolean | undefined;
    /** A notice the agent says before its opening line on voice conversations, for example that the call is recorded or that the caller is talking to an AI. It is said word for word and cannot be interrupted: what the caller says over it is dropped and not answered afterwards. With `first_message_start` `wait_for_caller` it is said right before the opening line, once the wait is over. Text conversations do not send it. Patched field by field: a field left out keeps its value, and every field stays stored when `mode` changes. */
    disclosure?: AgentDisclosureConfig | undefined;
}

export interface AgentPromptPatch {
    /** Limited to 64000 tokens (o200k_base), fewer on a model that lists a smaller `max_system_prompt_tokens` (`GET /v1/agent/llm-models`), 32000 on `realtime-1-mini` when `mode` is `realtime`; keeping it under 2000 tokens is recommended for latency and cost. */
    system_prompt?: string | null | undefined;
    first_message_mode?: OpenEnum<"off" | "fixed" | "prompt"> | null | undefined;
    first_message?: string | null | undefined;
    first_message_prompt?: string | null | undefined;
    /** When the opener plays. `agent_first` (default): the agent speaks as soon as the call connects. `wait_for_caller`: the agent waits for the caller to speak first and plays the opener anyway once `first_message_max_wait_ms` has passed. `wait_for_caller` needs a `fixed` or `prompt` opener: with `first_message_mode` `off` the write is rejected with 422, and the stored values stay as they were. With a `fixed` opener the agent speaks after the caller does, or when the wait runs out; with a `prompt` opener it answers what the caller said first. */
    first_message_start?: OpenEnum<"agent_first" | "wait_for_caller"> | null | undefined;
    /** Milliseconds (1000-5000, default 3000) a `wait_for_caller` agent waits before it speaks anyway. Stored but has no effect while `first_message_start` is `agent_first`. */
    first_message_max_wait_ms?: number | null | undefined;
    /** Whether the caller can cut the opener off. `true`: interruptible. `false`: protected, the opener always plays to the end and what the caller says meanwhile is dropped, not answered afterwards. `null` or omitted (default): interruptible, the same as `true`. It does not follow `conversation.interruptible`. Reads always return `true` or `false`. */
    first_message_interruptible?: boolean | null | undefined;
    /** A notice the agent says before its opening line on voice conversations, for example that the call is recorded or that the caller is talking to an AI. It is said word for word and cannot be interrupted: what the caller says over it is dropped and not answered afterwards. With `first_message_start` `wait_for_caller` it is said right before the opening line, once the wait is over. Text conversations do not send it. Patched field by field: a field left out keeps its value, and every field stays stored when `mode` changes. */
    disclosure?: AgentDisclosurePatch | null | undefined;
}

export interface AgentPublishResult {
    version_number: number;
    version_title?: string | null | undefined;
    version_description?: string | null | undefined;
    config_hash: string;
    published_at: string;
    /** Whether this is the version new sessions run. Exactly one version of an agent is live, and after a rollback it is not necessarily the highest version_number. */
    is_live: boolean;
    /** The immutable configuration snapshot this version pinned at publish time. */
    config: AgentConfig;
    /** Whether this call created a new version. False when the draft already matched the live version, which is returned unchanged. */
    created: boolean;
}

/**
 * Silence follow-ups. The defaults are the legacy values, what the
 * runtime did before the object existed, so a stored config without it
 * keeps that behavior. New agents are created with NEW_AGENT_REENGAGE. The
 * default factories keep the legacy values out of the public schema.
 */
export interface AgentReengageConfig {
    /** Whether the agent follows up when the caller stays silent (default false). `steps` sets when and what it says. Turning this off keeps the steps. */
    enabled?: boolean | undefined;
    /** The follow-ups the agent makes while the caller stays silent, in order, 1 to 10 steps. Used only while `enabled` is true. A new agent starts with two steps, after 8 and 10 seconds. When the caller speaks, the sequence starts over from the first step. Agents created before these settings existed keep their earlier behavior until changed: follow-ups after 5 and 10 seconds, then a hangup 10 seconds later. */
    steps?: AgentReengageStep[] | undefined;
    /** What happens when the last follow-up goes unanswered. `wait` (what a new agent starts with): the agent stays quiet until hangup_after_seconds ends the call. `hangup`: the agent hangs up after `exhausted_after_seconds` more seconds of silence. hangup_farewell_mode applies to either hangup. Agents created before this setting existed are on `hangup` until changed. */
    exhausted_action?: OpenEnum<"wait" | "hangup"> | undefined;
    /** Seconds of silence after the last follow-up before the agent hangs up, 3 to 600 seconds (default 10). Used only when `exhausted_action` is `hangup`. */
    exhausted_after_seconds?: number | undefined;
}

export interface AgentReengagePatch {
    /** Whether the agent follows up when the caller stays silent (default false). `steps` sets when and what it says. Turning this off keeps the steps. */
    enabled?: boolean | null | undefined;
    /** The follow-ups the agent makes while the caller stays silent, in order, 1 to 10 steps. Used only while `enabled` is true. A new agent starts with two steps, after 8 and 10 seconds. When the caller speaks, the sequence starts over from the first step. Agents created before these settings existed keep their earlier behavior until changed: follow-ups after 5 and 10 seconds, then a hangup 10 seconds later. Replaces the whole list. Cannot be sent together with `schedule`. */
    steps?: AgentReengageStepPatch[] | null | undefined;
    /** What happens when the last follow-up goes unanswered. `wait` (what a new agent starts with): the agent stays quiet until hangup_after_seconds ends the call. `hangup`: the agent hangs up after `exhausted_after_seconds` more seconds of silence. hangup_farewell_mode applies to either hangup. Agents created before this setting existed are on `hangup` until changed. */
    exhausted_action?: OpenEnum<"wait" | "hangup"> | null | undefined;
    /** Seconds of silence after the last follow-up before the agent hangs up, 3 to 600 seconds (default 10). Used only when `exhausted_action` is `hangup`. */
    exhausted_after_seconds?: number | null | undefined;
    /** Shorthand for evenly spaced follow-ups, accepted on writes only and never returned. It replaces `steps` with `count` steps (the first after `first_seconds`, each later one after `interval_seconds`) and sets `exhausted_after_seconds` to `interval_seconds` unless the same request sets it. `exhausted_action` stays as it is. Cannot be sent together with `steps`. */
    schedule?: AgentReengageSchedulePatch | null | undefined;
}

/** Evenly spaced follow-ups, expanded into reengage.steps on write. */
export interface AgentReengageSchedulePatch {
    /** Seconds of silence, counted from the end of what the agent last said, before the first follow-up, 3 to 600 seconds. */
    first_seconds: number;
    /** Seconds of silence after one follow-up before the next, 3 to 600 seconds. */
    interval_seconds: number;
    /** How many follow-ups, 1 to 10. */
    count: number;
    /** Texts the agent says word for word, one per follow-up in order, at most `count` items, each with the limits of a step's message. With fewer items than `count` the last one repeats. Omit it and the agent words every follow-up itself. */
    messages?: string[] | null | undefined;
}

/** One follow-up while the caller stays silent. */
export interface AgentReengageStep {
    /** Seconds of silence, counted from the end of what the agent last said, before this follow-up, 3 to 600 seconds. */
    after_seconds: number;
    /** Text the agent says word for word as this follow-up, at most 500 characters. `{{variable}}` placeholders are filled in for each session. "" (default) lets the agent word the follow-up itself. */
    message?: string | undefined;
}

export interface AgentReengageStepPatch {
    /** Seconds of silence, counted from the end of what the agent last said, before this follow-up, 3 to 600 seconds. */
    after_seconds: number;
    /** Text the agent says word for word as this follow-up, at most 500 characters. `{{variable}}` placeholders are filled in for each session. "" (default) lets the agent word the follow-up itself. */
    message?: string | undefined;
}

export interface AgentRollbackResult {
    /** The version that is live now (`is_live: true`). */
    version: AgentVersionSummary;
    /** The version that was live before the call. */
    previous_version_number: number;
    /** Whether the live version moved. False when the target was already live; nothing is written then. */
    changed: boolean;
}

export interface AgentSession {
    session_id: string;
    agent_id: string;
    agent_name: string;
    name?: string | null | undefined;
    end_user_id?: string | null | undefined;
    status: OpenEnum<"pending" | "active" | "completed" | "failed" | "unknown">;
    end_reason?: OpenEnum<"user_hangup" | "api_hangup" | "agent_hangup" | "escalated" | "conversation_timeout" | "heartbeat_timeout" | "agent_join_timeout" | "internal_error" | "llm_endpoint_failure" | "room_join_timeout" | "cancelled" | "dial_failed" | "call_rejected" | "out_of_credit"> | null | undefined;
    /** How the conversation went, derived from `status` and `end_reason`. Current values: `active` is still going; `resolved` ended normally, which does not mean the caller's problem was solved; `escalated` was transferred to a person; `missed` is a call nobody connected to, or one the caller left before the agent started; `error` is a conversation the platform ended because something failed; `deleted` is a session your team deleted (see `deleted_at`). New values may be added, so treat an unknown value as a status you do not recognise rather than an error. Filter the list with `conversation_status`, which accepts every value above but `deleted`. */
    conversation_status: string;
    /** Why an inbound phone call was refused before entering a session (when end_reason is call_rejected). Null on all other sessions. */
    rejection_reason?: OpenEnum<"missing_dynamic_variables" | "agent_not_published" | "number_unassigned" | "number_not_active" | "out_of_credit" | "concurrency_limit_exceeded"> | null | undefined;
    /** Human-readable detail for rejection_reason when extra context is available, such as missing dynamic variable names or phone number status. Null when no extra context applies. Intended for display, wording is not guaranteed to stay stable. */
    rejection_detail?: string | null | undefined;
    source: OpenEnum<"api_key" | "dashboard" | "public" | "phone" | "whatsapp">;
    direction?: OpenEnum<"inbound" | "outbound"> | undefined;
    dial_status?: OpenEnum<"answered" | "busy" | "no_answer" | "failed"> | null | undefined;
    /** busy, no_answer and failed: the final SIP response code the carrier or your SIP trunk gave to the outbound dial. Null on an answered call and when it gave none. */
    dial_sip_status?: number | null | undefined;
    /** The reason text the carrier or your SIP trunk sent with dial_sip_status, verbatim, for example `Busy here`. Null when it sent none. */
    dial_sip_reason?: string | null | undefined;
    /** Who picked up an answered outbound call. `voicemail` when a voicemail was recognized during the call or read from the transcript after it. `human` when a person reacted to the agent in words. `unknown` until the call was read after it ended, and when nothing reacted to the agent: silence, a phone menu, call screening, a pickup followed by a hangup. The final value is the one in `call.analyzed`, or in a later read when `do_not_call_requested` is null there. */
    answered_by?: OpenEnum<"human" | "voicemail" | "unknown"> | null | undefined;
    /** Answered outbound calls: whether the person asked not to be called again, read from the transcript after the call ended. Null until then, when the call could not be read, and on other sessions. */
    do_not_call_requested?: boolean | null | undefined;
    /** Answered outbound calls: whether the other side asked for the call to be made again at another time, read from the transcript after the call ended. Null until then, when the call could not be read, and on other sessions. */
    callback_requested?: boolean | null | undefined;
    /** When to call again, UTC, worked out from what was said and the callee's local time when the call ended. Null when no time was said and when `callback_requested` is not true. */
    callback_at?: string | null | undefined;
    /** Whether `callback_at` is a clock time or a delay that the person the call was for said themselves. False for a part of the day, a day with no time, a time someone else gave and a time the agent proposed. */
    callback_time_stated?: boolean | null | undefined;
    caller_number?: string | null | undefined;
    caller_id_withheld?: boolean | null | undefined;
    dialed_number?: string | null | undefined;
    sip_call_id?: string | null | undefined;
    call_sid?: string | null | undefined;
    timezone?: string | null | undefined;
    created_at: string;
    started_at?: string | null | undefined;
    ended_at?: string | null | undefined;
    duration_seconds?: number | null | undefined;
    /** Seconds of the session that were billed at the silence rate: of every stretch in which neither side spoke, the part past its first 10 seconds. They are part of the billed agent seconds. Null when none were: the session had no such silence, is not billed yet, or is priced by an Enterprise contract, which bills silence as the contract says. */
    silence_duration_seconds?: number | null | undefined;
    /** What the silence rate took off the session's bill, in USD as a decimal string with six decimals, for example `0.066500`: the price of silence_duration_seconds at the session's own agent minute, less what they were billed. Null whenever silence_duration_seconds is null. */
    silence_saved_amount?: string | null | undefined;
    participant_identity?: string | null | undefined;
    agent_participant_identity?: string | null | undefined;
    agent_joined_at?: string | null | undefined;
    metadata?: Record<string, unknown> | undefined;
    content_purged_at?: string | null | undefined;
    /** When your team deleted the session, as an RFC 3339 timestamp in UTC. Null on a session that was not deleted. A deleted session stays in the list and in `total`. Its `conversation_status` is `deleted` and it keeps `session_id`, `agent_id`, `agent_name`, `status`, `source`, `direction`, `created_at` and `campaign`. Every other field is null or empty, and its detail has no items, analysis or recording. */
    deleted_at?: string | null | undefined;
    keypad_menu?: AgentSessionKeypadMenu | null | undefined;
    /** The outbound campaign that placed this call and the contact it called. Null on every other session. */
    campaign?: SessionCampaign | null | undefined;
    /** The overrides the session ran with, in the shape of `PATCH /v1/agent/agents/{agent_id}/config`: only what was overridden. Deprecated flat fields come back at their new paths. Credentials (`api_key`, `auth_password`, the custom LLM's `headers`) are never returned. `{}` when nothing was overridden, null once the session's content is deleted under its data retention. */
    overrides?: Record<string, unknown> | null | undefined;
    /** What the agent's conversation-init webhook answered that this inbound call left out, in order. Null when no webhook was asked, and once the session's content is deleted under its data retention. */
    init_webhook_ignored?: AgentSessionInitWebhookIgnored[] | null | undefined;
    /** The stretches of the session that were billed at the silence rate, oldest first, never overlapping. Each lies inside the seconds billed at the agent rate. Their time adds up to silence_duration_seconds in whole seconds, except for a silence whose position was not recorded, which has no window. Empty when silence_duration_seconds is null. */
    silence_windows?: AgentSessionSilenceWindow[] | undefined;
    unattributed_llm_usage?: LLMMessageUsage[] | undefined;
    items?: (AgentSessionMessageItem | AgentSessionToolCallItem | AgentSessionTransferItem | AgentSessionToolResultItem)[] | undefined;
    analysis?: AgentSessionAnalysisResult | null | undefined;
    llm_endpoint_errors?: AgentSessionLlmEndpointError[] | undefined;
    llm_fallbacks?: AgentSessionLlmFallback[] | undefined;
    engine_fallbacks?: AgentSessionEngineFallback[] | undefined;
    /** Why the session ended without running. Set only when the agent's `voice.engine` is live3, its `voice.live3_fallback` is none and live3 could not run the session, which then ended with conversation_status error and end_reason internal_error. Null for every other session. Same fields as an `engine_fallbacks` item without `to`, since nothing spoke instead. */
    engine_refusal?: AgentSessionEngineRefusal | null | undefined;
    /** Per-turn latency, ascending by `turn_id`. Only returned when `include=turns` is set; null otherwise. A turn's messages and tool calls are in `items` with the same `turn_id`. */
    turns?: AgentSessionTurn[] | null | undefined;
}

export interface AgentSessionAnalysisCriterionResult {
    name: string;
    result: OpenEnum<"success" | "failure" | "unknown">;
    rationale?: string | undefined;
}

export interface AgentSessionAnalysisDataValue {
    name: string;
    type: OpenEnum<"boolean" | "text" | "number" | "enum">;
    value?: boolean | number | string | null | undefined;
    rationale?: string | undefined;
}

/** The post-call analysis of the session. */
export interface AgentSessionAnalysisResult {
    status: OpenEnum<"queued" | "running" | "completed" | "skipped" | "error">;
    summary?: string | null | undefined;
    data?: AgentSessionAnalysisDataValue[] | undefined;
    criteria_results?: AgentSessionAnalysisCriterionResult[] | undefined;
    /** error: why the analysis failed. Null for every other status. */
    error?: string | null | undefined;
    /** True when the transcript still looked cut short after the analysis waited for it, so the summary, data and criteria may rest on an incomplete conversation. Can be true for completed and skipped. */
    transcript_incomplete?: boolean | undefined;
    /** True when the analysis output reached its length limit before writing every configured item. Completed entries are kept, and unreached data fields or criteria return null or unknown. */
    output_limit_reached?: boolean | undefined;
    /** When the analysis finished, as an RFC 3339 timestamp in UTC, for example `2026-07-20T06:05:07.250000Z`. Null while it has not finished. */
    finished_at?: string | null | undefined;
}

/** @deprecated use `AgentAsrPatch`. */
export type AgentSessionAsrOverridesPayload = AgentAsrPatch;

/**
 * Per-session overrides of the agent's context switches (the config's
 * `context` section). A switch left out follows the agent.
 */
export interface AgentSessionContextPayload {
    /** Whether the agent knows the current date and time in this session. Omit it to follow the agent's `context.current_time`. `false` withholds both from this session, `true` injects them even when the agent has them off. */
    current_time?: boolean | null | undefined;
}

export interface AgentSessionCreatePayload {
    agent_id: string;
    name?: string | null | undefined;
    /**
     * IANA timezone (like `Asia/Tokyo`) for this session. Invalid names are rejected with 422.
     *
     * @deprecated use `overrides.conversation.timezone`.
     */
    timezone?: string | null | undefined;
    /** The end user's device timezone as an IANA name (like `Asia/Tokyo`), used as a fallback hint: it applies only when neither `timezone` nor the agent's configured timezone is set, and invalid values are ignored rather than rejected. The Web SDK fills it automatically from the browser for public agents. When your backend creates the session, forward the value from your client. */
    client_timezone?: string | null | undefined;
    /** @deprecated use `overrides.context`. */
    context?: AgentSessionContextPayload | null | undefined;
    overrides?: AgentSessionOverridesPayload | null | undefined;
    dynamic_variables?: Record<string, string | number | boolean> | null | undefined;
    /** Your identifier for the end user, stored verbatim. Returned on session reads and webhooks, and filterable with `GET /v1/agent/sessions?end_user_id=`. */
    end_user_id?: string | null | undefined;
    metadata?: Record<string, unknown> | null | undefined;
    llm_extra_body?: Record<string, unknown> | null | undefined;
    tool_events?: boolean | undefined;
    /** @deprecated use `overrides.conversation.record_audio`. */
    record_audio?: boolean | null | undefined;
}

export interface AgentSessionDeleteOutcome {
    session_id: string;
    /** What happened to this session. `deleted`: the session is deleted, by this request or an earlier one. `not_found`: your team has no session with this ID. `in_progress`: the call, or the work that follows it, is still running, so the session was not deleted. Send the request again shortly. `failed`: the session could not be deleted this time and was left unchanged. Treat a value you do not know as not deleted. */
    outcome: OpenEnum<"deleted" | "not_found" | "in_progress" | "failed">;
}

export interface AgentSessionDeletePayload {
    /** IDs of the sessions to delete, between 1 and 100. One ID deletes one session. An ID listed more than once is handled once. */
    session_ids: string[];
}

export interface AgentSessionDeleteResult {
    /** One result per requested session ID, in the order the IDs were first listed. */
    results: AgentSessionDeleteOutcome[];
}

/**
 * One time the session did not speak with the speech engine or the voice
 * its agent is set up with. `from` is what it was set up with, `to` is what
 * spoke instead.
 *
 * - unsupported_language: the speech engine does not speak the session's
 *   language in the agent's voice, so the whole session was spoken by the
 *   agent's text-to-speech model. live3 speaks English, and in a Voice
 *   Library voice or a clone also Japanese, Chinese, Korean, Spanish,
 *   French, German and Portuguese. Its own voices speak English only.
 *   `detail` is the session's language.
 * - invalid_config: the speech engine refused the agent's voice settings,
 *   so the whole session was spoken by the agent's text-to-speech model.
 *   `message` is what the engine said. A voice the engine cannot use is one
 *   of them, and `detail` then names the cause (for example no_clip,
 *   too_short or not_found).
 * - engine_unavailable: the speech engine was not available, when the
 *   session started or from `occurred_at` during it. Replies from
 *   `occurred_at` on were spoken by the agent's text-to-speech model, which
 *   is the whole session when the engine could not take it. A realtime
 *   session the engine could not take ran from its start on the agent's own
 *   llm, asr and text-to-speech model.
 * - voice_unusable: on older sessions only. The speech engine could not
 *   use the agent's voice, so the session stayed on the engine and spoke in
 *   the voice `to` names. When the cause is the voice itself, `detail`
 *   names it (for example no_transcript, too_long, text_mismatch, no_clip
 *   or not_found) and `message` is what the engine said. Such a session is
 *   now spoken by the agent's text-to-speech model and reported as
 *   invalid_config.
 */
export interface AgentSessionEngineFallback {
    occurred_at?: string | null | undefined;
    from: AgentSessionEngineRef;
    to: AgentSessionEngineRef;
    reason: OpenEnum<"unsupported_language" | "invalid_config" | "engine_unavailable" | "voice_unusable">;
    detail?: string | null | undefined;
    message?: string | null | undefined;
}

/**
 * What a session speaks with, in the terms of the agent's `voice`
 * settings. The engine of an agent in `mode` realtime reads realtime.
 */
export interface AgentSessionEngineRef {
    engine: OpenEnum<"fish_tts" | "live3" | "realtime">;
    tts_model?: string | null | undefined;
    voice_id?: string | null | undefined;
}

/**
 * Why the session ended without running: the agent's `voice.engine` is
 * live3 with `voice.live3_fallback` set to none, and live3 could not run the
 * session. No text-to-speech model spoke in its place, so the session
 * ended with conversation_status error and end_reason internal_error.
 * `from` is what the session was set up to speak with. The fields read as
 * an `engine_fallbacks` item's.
 *
 * - unsupported_language: live3 does not speak the session's language, or
 *   the session is in another language than English and uses one of
 *   live3's own voices. `detail` is the session's language.
 * - invalid_config: live3 refused the agent's voice. `detail` names the
 *   cause (for example no_clip, silent, too_short or not_found) and
 *   `message` is what the engine said.
 * - engine_unavailable: live3 does not offer the agent's own voices to its
 *   workspace.
 */
export interface AgentSessionEngineRefusal {
    occurred_at?: string | null | undefined;
    from: AgentSessionEngineRef;
    reason: OpenEnum<"unsupported_language" | "invalid_config" | "engine_unavailable">;
    detail?: string | null | undefined;
    message?: string | null | undefined;
}

/**
 * Something the inbound call's conversation-init webhook answered that the
 * session left out. The call connected without it.
 */
export interface AgentSessionInitWebhookIgnored {
    /** Where it was in the answer: `overrides.<section>` for an override (a section is left out whole), `dynamic_variables.<name>` for a variable, else the field's name. */
    path: string;
    /** invalid: the wrong shape, or refused as a session creation would refuse it. not_supported: a section a session cannot override. conflict: a deprecated field sent beside the section it belongs to. too_large: over its size limit. */
    reason: OpenEnum<"invalid" | "not_supported" | "conflict" | "too_large">;
    /** Why, for people to read. Not a stable value. */
    message?: string | undefined;
}

/**
 * How the keypad menu of an inbound phone call ended. `outcome` is
 * `selected` when the caller chose an option, `no_input` or `no_match`
 * when no attempt got a valid choice (the last one had no input, or input
 * matching no option), and `skipped` when the menu could not run (a resumed
 * conversation or no SIP caller). `value` is what the menu variable
 * received: the chosen option's value, or the fallback value when the
 * caller never made a valid choice.
 */
export interface AgentSessionKeypadMenu {
    outcome: OpenEnum<"selected" | "no_input" | "no_match" | "skipped">;
    variable: string;
    value: string;
    key?: string | null | undefined;
    input?: OpenEnum<"dtmf" | "speech"> | null | undefined;
    attempts?: number | undefined;
    completed_at?: string | null | undefined;
}

/**
 * First-response latency of one turn, in whole milliseconds; null when
 * it could not be measured.
 */
export interface AgentSessionLatencySummary {
    /** Delay of the end-of-utterance decision. */
    eou_ms?: number | null | undefined;
    /** LLM time to first token. */
    llm_ms?: number | null | undefined;
    /** Speech synthesis time to first audio byte. */
    tts_ms?: number | null | undefined;
    /** From the caller finishing speaking to the first agent audio. */
    voice_to_voice_ms?: number | null | undefined;
}

/** Read-only live monitor credentials for an active session. */
export interface AgentSessionListenToken {
    session_id: string;
    expires_at: string;
    transport?: "livekit" | undefined;
    livekit_url: string;
    token: string;
}

export interface AgentSessionLlmCustomRef {
    base_url: string;
    model: string;
}

/**
 * One failed reply from the customer's own LLM endpoint, after the
 * platform's single retry within the request, or one reply the model's
 * provider refused (a platform model's included).
 *
 * - http_error: the endpoint answered with a non-2xx status.
 * - timeout: no response within the request timeout.
 * - connection_error: the request got no answer. `reason` is dns_failed,
 *   connection_refused, connection_reset, tls_failed, address_not_allowed
 *   (an address the platform does not call) or unknown.
 * - invalid_response: a 2xx response that was not a usable reply. `reason`
 *   is not_event_stream (a streamed request answered with something else),
 *   stream_incomplete (the stream ended without a finish_reason, usage or
 *   output), empty_reply (no text and no tool call), refused (the model's
 *   provider finished the reply as a refusal, a content filter or a policy
 *   block: `response_body` is what it said) or unknown.
 */
export interface AgentSessionLlmEndpointError {
    occurred_at?: string | null | undefined;
    turn_id?: number | null | undefined;
    type: OpenEnum<"http_error" | "timeout" | "connection_error" | "invalid_response">;
    reason?: OpenEnum<"dns_failed" | "connection_refused" | "connection_reset" | "tls_failed" | "address_not_allowed" | "not_event_stream" | "stream_incomplete" | "empty_reply" | "refused" | "unknown"> | null | undefined;
    status_code?: number | null | undefined;
    response_body?: string | null | undefined;
    duration_ms?: number | null | undefined;
    consecutive_failures: number;
}

/**
 * One move of a reply to another model.
 *
 * - error: the model failed the request.
 * - timeout: no reply within the platform's own time limit (outside manual;
 *   in manual every model has a first-token limit, 5 seconds when not set).
 * - ttft_timeout: no first token within the model's `ttft_timeout_ms`.
 * - total_timeout: the reply, nothing of it spoken yet, not finished within
 *   the model's `total_timeout_ms`.
 * - empty: the model's response stream broke off with no output and no end
 *   signal (a provider failure). A reply the model finished with nothing in
 *   it is the agent staying silent, not a fallback.
 * - refused: the model's provider finished the reply as a refusal with no
 *   output (a content filter or a policy block), and the next model was
 *   asked instead.
 * - kick_in: running in parallel, the first fallback's reply was used
 *   because the agent's own model had no first token within `kick_in_ms`.
 */
export interface AgentSessionLlmFallback {
    occurred_at?: string | null | undefined;
    turn_id?: number | null | undefined;
    from: AgentSessionLlmModelRef;
    to: AgentSessionLlmModelRef;
    reason: OpenEnum<"error" | "timeout" | "ttft_timeout" | "total_timeout" | "empty" | "refused" | "kick_in">;
}

/**
 * A model as the agent config names it: a platform model id in `model`,
 * or a customer endpoint in `custom` (never its key).
 */
export interface AgentSessionLlmModelRef {
    model?: string | null | undefined;
    custom?: AgentSessionLlmCustomRef | null | undefined;
}

/** @deprecated use `AgentLLMPatch`. */
export type AgentSessionLlmOverridesPayload = AgentLLMPatch;

/** One transcript message; system messages never surface here. */
export interface AgentSessionMessageItem {
    id?: string | null | undefined;
    runtime_message_id?: string | null | undefined;
    message_generation_id?: string | null | undefined;
    llm_usage?: LLMMessageUsage | null | undefined;
    type?: "message" | undefined;
    role: OpenEnum<"user" | "assistant">;
    content: string;
    input_medium?: "dtmf" | null | undefined;
    fallback_reason?: "llm_error" | null | undefined;
    answered_by_model?: AgentSessionLlmModelRef | null | undefined;
    turn_id?: number | null | undefined;
    /** When the message was written to the session record, which is the order of the items. It is not when the message was said. An agent message is written once the agent has finished saying it, and a user message about a second after the user stopped speaking, once the platform has decided that their turn is over. `started_at` and `ended_at` are when the message was said. */
    created_at?: string | null | undefined;
    /** When the message started to be said. Agent messages: the moment the platform began to play its first audio (for a reply sent as text, the moment its first text was sent). User messages: the first sound the platform heard in the user's turn. That can be several seconds before the words of the message, for example when the user said a short "okay" first, or "hello" as they picked up, which is not part of the message's text. Do not use it to measure how long the user spoke. On a session whose `voice.engine` is `live3`, an agent message starts where the user began to hear the agent answer after they stopped speaking: a short word of the voice's own ("Okay,") counts, even with a pause before the message's text, so it can be up to 2 seconds before that text. Null on a user message that was typed or entered on the keypad, on a line the agent did not say through its voice or its reply stream, on the messages of a `live3` session that the fallback voice said or that were sent as text, and on sessions recorded before the field existed. */
    started_at?: string | null | undefined;
    /** When the message stopped being said. Agent messages: the end of its audio, which includes the short silence the voice leaves at the end (about half a second, up to a second after a very long reply), or the moment its sound stopped when the message was interrupted. On a session whose `voice.engine` is `live3` it is the end of the agent's last sound, which fades out, so 0.1 to 0.5 seconds of it can be too faint to hear. User messages: the user's last sound before the platform decided that their turn was over. How long a user waited for the agent is the agent message's `started_at` minus the `ended_at` of the user message before it. Null in the same cases as `started_at`, and either of the two can be null on its own. */
    ended_at?: string | null | undefined;
    /** True when this assistant reply was cut off before it finished; `content` is then roughly the part that was spoken and may run a few words past the point where playback stopped. Null on complete replies, on user messages and on messages from before the field existed (it is never false). */
    interrupted?: boolean | null | undefined;
    /** What cut the reply off, set together with `interrupted`: `user_speech` (the caller talked over it), `user_message` (the user typed a message), `keypad` (a key press), `client` (your client sent an interrupt), `session_end` (the session ended mid-reply, for example the caller hung up). New values may be added, so treat unknown values as an unspecified cause. Null when `interrupted` is null, and on older cut-off replies that did not record a cause. */
    interrupted_by?: string | null | undefined;
}

/**
 * The agent config this session runs instead of the published one, with
 * the shape and rules of `PATCH /v1/agent/agents/{agent_id}/config`: each
 * section sent is laid over the published config, a field left out keeps
 * the agent's value.
 *
 * The flat fields from before (`system_prompt`, `first_message*`,
 * `voice_id`, `language`) are deprecated aliases of their `prompt` and
 * `voice` paths. A section and an alias of it in one request is a 422.
 */
export interface AgentSessionOverridesPayload {
    /** Replaces prompt fields for this session. Sending only `first_message` speaks it as a fixed opener and only `first_message_prompt` generates the opener, unless `first_message_mode` says otherwise. Both without a mode is a 422. */
    prompt?: AgentPromptPatch | null | undefined;
    voice?: AgentVoicePatch | null | undefined;
    /** @deprecated use `prompt.first_message`. */
    first_message?: string | null | undefined;
    /** @deprecated use `prompt.first_message_prompt`. */
    first_message_prompt?: string | null | undefined;
    /** @deprecated use `prompt.first_message_start`. */
    first_message_start?: OpenEnum<"agent_first" | "wait_for_caller"> | null | undefined;
    /** @deprecated use `prompt.first_message_max_wait_ms`. */
    first_message_max_wait_ms?: number | null | undefined;
    /** @deprecated use `prompt.first_message_interruptible`. */
    first_message_interruptible?: boolean | null | undefined;
    /** @deprecated use `prompt.system_prompt`. */
    system_prompt?: string | null | undefined;
    /** @deprecated use `voice.voice_id`. */
    voice_id?: string | null | undefined;
    /** @deprecated use `voice.speaking_language`. */
    language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | null | undefined;
    asr?: AgentAsrPatch | null | undefined;
    /** `keypad_menu` applies to inbound calls, `outbound` to outbound calls and `transfer_destinations` to phone calls. */
    conversation?: AgentConversationPatch | null | undefined;
    guardrails?: AgentGuardrailsPatch | null | undefined;
    context?: AgentContextPatch | null | undefined;
    llm?: AgentLLMPatch | null | undefined;
    tools?: AgentSessionToolsOverridesPayload | null | undefined;
}

export interface AgentSessionRecording {
    session_id: string;
    status: OpenEnum<"processing" | "complete" | "failed">;
    tracks: AgentSessionRecordingTrack[];
    transfers?: AgentSessionTransferRecording[] | undefined;
    error?: string | null | undefined;
    error_code?: string | null | undefined;
    error_message?: string | null | undefined;
}

export interface AgentSessionRecordingTrack {
    role: OpenEnum<"agent" | "user" | "human">;
    status: OpenEnum<"requested" | "active" | "complete" | "failed">;
    url?: string | null | undefined;
    expires_at?: string | null | undefined;
    duration_ms?: number | null | undefined;
    started_at?: string | null | undefined;
    ended_at?: string | null | undefined;
    error?: string | null | undefined;
    error_code?: string | null | undefined;
}

/** One stretch of a session that was billed at the silence rate. */
export interface AgentSessionSilenceWindow {
    /** When the discount began, as an RFC 3339 timestamp in UTC: the moment neither side had spoken for 10 seconds, or the start of the billed seconds when the silence was already running. */
    started_at: string;
    /** When it ended, as an RFC 3339 timestamp in UTC: the moment either side spoke again, or the end of the seconds billed at the agent rate (the end of the session, the agent leaving, or the moment a transfer connected the caller to a person). */
    ended_at: string;
}

/**
 * One list row: lifecycle facts only — the conversation timeline lives on
 * the detail endpoint (Retell-style thin list).
 */
export interface AgentSessionSummary {
    session_id: string;
    agent_id: string;
    agent_name: string;
    name?: string | null | undefined;
    end_user_id?: string | null | undefined;
    status: OpenEnum<"pending" | "active" | "completed" | "failed" | "unknown">;
    end_reason?: OpenEnum<"user_hangup" | "api_hangup" | "agent_hangup" | "escalated" | "conversation_timeout" | "heartbeat_timeout" | "agent_join_timeout" | "internal_error" | "llm_endpoint_failure" | "room_join_timeout" | "cancelled" | "dial_failed" | "call_rejected" | "out_of_credit"> | null | undefined;
    /** How the conversation went, derived from `status` and `end_reason`. Current values: `active` is still going; `resolved` ended normally, which does not mean the caller's problem was solved; `escalated` was transferred to a person; `missed` is a call nobody connected to, or one the caller left before the agent started; `error` is a conversation the platform ended because something failed; `deleted` is a session your team deleted (see `deleted_at`). New values may be added, so treat an unknown value as a status you do not recognise rather than an error. Filter the list with `conversation_status`, which accepts every value above but `deleted`. */
    conversation_status: string;
    /** Why an inbound phone call was refused before entering a session (when end_reason is call_rejected). Null on all other sessions. */
    rejection_reason?: OpenEnum<"missing_dynamic_variables" | "agent_not_published" | "number_unassigned" | "number_not_active" | "out_of_credit" | "concurrency_limit_exceeded"> | null | undefined;
    /** Human-readable detail for rejection_reason when extra context is available, such as missing dynamic variable names or phone number status. Null when no extra context applies. Intended for display, wording is not guaranteed to stay stable. */
    rejection_detail?: string | null | undefined;
    source: OpenEnum<"api_key" | "dashboard" | "public" | "phone" | "whatsapp">;
    direction?: OpenEnum<"inbound" | "outbound"> | undefined;
    dial_status?: OpenEnum<"answered" | "busy" | "no_answer" | "failed"> | null | undefined;
    /** busy, no_answer and failed: the final SIP response code the carrier or your SIP trunk gave to the outbound dial. Null on an answered call and when it gave none. */
    dial_sip_status?: number | null | undefined;
    /** The reason text the carrier or your SIP trunk sent with dial_sip_status, verbatim, for example `Busy here`. Null when it sent none. */
    dial_sip_reason?: string | null | undefined;
    /** Who picked up an answered outbound call. `voicemail` when a voicemail was recognized during the call or read from the transcript after it. `human` when a person reacted to the agent in words. `unknown` until the call was read after it ended, and when nothing reacted to the agent: silence, a phone menu, call screening, a pickup followed by a hangup. The final value is the one in `call.analyzed`, or in a later read when `do_not_call_requested` is null there. */
    answered_by?: OpenEnum<"human" | "voicemail" | "unknown"> | null | undefined;
    /** Answered outbound calls: whether the person asked not to be called again, read from the transcript after the call ended. Null until then, when the call could not be read, and on other sessions. */
    do_not_call_requested?: boolean | null | undefined;
    /** Answered outbound calls: whether the other side asked for the call to be made again at another time, read from the transcript after the call ended. Null until then, when the call could not be read, and on other sessions. */
    callback_requested?: boolean | null | undefined;
    /** When to call again, UTC, worked out from what was said and the callee's local time when the call ended. Null when no time was said and when `callback_requested` is not true. */
    callback_at?: string | null | undefined;
    /** Whether `callback_at` is a clock time or a delay that the person the call was for said themselves. False for a part of the day, a day with no time, a time someone else gave and a time the agent proposed. */
    callback_time_stated?: boolean | null | undefined;
    caller_number?: string | null | undefined;
    caller_id_withheld?: boolean | null | undefined;
    dialed_number?: string | null | undefined;
    sip_call_id?: string | null | undefined;
    call_sid?: string | null | undefined;
    timezone?: string | null | undefined;
    created_at: string;
    started_at?: string | null | undefined;
    ended_at?: string | null | undefined;
    duration_seconds?: number | null | undefined;
    /** Seconds of the session that were billed at the silence rate: of every stretch in which neither side spoke, the part past its first 10 seconds. They are part of the billed agent seconds. Null when none were: the session had no such silence, is not billed yet, or is priced by an Enterprise contract, which bills silence as the contract says. */
    silence_duration_seconds?: number | null | undefined;
    /** What the silence rate took off the session's bill, in USD as a decimal string with six decimals, for example `0.066500`: the price of silence_duration_seconds at the session's own agent minute, less what they were billed. Null whenever silence_duration_seconds is null. */
    silence_saved_amount?: string | null | undefined;
    participant_identity?: string | null | undefined;
    agent_participant_identity?: string | null | undefined;
    agent_joined_at?: string | null | undefined;
    metadata?: Record<string, unknown> | undefined;
    content_purged_at?: string | null | undefined;
    /** When your team deleted the session, as an RFC 3339 timestamp in UTC. Null on a session that was not deleted. A deleted session stays in the list and in `total`. Its `conversation_status` is `deleted` and it keeps `session_id`, `agent_id`, `agent_name`, `status`, `source`, `direction`, `created_at` and `campaign`. Every other field is null or empty, and its detail has no items, analysis or recording. */
    deleted_at?: string | null | undefined;
    keypad_menu?: AgentSessionKeypadMenu | null | undefined;
    /** The outbound campaign that placed this call and the contact it called. Null on every other session. */
    campaign?: SessionCampaign | null | undefined;
}

/** A created session and what a client needs to join it. */
export interface AgentSessionToken {
    session_id: string;
    expires_at: string;
    max_duration_seconds: number;
    transport: "livekit";
    livekit_url: string;
    token: string;
}

/**
 * Tool invocation, mirroring the realtime `tool.started` event; `call_id`
 * matches the SDK event's callId, so live UIs and history line up.
 */
export interface AgentSessionToolCallItem {
    type?: "tool_call" | undefined;
    call_id: string;
    tool_name: string;
    tool_source?: string | null | undefined;
    input: string;
    /** Set when the agent made this tool call on a warm transfer's consult call, the call to the transfer destination while the caller is on hold. It is the `call_id` of that transfer item. Null for a tool call made in the conversation with the caller. */
    transfer_id?: string | null | undefined;
    turn_id?: number | null | undefined;
    created_at?: string | null | undefined;
}

/**
 * A failed tool call's structured reason, beside the `error` string.
 * Only `_transfer_call` fills it so far: `status_code` is then why the
 * transfer did not connect (not_placed, busy, no_answer, declined, voicemail,
 * ivr, hung_up, merge_failed or caller_hangup, the last when the caller hung
 * up during the transfer). The gateway's keys, forwarded as they are.
 */
export interface AgentSessionToolErrorDetail {
    status_code: string;
    sip_status?: number | null | undefined;
    status_message: string;
}

/**
 * Tool outcome (`tool.completed`/`tool.failed` twin). A call that never
 * resolved (session died mid-flight) has no result item.
 */
export interface AgentSessionToolResultItem {
    type?: "tool_result" | undefined;
    call_id: string;
    tool_name: string;
    tool_source?: string | null | undefined;
    status: OpenEnum<"completed" | "failed">;
    output?: string | null | undefined;
    output_truncated?: boolean | undefined;
    error?: string | null | undefined;
    error_detail?: AgentSessionToolErrorDetail | null | undefined;
    rejected_by?: "parameter_validation" | null | undefined;
    /** Set when the agent made this tool call on a warm transfer's consult call, the call to the transfer destination while the caller is on hold. It is the `call_id` of that transfer item. Null for a tool call made in the conversation with the caller. */
    transfer_id?: string | null | undefined;
    latency_ms?: number | null | undefined;
    turn_id?: number | null | undefined;
    created_at?: string | null | undefined;
}

/** The tools section of a session's overrides: the built-in tools only. */
export interface AgentSessionToolsOverridesPayload {
    system_tools?: SystemToolsPatch | null | undefined;
}

/**
 * One transfer attempt. `call_id` matches its `_transfer_call` tool_call
 * item. A warm transfer's consult call (the caller on hold meanwhile) is in
 * `messages`, never in the caller's message items. `merged` and `referred`
 * succeeded, and `outcome` is null while the attempt runs.
 */
export interface AgentSessionTransferItem {
    type?: "transfer" | undefined;
    call_id: string;
    destination: string;
    destination_type: OpenEnum<"phone" | "sip">;
    target: string;
    mode: OpenEnum<"cold" | "warm">;
    warm_connect?: OpenEnum<"confirm" | "briefing" | "direct"> | null | undefined;
    outcome?: OpenEnum<"merged" | "referred" | "dial_failed" | "declined" | "voicemail" | "ivr" | "consult_closed" | "consult_timeout" | "merge_failed" | "refer_failed" | "caller_hangup" | "cancelled" | "unavailable"> | null | undefined;
    /** dial_failed and refer_failed: the final SIP response code the carrier gave. Null when it gave none. */
    sip_status?: number | null | undefined;
    /** dial_failed and refer_failed: the reason text the carrier or SIP server sent with sip_status, verbatim, for example `Proxy Authentication Required`. Null when it sent none. */
    sip_reason?: string | null | undefined;
    /** dial_failed and refer_failed: why the transfer target could not be reached, classified from sip_status the same way as an outbound call's dial_status. */
    dial_status?: OpenEnum<"busy" | "no_answer" | "failed"> | null | undefined;
    /** declined: the agent's summary of why the transfer target declined. Null when none was given. What they actually said is in messages. */
    decline_reason?: string | null | undefined;
    /** consult_closed: how the consult call ended before the caller was connected. Null when it cannot be told. */
    consult_end_reason?: OpenEnum<"transfer_target_hangup" | "connection_lost"> | null | undefined;
    hold_started_at?: string | null | undefined;
    hold_ended_at?: string | null | undefined;
    dial_started_at?: string | null | undefined;
    answered_at?: string | null | undefined;
    ended_at?: string | null | undefined;
    /** merged and referred: when the call between the caller and the transfer target ended. Null while it is still on. A cold transfer waits for the carrier's call record (up to about an hour) and stays null on imported SIP numbers. */
    transferred_call_ended_at?: string | null | undefined;
    /** merged and referred: how long the caller talked with the transfer target. Warm: from ended_at to transferred_call_ended_at. Cold: the carrier's call record, 0 when the target never really answered. */
    transferred_call_duration_seconds?: number | null | undefined;
    /** merged: how the call between the caller and the transfer target ended. caller_hangup: the caller hung up (on an outbound call, the person the agent called). transfer_target_hangup: the transfer target hung up. conversation_timeout: the call reached the agent's maximum call duration, counted from the start of the call. connection_lost: a line dropped, nobody hung up. Null when it cannot be told, and always null on a cold transfer. */
    transferred_call_end_reason?: OpenEnum<"caller_hangup" | "transfer_target_hangup" | "conversation_timeout" | "connection_lost"> | null | undefined;
    messages?: AgentSessionTransferMessage[] | undefined;
    created_at?: string | null | undefined;
}

/**
 * One line of a warm transfer's private consult call: `assistant` is the
 * agent briefing, `transfer_target` the person it dialed.
 */
export interface AgentSessionTransferMessage {
    role: OpenEnum<"assistant" | "transfer_target">;
    content: string;
    /** When the line was written to the session record. An `assistant` line is written once the agent has finished saying it, so this is after the end of its speech: `started_at` is when the agent started to speak. */
    created_at?: string | null | undefined;
    /** `assistant` lines: when the agent started to say it on the consult call, the moment the platform began to play its first audio. Measure the wait between the transfer's `answered_at` and the agent's briefing to this time, not to `created_at`. Null on `transfer_target` lines and on sessions recorded before the field existed. */
    started_at?: string | null | undefined;
    /** `assistant` lines: when the agent stopped saying it, the end of its audio, which includes the short silence the voice leaves at the end (about half a second), or the moment its sound stopped when it was interrupted. Null in the same cases as `started_at`. */
    ended_at?: string | null | undefined;
}

/**
 * A warm transfer's consult call, recorded apart from the caller, who
 * was on hold meanwhile. `transfer_id` is the transfer item's `call_id`.
 */
export interface AgentSessionTransferRecording {
    transfer_id: string;
    status: OpenEnum<"processing" | "complete" | "failed">;
    tracks: AgentSessionRecordingTrack[];
}

/**
 * What the platform measured for one conversation turn. The turn's
 * messages are in `items`, matched by `turn_id`.
 */
export interface AgentSessionTurn {
    turn_id: number;
    latency_summary?: AgentSessionLatencySummary | undefined;
}

export interface AgentSystemToolsConfig {
    hang_up_call?: boolean | undefined;
    hang_up_call_farewell_mode?: OpenEnum<"generated" | "fixed" | "off"> | undefined;
    hang_up_call_farewell_message?: string | undefined;
    hang_up_call_refuse_questions?: boolean | undefined;
    /** Beta. Key presses on outbound phone calls, for calls that reach an automated phone menu before a person. */
    press_keys?: AgentPressKeysConfig | undefined;
}

export interface AgentTemplate {
    key: string;
    /** Starts at 1 and goes up when the template's fields, text or content change. */
    version: number;
    direction: OpenEnum<"inbound" | "outbound">;
    industry: string | null;
    /** A lucide icon name. */
    icon: string;
    /** The conversation languages the template has content in, sorted. */
    languages: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af">[];
    /** The template's text in each UI language it has. A language may leave a field's label out, then the `en` label stands in. */
    i18n: Record<string, AgentTemplateLocaleText>;
    /** The values to give when creating an agent from the template. */
    fields: AgentTemplateField[];
    /** What an agent made from the template has, by conversation language. */
    content: Record<string, AgentTemplateContent>;
}

export interface AgentTemplateCardText {
    name: string;
    description: string;
    tags: string[];
}

export interface AgentTemplateContent {
    /** The agent config of the template in this conversation language, in the shape of the body of `PATCH /v1/agent/agents/{agent_id}/config`. Only the settings the template sets are present. */
    config: TemplateConfig;
    /** Simulation tests that suit an agent made from the template. */
    tests: AgentTemplateTest[];
}

export interface AgentTemplateField {
    /** The key of the field, as `fields` in a create names it. */
    key: string;
    required: boolean;
}

export interface AgentTemplateFieldText {
    label: string;
    placeholder?: string | undefined;
}

/** Gallery and setup-form text in one UI locale, already localized. */
export interface AgentTemplateLocaleText {
    name: string;
    description: string;
    agent_name: string;
    tags?: string[] | undefined;
    setup_items?: string[] | undefined;
    notes?: string[] | undefined;
    fields?: Record<string, AgentTemplateFieldText> | undefined;
}

/** Where an agent came from: the template and the template revision. */
export interface AgentTemplateRef {
    /** Identifier of the template the agent was created from. */
    key: string;
    /** Template revision the agent was created from. */
    version: number;
}

export interface AgentTemplateSummary {
    key: string;
    /** Starts at 1 and goes up when the template's fields, text or content change. */
    version: number;
    direction: OpenEnum<"inbound" | "outbound">;
    industry: string | null;
    /** A lucide icon name. */
    icon: string;
    /** The conversation languages the template has content in, sorted. */
    languages: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af">[];
    /** Name, description and tags in each UI language the template has. */
    i18n: Record<string, AgentTemplateCardText>;
}

/**
 * A simulation test created with the agent. Limits are the agent tests'
 * (testing/schemas.py); success conditions are the simulation's own
 * `{name, description}` conditions.
 */
export interface AgentTemplateTest {
    name: string;
    scenario: string;
    success_conditions: AgentTestSuccessCondition[];
}

export interface AgentTest {
    test_id: string;
    workspace_id: string;
    name: string;
    test_type: OpenEnum<"next_reply" | "tool" | "simulation">;
    /** The test folder the test is in (`/v1/agent/test-folders`), null outside any folder. */
    folder_id?: string | null | undefined;
    created_at: string;
    updated_at: string;
    conversation?: AgentTestMessage[] | undefined;
    expectation?: string | undefined;
    success_examples?: string[] | undefined;
    failure_examples?: string[] | undefined;
    referenced_tool?: AgentTestReferencedTool | null | undefined;
    tool_parameters?: AgentTestToolParameter[] | undefined;
    verify_absence?: boolean | undefined;
    simulation?: AgentTestSimulationConfig | null | undefined;
    /** The channel a Single Turn or Tool test plays. null is web_voice. A Simulation test has its own in simulation.channel. */
    channel?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound"> | null | undefined;
    dynamic_variables?: Record<string, string | number | boolean> | undefined;
    /** The judge of a `next_reply` or `simulation` test. Null follows the workspace's Tests settings (`GET /v1/agent/test-settings`). A `tool` test has no judge, it is null there. */
    judge?: AgentTestJudge | null | undefined;
    /** Agents this test is attached to. */
    agent_ids?: string[] | undefined;
}

export interface AgentTestAssertionResult {
    kind: OpenEnum<"tool_call" | "forbidden_tool" | "ended_by">;
    target: string;
    tool_id?: string | null | undefined;
    tool_type?: OpenEnum<"webhook" | "client" | "integration" | "system"> | null | undefined;
    passed: boolean;
    detail?: string | undefined;
}

export interface AgentTestBatch {
    batch_id: string;
    agent_id: string;
    /** The name of the batch, null when it has none. */
    name?: string | null | undefined;
    /** running until every run has finished. */
    status: OpenEnum<"running" | "completed">;
    completed: boolean;
    /** Every run of the batch, one per test and repeat. It is `queued` + `running` + `passed` + `failed` + `errors` + `cancelled`. */
    run_count: number;
    /** Runs that have not started. */
    queued: number;
    /** Runs in progress. */
    running: number;
    passed: number;
    failed: number;
    /** Runs in status `error`, which finished without a verdict. */
    errors: number;
    /** Runs in status `cancelled`. They are not counted in `errors`. */
    cancelled: number;
    /** passed / (passed + failed), null until a run passed or failed. Runs without a verdict (`error`, `cancelled`) never judged the agent and are left out. */
    pass_rate?: number | null | undefined;
    /** When the batch was first cancelled, null if it never was. */
    cancelled_at?: string | null | undefined;
    /** Where the batch was started: the console or the API. */
    trigger_source: OpenEnum<"console" | "api">;
    /** When the first run was created. */
    created_at: string;
    /** When the last run finished, null until the batch completed. */
    finished_at?: string | null | undefined;
    /** The runs of the batch. The list is empty where the runs are left out, with `include_runs=false` and in the answers to a cancel and to an update. */
    runs: AgentTestBatchRun[];
}

/** A run as a batch lists it: the run detail without its turn results. */
export interface AgentTestBatchRun {
    run_id: string;
    test_id: string;
    agent_id: string;
    batch_id?: string | null | undefined;
    test_type: OpenEnum<"next_reply" | "tool" | "simulation">;
    /** Which repeat of the test in its batch this run is. */
    repeat_index?: number | undefined;
    status: OpenEnum<"queued" | "running" | "passed" | "failed" | "error" | "cancelled">;
    /** The judge could not decide, or a tool call had no mock answer. */
    needs_review?: boolean | undefined;
    error?: string | undefined;
    /** The model that judged the run and the reasoning level it judged at. Null on a `tool` test, which has no judge, on a run that ended before its judge was asked, and on `next_reply` runs from before the field existed. Simulation runs from before the judge could be chosen have a null level. */
    judge?: AgentTestJudge | null | undefined;
    usage?: AgentTestRunUsage | undefined;
    created_at: string;
    started_at?: string | null | undefined;
    finished_at?: string | null | undefined;
    /** The reply a scripted test judged. */
    agent_reply?: string | undefined;
    judge_reasoning?: string | undefined;
    /** The agent draft's config hash the run tested. */
    config_hash?: string | undefined;
    latency_ms?: number | undefined;
    simulation_result?: AgentTestSimulationResult | null | undefined;
    /** The channel the run played. */
    channel?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound"> | null | undefined;
    turns_used?: number | undefined;
    ended_by?: OpenEnum<"agent" | "user" | "transfer" | "max_turns" | "timeout" | "error"> | null | undefined;
    mock_gaps?: AgentTestMockGap[] | undefined;
}

export interface AgentTestBatchSummary {
    batch_id: string;
    agent_id: string;
    /** The name of the batch, null when it has none. */
    name?: string | null | undefined;
    /** running until every run has finished. */
    status: OpenEnum<"running" | "completed">;
    completed: boolean;
    /** Every run of the batch, one per test and repeat. It is `queued` + `running` + `passed` + `failed` + `errors` + `cancelled`. */
    run_count: number;
    /** Runs that have not started. */
    queued: number;
    /** Runs in progress. */
    running: number;
    passed: number;
    failed: number;
    /** Runs in status `error`, which finished without a verdict. */
    errors: number;
    /** Runs in status `cancelled`. They are not counted in `errors`. */
    cancelled: number;
    /** passed / (passed + failed), null until a run passed or failed. Runs without a verdict (`error`, `cancelled`) never judged the agent and are left out. */
    pass_rate?: number | null | undefined;
    /** When the batch was first cancelled, null if it never was. */
    cancelled_at?: string | null | undefined;
    /** Where the batch was started: the console or the API. */
    trigger_source: OpenEnum<"console" | "api">;
    /** When the first run was created. */
    created_at: string;
    /** When the last run finished, null until the batch completed. */
    finished_at?: string | null | undefined;
}

export interface AgentTestBatchUpdatePayload {
    /** The new name. 1 to 120 characters after leading and trailing whitespace is removed, and a blank name is rejected. null removes the name. */
    name: string | null;
}

export interface AgentTestConditionResult {
    name: string;
    result: OpenEnum<"success" | "failure" | "unknown">;
    rationale?: string | undefined;
}

export interface AgentTestCreatePayload {
    name: string;
    test_type?: OpenEnum<"next_reply" | "tool" | "simulation"> | undefined;
    /** The test folder to put the test in (`/v1/agent/test-folders`). null, an empty value and `root` all mean outside any folder. An id that is not a folder of the workspace the test is created in is ignored, and the test is created outside any folder. */
    folder_id?: string | null | undefined;
    conversation?: AgentTestMessagePayload[] | undefined;
    expectation?: string | undefined;
    success_examples?: string[] | undefined;
    failure_examples?: string[] | undefined;
    referenced_tool?: AgentTestReferencedTool | null | undefined;
    tool_parameters?: AgentTestToolParameter[] | undefined;
    verify_absence?: boolean | undefined;
    simulation?: AgentTestSimulationConfig | null | undefined;
    /** The channel a `next_reply` or `tool` test plays, `web_voice` when left out. The agent speaks and has the tools as on that channel: client tools on `web_voice` only, `_transfer_call` on the two phone channels, `_press_keys` and `_skip_turn` on `phone_outbound`. A `tool` test cannot reference a tool its channel lacks. A `simulation` test has its own in `simulation.channel`. */
    channel?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound"> | null | undefined;
    dynamic_variables?: Record<string, string | number | boolean> | undefined;
    /** The judge of a `next_reply` or `simulation` test. Null follows the workspace's Tests settings (`GET /v1/agent/test-settings`). A `tool` test has no judge, it is null there. */
    judge?: AgentTestJudge | null | undefined;
    /** Agents to attach the test to. They must all be in one workspace, and the test is created there. Without agents the test goes into the API key owner's default workspace. */
    agent_ids?: string[] | undefined;
}

/**
 * The model that judges a `next_reply` or `simulation` test, and how much
 * it reasons before its verdict.
 */
export interface AgentTestJudge {
    /** One of the models `GET /v1/agent/llm-models` lists with `test_judge`. */
    model: string;
    /** One of the levels `test_judge.reasoning_levels` lists for the model. Null reasons at the model's default level. */
    reasoning_level?: OpenEnum<"off" | "low" | "medium" | "high" | "very_high"> | null | undefined;
}

export interface AgentTestMessage {
    role: OpenEnum<"agent" | "user">;
    text: string;
}

export interface AgentTestMessagePayload {
    role: OpenEnum<"agent" | "user">;
    text: string;
}

/**
 * Calls of one tool the test prepared no answer for. A run with a
 * gap never passes cleanly: it fails with needs_review.
 */
export interface AgentTestMockGap {
    tool_name: string;
    tool_id?: string | null | undefined;
    tool_type?: OpenEnum<"webhook" | "client" | "integration" | "system"> | null | undefined;
    source: OpenEnum<"missing" | "unmatched">;
    calls?: number | undefined;
}

/**
 * How one tool argument is compared: exact string equality, a regular
 * expression searched in the value, or mere presence. Regexes are
 * JavaScript without flags, mock conditions run in the runtime as written
 * and assertions are translated to Python for scoring.
 */
export interface AgentTestParamMatcher {
    type?: OpenEnum<"exact" | "regex" | "any"> | undefined;
    value?: string | null | undefined;
}

/**
 * Tool the runner should (or should not) observe on the next turn. A
 * webhook or client tool is referenced by its library id, an integration
 * tool by "<provider_key>:<tool_name>" (for example
 * "google_calendar:create_event"), a system tool by its tool name (for
 * example "_end_call"). `name` may be left out for a system tool.
 */
export interface AgentTestReferencedTool {
    id: string;
    name: string;
    type?: OpenEnum<"webhook" | "client" | "integration" | "system"> | undefined;
    description?: string | undefined;
}

export interface AgentTestRun {
    run_id: string;
    test_id: string;
    agent_id: string;
    batch_id?: string | null | undefined;
    test_type: OpenEnum<"next_reply" | "tool" | "simulation">;
    /** Which repeat of the test in its batch this run is. */
    repeat_index?: number | undefined;
    status: OpenEnum<"queued" | "running" | "passed" | "failed" | "error" | "cancelled">;
    /** The judge could not decide, or a tool call had no mock answer. */
    needs_review?: boolean | undefined;
    error?: string | undefined;
    /** The model that judged the run and the reasoning level it judged at. Null on a `tool` test, which has no judge, on a run that ended before its judge was asked, and on `next_reply` runs from before the field existed. Simulation runs from before the judge could be chosen have a null level. */
    judge?: AgentTestJudge | null | undefined;
    usage?: AgentTestRunUsage | undefined;
    created_at: string;
    started_at?: string | null | undefined;
    finished_at?: string | null | undefined;
    /** The reply a scripted test judged. */
    agent_reply?: string | undefined;
    judge_reasoning?: string | undefined;
    /** The agent draft's config hash the run tested. */
    config_hash?: string | undefined;
    latency_ms?: number | undefined;
    simulation_result?: AgentTestSimulationResult | null | undefined;
    /** The channel the run played. */
    channel?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound"> | null | undefined;
    turns_used?: number | undefined;
    ended_by?: OpenEnum<"agent" | "user" | "transfer" | "max_turns" | "timeout" | "error"> | null | undefined;
    mock_gaps?: AgentTestMockGap[] | undefined;
    /** The models a `simulation` run played with. Null on a `next_reply` or `tool` run: the judge is in `judge`, and the agent's own model is the one in its configuration. */
    models?: AgentTestRunModels | null | undefined;
    /** What the agent said and the tools it ran in the tested turn of a `next_reply` run, in the entries of `simulation_result`. A `tool` or `simulation` run, and a run that has not executed (queued, failed to prepare, cancelled before it started), have null. */
    next_reply_result?: AgentTestSingleStepResult | null | undefined;
    /** What the agent said and the tools it ran in the tested turn of a `tool` run, in the entries of `simulation_result`. A `next_reply` or `simulation` run, and a run that has not executed, have null. A tool call's `mocked` is null: a single-step run does not report mocks. */
    tool_result?: AgentTestSingleStepResult | null | undefined;
    /** The test as it was when the run started, as `GET /v1/agent/tests/{test_id}` reads a test, without `agent_ids`. Dynamic variables stay the `{{name}}` placeholders the test holds. Compare the snapshots of two runs to see what changed in the test between them. It stays after the test is deleted. null on a run from before snapshots were kept. */
    test_snapshot?: AgentTestSnapshot | null | undefined;
}

export interface AgentTestRunLLMCharge {
    /** Whose tokens: the agent, the simulated user, or the judge. */
    participant: OpenEnum<"agent" | "simulated_user" | "judge">;
    model: string;
    /** What these tokens charged, in USD. */
    amount_usd: string;
    input?: AgentTestRunTokenCharge | null | undefined;
    cache_read?: AgentTestRunTokenCharge | null | undefined;
    cache_write_5m?: AgentTestRunTokenCharge | null | undefined;
    cache_write_1h?: AgentTestRunTokenCharge | null | undefined;
    output?: AgentTestRunTokenCharge | null | undefined;
}

export interface AgentTestRunModels {
    /** The model the agent draft was configured with when the run started, as `llm.model` names it; on a custom LLM the model name of its endpoint. A run recorded before the configured model was kept gives the model name it stored: as stored on a custom LLM, a model id where it maps to one, otherwise null. */
    agent?: string | null | undefined;
    /** The model id that played the simulated user. Null when the run did not get as far as naming it. */
    simulated_user?: string | null | undefined;
}

export interface AgentTestRunPlatformFee {
    /** USD per agent reply. */
    rate_usd: string;
    /** `agent_replies` times `rate_usd`. */
    amount_usd: string;
}

export interface AgentTestRunSummary {
    run_id: string;
    test_id: string;
    agent_id: string;
    batch_id?: string | null | undefined;
    test_type: OpenEnum<"next_reply" | "tool" | "simulation">;
    /** Which repeat of the test in its batch this run is. */
    repeat_index?: number | undefined;
    status: OpenEnum<"queued" | "running" | "passed" | "failed" | "error" | "cancelled">;
    /** The judge could not decide, or a tool call had no mock answer. */
    needs_review?: boolean | undefined;
    error?: string | undefined;
    /** The model that judged the run and the reasoning level it judged at. Null on a `tool` test, which has no judge, on a run that ended before its judge was asked, and on `next_reply` runs from before the field existed. Simulation runs from before the judge could be chosen have a null level. */
    judge?: AgentTestJudge | null | undefined;
    usage?: AgentTestRunUsage | undefined;
    created_at: string;
    started_at?: string | null | undefined;
    finished_at?: string | null | undefined;
}

export interface AgentTestRunTokenCharge {
    tokens: number;
    amount_usd: string;
}

export interface AgentTestRunUsage {
    agent_replies?: number | undefined;
    /** What the run was charged in USD. `0` on a finished run that is not charged. Null until the run's charge is settled. */
    cost_usd?: string | null | undefined;
    /** The fee per agent reply. Null unless charged. */
    platform_fee?: AgentTestRunPlatformFee | null | undefined;
    /** LLM tokens, one entry per participant and model, by token category. With `platform_fee` they add up to `cost_usd`. Empty unless charged. */
    llm?: AgentTestRunLLMCharge[] | undefined;
}

/** The Tests settings of a workspace, shared by every test in it. */
export interface AgentTestSettings {
    /** The workspace these settings belong to. */
    workspace_id: string;
    /** The judge of a Single Turn or Simulation test that names no `judge` of its own, with the reasoning level it judges at. Always the judge such a test is judged by. */
    judge: AgentTestJudge;
    /** True while the workspace has not set `judge` and reads the platform default. */
    judge_is_default: boolean;
}

/** Only the fields sent change. */
export interface AgentTestSettingsPatch {
    /** Null goes back to the platform default. Left out, unchanged. */
    judge?: AgentTestJudge | null | undefined;
}

/** Deterministic checks run before the judge, no LLM involved. */
export interface AgentTestSimulationAssertions {
    tool_calls?: AgentTestToolCallAssertion[] | undefined;
    forbidden_tools?: AgentTestReferencedTool[] | undefined;
    ended_by?: OpenEnum<"agent" | "user" | "transfer" | "any"> | null | undefined;
}

export interface AgentTestSimulationConfig {
    scenario: string;
    max_turns?: number | undefined;
    success_conditions: AgentTestSuccessCondition[];
    assertions?: AgentTestSimulationAssertions | undefined;
    tool_mocks?: AgentTestToolMocks | undefined;
    simulated_user_model?: string | null | undefined;
    repeat_count?: number | undefined;
    channel?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound"> | null | undefined;
    context?: AgentTestSimulationContext | undefined;
}

/**
 * The run's platform context switches, the agent config's `context`
 * section for a test. Off so a date pinned in the prompt holds.
 */
export interface AgentTestSimulationContext {
    current_time?: boolean | undefined;
}

/**
 * The simulation run's result: what was said, what the agent called,
 * the deterministic assertions and the judge's per-condition verdicts.
 */
export interface AgentTestSimulationResult {
    transcript?: AgentTestTranscriptMessage[] | undefined;
    tool_calls?: AgentTestToolCallRecord[] | undefined;
    assertions?: AgentTestAssertionResult[] | undefined;
    conditions?: AgentTestConditionResult[] | undefined;
    summary?: string | undefined;
    passed?: boolean | undefined;
    llm_endpoint_errors?: AgentSessionLlmEndpointError[] | undefined;
    llm_fallbacks?: AgentSessionLlmFallback[] | undefined;
}

/**
 * A Single Turn or Tool run's tested turn: what the agent said and the
 * tools it ran, in the entries a simulation result has.
 */
export interface AgentTestSingleStepResult {
    transcript?: AgentTestTranscriptMessage[] | undefined;
    tool_calls?: AgentTestToolCallRecord[] | undefined;
}

/**
 * A test as the public API reads it, less the agents it is attached to.
 * A run keeps one from when it started.
 */
export interface AgentTestSnapshot {
    test_id: string;
    workspace_id: string;
    name: string;
    test_type: OpenEnum<"next_reply" | "tool" | "simulation">;
    /** The test folder the test is in (`/v1/agent/test-folders`), null outside any folder. */
    folder_id?: string | null | undefined;
    created_at: string;
    updated_at: string;
    conversation?: AgentTestMessage[] | undefined;
    expectation?: string | undefined;
    success_examples?: string[] | undefined;
    failure_examples?: string[] | undefined;
    referenced_tool?: AgentTestReferencedTool | null | undefined;
    tool_parameters?: AgentTestToolParameter[] | undefined;
    verify_absence?: boolean | undefined;
    simulation?: AgentTestSimulationConfig | null | undefined;
    /** The channel a Single Turn or Tool test plays. null is web_voice. A Simulation test has its own in simulation.channel. */
    channel?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound"> | null | undefined;
    dynamic_variables?: Record<string, string | number | boolean> | undefined;
    /** The judge of a `next_reply` or `simulation` test. Null follows the workspace's Tests settings (`GET /v1/agent/test-settings`). A `tool` test has no judge, it is null there. */
    judge?: AgentTestJudge | null | undefined;
}

/** One natural-language criterion the judge scores on the whole conversation. */
export interface AgentTestSuccessCondition {
    name: string;
    description: string;
}

export interface AgentTestSummary {
    test_id: string;
    workspace_id: string;
    name: string;
    test_type: OpenEnum<"next_reply" | "tool" | "simulation">;
    /** The test folder the test is in (`/v1/agent/test-folders`), null outside any folder. */
    folder_id?: string | null | undefined;
    /** Agents this test is attached to. */
    agent_ids?: string[] | undefined;
    created_at: string;
    updated_at: string;
}

export interface AgentTestTool {
    /** The id to reference in tests. Webhook and client tools use their tool id, integration tools use <provider_key>:<tool_name>, system tools use their tool name, such as _end_call. */
    id: string;
    name: string;
    type: OpenEnum<"webhook" | "client" | "integration" | "system">;
    description?: string | undefined;
    /** The integration provider, integration tools only. */
    provider_key?: string | null | undefined;
    /** An integration tool that changes data. It cannot run for real in a test. */
    writes?: boolean | undefined;
    /** The tool answers from its own mock when a simulation mocks every tool and the test has no entry for it. Always true for a system tool, which never takes a mock. */
    has_own_mock?: boolean | undefined;
    /** False for a client tool that does not wait for an answer, which cannot be mocked. */
    expects_response?: boolean | undefined;
    /** False for client tools, which need a client and never run on phone calls. */
    available_on_phone?: boolean | undefined;
    /** The channels the agent has the tool on. Client tools are on web_voice only, _transfer_call on the two phone channels, _press_keys and _skip_turn on phone_outbound. */
    channels?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound">[] | undefined;
}

/**
 * The agent must have called this tool, optionally with matching
 * arguments, between min_calls and max_calls times (calls that match).
 */
export interface AgentTestToolCallAssertion {
    tool: AgentTestReferencedTool;
    params?: Record<string, AgentTestParamMatcher> | undefined;
    min_calls?: number | undefined;
    max_calls?: number | null | undefined;
}

/** One tool the agent invoked in a test run, as the runtime recorded it. */
export interface AgentTestToolCallRecord {
    id?: string | undefined;
    tool_name?: string | undefined;
    tool_source?: string | undefined;
    input?: Record<string, unknown> | undefined;
    status?: string | undefined;
    output?: string | null | undefined;
    error?: string | null | undefined;
    mocked?: boolean | null | undefined;
    mock_source?: OpenEnum<"test" | "tool" | "missing" | "unmatched" | "real"> | null | undefined;
    node_id?: string | undefined;
    turn_id?: number | null | undefined;
    created_at?: string | null | undefined;
    seq?: number | null | undefined;
}

/**
 * A canned result for one library or integration tool, optionally gated
 * on the call arguments. A system tool takes no mock.
 */
export interface AgentTestToolMock {
    tool: AgentTestReferencedTool;
    result?: unknown | undefined;
    status?: number | null | undefined;
    when?: Record<string, AgentTestParamMatcher> | null | undefined;
    error?: boolean | undefined;
}

/**
 * all: every tool answers from a mock, except real_tools, which run for
 * real. selected: only the listed tools do, the rest follow fallback.
 * none: every tool hits its real endpoint.
 */
export interface AgentTestToolMocks {
    strategy?: OpenEnum<"all" | "selected" | "none"> | undefined;
    fallback?: OpenEnum<"error" | "real"> | undefined;
    tools?: AgentTestToolMock[] | undefined;
    real_tools?: AgentTestReferencedTool[] | undefined;
}

export interface AgentTestToolParameter {
    name: string;
    value: string | number | boolean;
    type?: OpenEnum<"string" | "number" | "boolean"> | null | undefined;
}

export interface AgentTestTranscriptMessage {
    role: OpenEnum<"user" | "agent">;
    text?: string | undefined;
    turn_id?: number | null | undefined;
    node_id?: string | null | undefined;
    created_at?: string | null | undefined;
    seq?: number | null | undefined;
    answered_by_model?: AgentSessionLlmModelRef | null | undefined;
    tool_line?: boolean | null | undefined;
}

export interface AgentTestUpdatePayload {
    name?: string | null | undefined;
    test_type?: OpenEnum<"next_reply" | "tool" | "simulation"> | null | undefined;
    /** The test folder to put the test in (`/v1/agent/test-folders`). null, an empty value and `root` all mean outside any folder. Leave it out to keep the test where it is. A folder that does not exist is a 404. */
    folder_id?: string | null | undefined;
    conversation?: AgentTestMessagePayload[] | null | undefined;
    expectation?: string | null | undefined;
    success_examples?: string[] | null | undefined;
    failure_examples?: string[] | null | undefined;
    referenced_tool?: AgentTestReferencedTool | null | undefined;
    tool_parameters?: AgentTestToolParameter[] | null | undefined;
    verify_absence?: boolean | null | undefined;
    simulation?: AgentTestSimulationConfig | null | undefined;
    /** The channel a `next_reply` or `tool` test plays. `null` puts it back on `web_voice`. */
    channel?: OpenEnum<"web_voice" | "phone_inbound" | "phone_outbound"> | null | undefined;
    dynamic_variables?: Record<string, string | number | boolean> | null | undefined;
    /** The judge of a `next_reply` or `simulation` test. Null follows the workspace's Tests settings (`GET /v1/agent/test-settings`). A `tool` test has no judge, it is null there. Left out, the test keeps its judge. */
    judge?: AgentTestJudge | null | undefined;
}

export interface AgentTool {
    tool_id: string;
    workspace_id: string;
    name: string;
    description?: string | undefined;
    tool_type: OpenEnum<"webhook" | "client">;
    method: OpenEnum<"GET" | "POST" | "PUT" | "PATCH" | "DELETE">;
    url: string;
    /** How many agents reference this tool in their draft configuration. */
    used_by?: number | undefined;
    created_at: string;
    updated_at: string;
    /** Older shape of `parameters`: each entry becomes a required string parameter. Mutually exclusive with `parameters` in one request. Reads return both, `arguments` being the string parameters of the schema. */
    arguments?: AgentWebhookArgumentPayload[] | undefined;
    /** Call parameters as a JSON Schema object (draft 2020-12): `type: object` (filled in when omitted), `properties`, `required`. Standard meaning throughout: `required` means the key must be present, `type: ["string", "null"]` allows null, `minLength: 1` makes a string non-empty, `enum` and `pattern` constrain the value, `default` fills a key the model left out. Mutually exclusive with `arguments` in one request. A tool created with `parameters` starts in `parameter_mode: strict`. */
    parameters: Record<string, unknown>;
    /** Whether the agent runtime checks each call's arguments against `parameters` before running the tool. `legacy` (the default for tools created with `arguments`, and every tool from before this field existed): no check, the model's arguments run as sent. `strict` (the default for tools created with `parameters`): a call that does not satisfy the schema is refused and the model is told to ask the caller for the missing information, and the LLM provider's constrained decoding is turned on where the model supports it (OpenAI models and a custom OpenAI-compatible endpoint receive the tool with `strict: true`, Gemini on the platform's native channel runs validated function calling). Changing `parameters` never changes the mode, and the mode can be changed on its own. */
    parameter_mode?: OpenEnum<"legacy" | "strict"> | undefined;
    content_type: string;
    body_template?: string | undefined;
    headers?: ToolHeader[] | undefined;
    timeout_seconds: number;
    error_handling: OpenEnum<"passthrough" | "hide">;
    mock_responses?: AgentWebhookMockResponsePayload[] | undefined;
    expects_response?: boolean | undefined;
    execution_mode?: OpenEnum<"blocking" | "fire_and_forget" | "background"> | undefined;
    /** What the caller hears as this tool starts, when the agent's own reply has not said anything yet. `auto` (the default for a new tool): the platform decides for each call whether a line is worth saying, and the model writes the line when one is said. `static`: the agent says `message` as written (required, one language). `off`: nothing (what a tool created before this field reads as). Applies to blocking webhook tools and to client tools with `expects_response: true`. It is stored but not used for other tools. */
    pre_tool_speech?: AgentToolPreToolSpeech | undefined;
    /** Request signing state. Secrets are write-only: rotate returns the new one once. */
    signing?: AgentWebhookToolSigningStatus | undefined;
    /** Problems with a saved tool that do not stop it from being saved. Empty when there are none. */
    warnings?: AgentToolWarning[] | undefined;
}

/** Console payload minus the folder concept (folders are console-only). */
export interface AgentToolCreatePayload {
    name: string;
    description?: string | undefined;
    tool_type?: OpenEnum<"webhook" | "client"> | undefined;
    /** Older shape of `parameters`: each entry becomes a required string parameter. Mutually exclusive with `parameters` in one request. Reads return both, `arguments` being the string parameters of the schema. */
    arguments?: AgentWebhookArgumentPayload[] | undefined;
    /** Call parameters as a JSON Schema object (draft 2020-12): `type: object` (filled in when omitted), `properties`, `required`. Standard meaning throughout: `required` means the key must be present, `type: ["string", "null"]` allows null, `minLength: 1` makes a string non-empty, `enum` and `pattern` constrain the value, `default` fills a key the model left out. Mutually exclusive with `arguments` in one request. A tool created with `parameters` starts in `parameter_mode: strict`. */
    parameters?: Record<string, unknown> | null | undefined;
    /** Whether the agent runtime checks each call's arguments against `parameters` before running the tool. `legacy` (the default for tools created with `arguments`, and every tool from before this field existed): no check, the model's arguments run as sent. `strict` (the default for tools created with `parameters`): a call that does not satisfy the schema is refused and the model is told to ask the caller for the missing information, and the LLM provider's constrained decoding is turned on where the model supports it (OpenAI models and a custom OpenAI-compatible endpoint receive the tool with `strict: true`, Gemini on the platform's native channel runs validated function calling). Changing `parameters` never changes the mode, and the mode can be changed on its own. */
    parameter_mode?: OpenEnum<"legacy" | "strict"> | null | undefined;
    method?: OpenEnum<"GET" | "POST" | "PUT" | "PATCH" | "DELETE"> | undefined;
    url?: string | undefined;
    content_type?: string | undefined;
    /** Request body sent for non-GET calls. `{{argument}}`, `{{system.*}}` and custom session variable placeholders are filled in at call time; a missing or null value becomes empty, except outside a JSON string, as described next. When the body's content type is JSON (the default `application/json`, any `+json` type, or a `Content-Type` header saying so), a placeholder inside a JSON string, such as `{"note": "{{note}}"}`, is JSON-escaped, so quotes, backslashes and newlines in the value keep the body valid JSON. A placeholder outside a string, such as `{"count": {{count}}}`, is inserted as is, so it can carry a number, boolean or object; when its value is missing or null it becomes `null`, as in `{"count": null}`, so an optional parameter the agent leaves out keeps the body valid JSON; a template that is only one placeholder sends no body then. Other content types are filled in as is. The body is only this template: parameters are not added on their own. With an empty template a non-GET call sends no body, and a parameter that `url` and `headers` do not reference either never reaches the endpoint. */
    body_template?: string | undefined;
    headers?: AgentWebhookHeaderPayload[] | undefined;
    timeout_seconds?: number | undefined;
    error_handling?: OpenEnum<"passthrough" | "hide"> | undefined;
    mock_responses?: AgentWebhookMockResponsePayload[] | undefined;
    expects_response?: boolean | undefined;
    execution_mode?: OpenEnum<"blocking" | "fire_and_forget" | "background"> | undefined;
    /** What the caller hears as this tool starts, when the agent's own reply has not said anything yet. `auto` (the default for a new tool): the platform decides for each call whether a line is worth saying, and the model writes the line when one is said. `static`: the agent says `message` as written (required, one language). `off`: nothing (what a tool created before this field reads as). Applies to blocking webhook tools and to client tools with `expects_response: true`. It is stored but not used for other tools. */
    pre_tool_speech?: AgentToolPreToolSpeech | null | undefined;
}

export interface AgentToolPreToolSpeech {
    mode: OpenEnum<"auto" | "off" | "static">;
    /** What to say. Required, and only used, when `mode` is `static`. */
    message?: string | undefined;
}

export interface AgentToolSigningSecret {
    /** The new signing secret. Store it now: it is never returned again. */
    secret: string;
    signing: AgentWebhookToolSigningStatus;
}

export interface AgentToolSummary {
    tool_id: string;
    workspace_id: string;
    name: string;
    description?: string | undefined;
    tool_type: OpenEnum<"webhook" | "client">;
    method: OpenEnum<"GET" | "POST" | "PUT" | "PATCH" | "DELETE">;
    url: string;
    /** How many agents reference this tool in their draft configuration. */
    used_by?: number | undefined;
    created_at: string;
    updated_at: string;
}

/**
 * Result of one real request to a webhook tool's endpoint. A failure to
 * reach your endpoint is reported in `error`, not as an HTTP error.
 */
export interface AgentToolTestResult {
    /** HTTP status your endpoint returned; null when it was never reached. */
    status_code?: number | null | undefined;
    /** Reason phrase that came with the status, if any. */
    status_text?: string | undefined;
    /** Time from sending the request to the response, in milliseconds. */
    latency_ms: number;
    /** Response body as text, cut to a size limit (see `response_truncated`). */
    response_body?: string | undefined;
    /** Response headers from your endpoint. */
    response_headers?: Record<string, string> | undefined;
    /** True when `response_body` was cut because the response was larger than the limit. */
    response_truncated?: boolean | undefined;
    /** Short reason when the request could not be completed; null when your endpoint answered. */
    error?: string | null | undefined;
}

export interface AgentToolUpdatePayload {
    name?: string | null | undefined;
    description?: string | null | undefined;
    /** Older shape of `parameters`: each entry becomes a required string parameter. Mutually exclusive with `parameters` in one request. Reads return both, `arguments` being the string parameters of the schema. */
    arguments?: AgentWebhookArgumentPayload[] | null | undefined;
    /** Call parameters as a JSON Schema object (draft 2020-12): `type: object` (filled in when omitted), `properties`, `required`. Standard meaning throughout: `required` means the key must be present, `type: ["string", "null"]` allows null, `minLength: 1` makes a string non-empty, `enum` and `pattern` constrain the value, `default` fills a key the model left out. Mutually exclusive with `arguments` in one request. A tool created with `parameters` starts in `parameter_mode: strict`. */
    parameters?: Record<string, unknown> | null | undefined;
    /** Whether the agent runtime checks each call's arguments against `parameters` before running the tool. `legacy` (the default for tools created with `arguments`, and every tool from before this field existed): no check, the model's arguments run as sent. `strict` (the default for tools created with `parameters`): a call that does not satisfy the schema is refused and the model is told to ask the caller for the missing information, and the LLM provider's constrained decoding is turned on where the model supports it (OpenAI models and a custom OpenAI-compatible endpoint receive the tool with `strict: true`, Gemini on the platform's native channel runs validated function calling). Changing `parameters` never changes the mode, and the mode can be changed on its own. */
    parameter_mode?: OpenEnum<"legacy" | "strict"> | null | undefined;
    method?: OpenEnum<"GET" | "POST" | "PUT" | "PATCH" | "DELETE"> | null | undefined;
    url?: string | null | undefined;
    content_type?: string | null | undefined;
    /** Request body sent for non-GET calls. `{{argument}}`, `{{system.*}}` and custom session variable placeholders are filled in at call time; a missing or null value becomes empty, except outside a JSON string, as described next. When the body's content type is JSON (the default `application/json`, any `+json` type, or a `Content-Type` header saying so), a placeholder inside a JSON string, such as `{"note": "{{note}}"}`, is JSON-escaped, so quotes, backslashes and newlines in the value keep the body valid JSON. A placeholder outside a string, such as `{"count": {{count}}}`, is inserted as is, so it can carry a number, boolean or object; when its value is missing or null it becomes `null`, as in `{"count": null}`, so an optional parameter the agent leaves out keeps the body valid JSON; a template that is only one placeholder sends no body then. Other content types are filled in as is. The body is only this template: parameters are not added on their own. With an empty template a non-GET call sends no body, and a parameter that `url` and `headers` do not reference either never reaches the endpoint. */
    body_template?: string | null | undefined;
    /** Replaces the whole header list; a header left out is deleted. Send back what Get Tool returned, changed where you want: a write-only header read back with `value: null` keeps its stored value. */
    headers?: ToolHeaderInput[] | null | undefined;
    timeout_seconds?: number | null | undefined;
    error_handling?: OpenEnum<"passthrough" | "hide"> | null | undefined;
    mock_responses?: AgentWebhookMockResponsePayload[] | null | undefined;
    expects_response?: boolean | null | undefined;
    execution_mode?: OpenEnum<"blocking" | "fire_and_forget" | "background"> | null | undefined;
    /** What the caller hears as this tool starts, when the agent's own reply has not said anything yet. `auto` (the default for a new tool): the platform decides for each call whether a line is worth saying, and the model writes the line when one is said. `static`: the agent says `message` as written (required, one language). `off`: nothing (what a tool created before this field reads as). Applies to blocking webhook tools and to client tools with `expects_response: true`. It is stored but not used for other tools. */
    pre_tool_speech?: AgentToolPreToolSpeech | null | undefined;
}

export interface AgentToolWarning {
    /** `parameters_not_sent`: the tool sends a request body but has no `body_template`, and these parameters appear in neither `url` nor `headers`, so they never reach the endpoint. */
    code: "parameters_not_sent";
    /** Names of the parameters the endpoint will not receive. */
    parameters: string[];
    message: string;
}

export interface AgentToolsConfig {
    enabled?: boolean | undefined;
    tool_ids?: string[] | undefined;
    system_tools?: AgentSystemToolsConfig | undefined;
    /** Integration connections mounted on the agent. Each item is the snapshot taken when the connection was mounted: it carries no credentials and no live status, so read the connection (`connection_id`) for its current status. A published version lists what was mounted when it was published. Read-only: config updates cannot change it. */
    integrations?: AgentIntegration[] | undefined;
}

export interface AgentToolsPatch {
    enabled?: boolean | null | undefined;
    /** Replaces the attached tool set wholesale. Every id must be an existing tool in the agent's workspace, else 422. */
    tool_ids?: string[] | null | undefined;
    system_tools?: SystemToolsPatch | null | undefined;
}

export interface AgentTransferDestination {
    type?: OpenEnum<"phone" | "sip"> | undefined;
    label?: string | undefined;
    /** Destination in E.164, for type `phone`. Calls through a number bought on the platform can only be transferred to the supported countries. A number in another country is dialed by your own carrier, so it needs an imported SIP number: any imported number for a cold transfer, one with termination configured for a warm transfer. Without such a number in the team the write is rejected. On a call through any other number the destination is left out, and the agent cannot transfer to it. */
    phone_number?: string | null | undefined;
    /** Destination for type `sip`: the SIP address to transfer the call to, written `sip:user@host[:port][;transport=udp|tcp|tls]`, for example `sip:support@pbx.example.com`. The host must be a public domain name or IP address, and a `sips:` URI uses TLS. The URI holds only the address, in at most 512 characters: a password, headers or any other parameter is rejected, so use `auth_username` and `auth_password` for credentials and `headers` for SIP headers. Dynamic variables are not supported in the URI. */
    sip_uri?: string | null | undefined;
    /** Keys pressed once the destination answers, to reach an extension behind a main number or to get through a fixed phone menu, such as `204` or `ww1w204#`. Optional, for `phone` and `sip` destinations. Allowed: `0-9`, `*`, `#`, `w` (a half-second pause) and `W` (a one-second pause), at most 32 of them. A custom dynamic variable such as `{{extension}}` is filled in for each session; system variables are not supported. The value as written, variables included, is at most 100 characters and holds at most 4 variables, each occurrence of a repeated variable counted. When a session has no usable value for it (missing, empty, or not keys once filled in), a transfer to this destination is refused on that session and the agent tells the caller; with `variables.on_missing` set to `reject`, a missing value refuses the session like any other variable. Pressed on warm transfers only: a cold transfer saves it but presses nothing. With `warm_human_detection` on, and always for `direct`, the transfer counts as answered only once a person speaks after the keys: see `warm_human_detection`. Do not put sensitive values in it, because it travels with the call setup. Empty or absent means no keys. */
    post_dial_digits?: string | undefined;
    /** SIP destinations only: custom SIP headers sent with the transferred call, as an object of header names and values, up to 20. A name starts with `X-` followed by letters, digits and hyphens, at most 64 characters in all, or is `User-to-User`. Names are not case-sensitive and `X-Fish-` names are reserved for headers the platform adds itself. A value is 1 to 1024 printable ASCII characters (128 for `User-to-User`) and can contain dynamic variables such as `{{customer_id}}`, filled in when the session starts. When a value cannot be filled in for a call, for example because a variable has no value and no default, the destination is left out of that call. A warm transfer sends the headers on the call the agent places to the destination. A cold transfer hands them to the caller's carrier, which decides whether to pass them on. */
    headers?: Record<string, string> | undefined;
    description?: string | undefined;
    mode?: OpenEnum<"cold" | "warm"> | undefined;
    warm_connect?: OpenEnum<"confirm" | "briefing" | "direct"> | undefined;
    warm_briefing_instructions?: string | undefined;
    /** How `warm_briefing_instructions` is used. Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. `prompt` (the default): the instructions guide the agent, which words the briefing itself and adds what it knows about the call. `fixed`: the instructions, with `{{variable}}` placeholders filled in, are exactly what the agent says to the person who answers, with nothing added. With `briefing`, the caller is connected once it is said. With `confirm`, the agent then waits for the person's answer and can still tell them more about the call if they ask. When `warm_briefing_instructions` is empty, or only whitespace once placeholders are filled in, `fixed` works like `prompt`. With `warm_press_keys` on and `warm_human_detection` off, the agent first gets through the phone menu and says the instructions once a person answers. */
    warm_briefing_type?: OpenEnum<"prompt" | "fixed"> | undefined;
    warm_briefing_speed?: number | null | undefined;
    warm_ring_timeout_seconds?: number | undefined;
    warm_confirm_timeout_seconds?: number | undefined;
    /** Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. When true, once the destination answers, the agent stays silent until the other side speaks, then classifies the pickup. A person is briefed as usual. Voicemail or an IVR (phone menu) ends the transfer as failed. A hold queue or silence keeps the agent waiting until `warm_confirm_timeout_seconds` ends the attempt as unreachable. With `post_dial_digits` set, the main number answers first, so the transfer counts as answered only once a person speaks after the keys: hold messages and ringing before that keep the agent silent and waiting. `warm_ring_timeout_seconds`, counted from the dial, bounds that wait and ends it as no answer; `warm_confirm_timeout_seconds` starts when the person speaks. A `direct` destination with `post_dial_digits` always waits this way, then joins the caller once the person has spoken and paused for 1.5 seconds without saying more. If the person keeps talking, the caller is joined about 3 seconds after the person is first heard, once what they said so far has been checked (up to about 3 seconds more). Voicemail or an IVR recognized while it waits fails the transfer instead. A failed transfer follows `on_failure`. Leave it off for destinations whose people are only reachable through a phone menu, because the menu stops the transfer. */
    warm_human_detection?: boolean | undefined;
    /** Beta. Key presses on the call in which the agent reaches this destination, for a number that an automated phone menu answers before a person does. Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. It has no effect while warm_human_detection is true, because that setting ends the transfer when a phone menu answers. With warm_briefing_type `fixed`, the agent gets through the menu first and says `warm_briefing_instructions` word for word once a person answers, unless that text is empty or only whitespace once placeholders are filled in, in which case it words the briefing itself as with `prompt`. The time spent in the menu counts toward `warm_confirm_timeout_seconds`, so such a destination usually needs a longer one. Absent means off. The list of destinations is replaced as a whole, so a destination sent without the field has it off. */
    warm_press_keys?: AgentTransferPressKeys | undefined;
    /** Compatibility option for warm transfers whose warm_connect is `confirm` or `briefing`, ignored for cold transfers and `direct`. Absent or true (recommended): on the call in which the agent briefs the destination, the agent uses the same turn-taking (response timing: `eagerness`, `response_wait_ms` and `response_max_wait_ms`), interruption (`interruption_sensitivity` and `interruption_ignore_phrases`) and language (`voice.speaking_language`) settings as on the call with the caller. False: that call keeps the older fixed behavior. Destinations that existed before this setting were set to false so their behavior did not change. Either way the destination can interrupt the agent on that call, whatever `interruptible` is set to, except while the agent says `warm_briefing_instructions` word for word under warm_briefing_type `fixed`; talking over that line does not stop it. A destination sent without the field keeps the value of the existing destination it replaces (same label, else a renamed one with the same phone number or SIP URI) and is true when it is new. Send true to switch a destination to the agent's settings. */
    warm_consult_uses_agent_settings?: boolean | undefined;
    on_failure?: AgentTransferOnFailure | undefined;
    announcement_mode?: OpenEnum<"generated" | "fixed" | "off"> | undefined;
    announcement_message?: string | undefined;
    /** Warm transfers only (all three `warm_connect` options), ignored for cold transfers. When true, the caller and the person at the destination both hear a built-in tone of about one second the moment the destination is connected into the caller's call. Independent of `warm_connected_announcement_mode`: both can be on, and then the tone plays first and the announcement follows. Default false: no tone. Kept when the transfer is switched to cold, and has no effect there. */
    warm_connected_tone?: boolean | undefined;
    /** Warm transfers only (all three `warm_connect` options), ignored for cold transfers. A line the agent says, in its own voice, to the caller and the person at the destination right after they are connected, played once and not interruptible, after which the agent leaves. Independent of `warm_connected_tone`: when both are on, the tone plays first and this line follows. `off` (default): no line. `generated`: the agent writes one short line in the caller's language telling both sides who they are connected with and why, starting when the transfer starts; `warm_connected_announcement_instructions` can replace what the line says. `fixed`: the agent says `warm_connected_announcement_message` word for word. The line plays only once its voice is ready, and nothing replaces it: when they connect it is checked once, and with `warm_connected_tone` on it is checked again when the tone ends, so a line that becomes ready during the tone still follows it. Not ready by then (not yet written, or its voice failed): only the tone plays if `warm_connected_tone` is on, otherwise nothing plays. A value outside these three is rejected. Kept when the transfer is switched to cold, and has no effect there. */
    warm_connected_announcement_mode?: OpenEnum<"off" | "generated" | "fixed"> | undefined;
    /** Used when `warm_connected_announcement_mode` is `generated`: optional instructions for what the line says, for example "Call them our billing team." They replace the default instructions about what to say (who the caller is connected with, about what); the rules stay the same: one short sentence, in the caller's language, no greeting or question. Empty (default) uses the default instructions. At most 500 characters (counted in UTF-16 code units; most emoji count as two), with surrounding whitespace removed. It can contain dynamic variables such as `{{team_name}}`, filled in when the session starts, and an unknown `{{system.*}}` variable is rejected. Stored apart from `warm_connected_announcement_message` and kept when the mode changes; no effect on cold transfers. */
    warm_connected_announcement_instructions?: string | undefined;
    /** Used when `warm_connected_announcement_mode` is `fixed`: the line the agent says word for word to the caller and the destination when they are connected, at most 500 characters (counted in UTF-16 code units; most emoji count as two), with surrounding whitespace removed. It can contain dynamic variables such as `{{team_name}}`, filled in when the session starts, and an unknown `{{system.*}}` variable is rejected. A line that is empty once filled in plays nothing, as if the mode were `off`. Stored apart from `warm_connected_announcement_instructions` and kept when the mode changes; no effect on cold transfers. */
    warm_connected_announcement_message?: string | undefined;
    /** SIP destinations in `warm` mode only: the digest username the destination's SIP server asks for. The agent places the call to a warm destination itself and answers the server's 401 or 407 challenge with this username and the stored password. A response that carries it means a password is stored. A `cold` destination sent with it is rejected: a cold transfer hands the call to the caller's carrier, which dials the destination and never has the credentials. Send null or an empty string to remove the credentials. A destination sent without the field keeps the credentials of the existing destination it replaces (same label, else a renamed one with the same SIP URI) while it stays a warm SIP destination on the same host and port, and loses them otherwise. */
    auth_username?: string | null | undefined;
}

export interface AgentTransferDestinationPatch {
    type?: OpenEnum<"phone" | "sip"> | undefined;
    label?: string | undefined;
    /** Destination in E.164, for type `phone`. Calls through a number bought on the platform can only be transferred to the supported countries. A number in another country is dialed by your own carrier, so it needs an imported SIP number: any imported number for a cold transfer, one with termination configured for a warm transfer. Without such a number in the team the write is rejected. On a call through any other number the destination is left out, and the agent cannot transfer to it. */
    phone_number?: string | null | undefined;
    /** Destination for type `sip`: the SIP address to transfer the call to, written `sip:user@host[:port][;transport=udp|tcp|tls]`, for example `sip:support@pbx.example.com`. The host must be a public domain name or IP address, and a `sips:` URI uses TLS. The URI holds only the address, in at most 512 characters: a password, headers or any other parameter is rejected, so use `auth_username` and `auth_password` for credentials and `headers` for SIP headers. Dynamic variables are not supported in the URI. */
    sip_uri?: string | null | undefined;
    /** Keys pressed once the destination answers, to reach an extension behind a main number or to get through a fixed phone menu, such as `204` or `ww1w204#`. Optional, for `phone` and `sip` destinations. Allowed: `0-9`, `*`, `#`, `w` (a half-second pause) and `W` (a one-second pause), at most 32 of them. A custom dynamic variable such as `{{extension}}` is filled in for each session; system variables are not supported. The value as written, variables included, is at most 100 characters and holds at most 4 variables, each occurrence of a repeated variable counted. When a session has no usable value for it (missing, empty, or not keys once filled in), a transfer to this destination is refused on that session and the agent tells the caller; with `variables.on_missing` set to `reject`, a missing value refuses the session like any other variable. Pressed on warm transfers only: a cold transfer saves it but presses nothing. With `warm_human_detection` on, and always for `direct`, the transfer counts as answered only once a person speaks after the keys: see `warm_human_detection`. Do not put sensitive values in it, because it travels with the call setup. Empty or absent means no keys. */
    post_dial_digits?: string | undefined;
    /** SIP destinations only: custom SIP headers sent with the transferred call, as an object of header names and values, up to 20. A name starts with `X-` followed by letters, digits and hyphens, at most 64 characters in all, or is `User-to-User`. Names are not case-sensitive and `X-Fish-` names are reserved for headers the platform adds itself. A value is 1 to 1024 printable ASCII characters (128 for `User-to-User`) and can contain dynamic variables such as `{{customer_id}}`, filled in when the session starts. When a value cannot be filled in for a call, for example because a variable has no value and no default, the destination is left out of that call. A warm transfer sends the headers on the call the agent places to the destination. A cold transfer hands them to the caller's carrier, which decides whether to pass them on. */
    headers?: Record<string, string> | undefined;
    description?: string | undefined;
    mode?: OpenEnum<"cold" | "warm"> | undefined;
    warm_connect?: OpenEnum<"confirm" | "briefing" | "direct"> | undefined;
    warm_briefing_instructions?: string | undefined;
    /** How `warm_briefing_instructions` is used. Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. `prompt` (the default): the instructions guide the agent, which words the briefing itself and adds what it knows about the call. `fixed`: the instructions, with `{{variable}}` placeholders filled in, are exactly what the agent says to the person who answers, with nothing added. With `briefing`, the caller is connected once it is said. With `confirm`, the agent then waits for the person's answer and can still tell them more about the call if they ask. When `warm_briefing_instructions` is empty, or only whitespace once placeholders are filled in, `fixed` works like `prompt`. With `warm_press_keys` on and `warm_human_detection` off, the agent first gets through the phone menu and says the instructions once a person answers. */
    warm_briefing_type?: OpenEnum<"prompt" | "fixed"> | undefined;
    warm_briefing_speed?: number | null | undefined;
    warm_ring_timeout_seconds?: number | undefined;
    warm_confirm_timeout_seconds?: number | undefined;
    /** Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. When true, once the destination answers, the agent stays silent until the other side speaks, then classifies the pickup. A person is briefed as usual. Voicemail or an IVR (phone menu) ends the transfer as failed. A hold queue or silence keeps the agent waiting until `warm_confirm_timeout_seconds` ends the attempt as unreachable. With `post_dial_digits` set, the main number answers first, so the transfer counts as answered only once a person speaks after the keys: hold messages and ringing before that keep the agent silent and waiting. `warm_ring_timeout_seconds`, counted from the dial, bounds that wait and ends it as no answer; `warm_confirm_timeout_seconds` starts when the person speaks. A `direct` destination with `post_dial_digits` always waits this way, then joins the caller once the person has spoken and paused for 1.5 seconds without saying more. If the person keeps talking, the caller is joined about 3 seconds after the person is first heard, once what they said so far has been checked (up to about 3 seconds more). Voicemail or an IVR recognized while it waits fails the transfer instead. A failed transfer follows `on_failure`. Leave it off for destinations whose people are only reachable through a phone menu, because the menu stops the transfer. */
    warm_human_detection?: boolean | undefined;
    /** Beta. Key presses on the call in which the agent reaches this destination, for a number that an automated phone menu answers before a person does. Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. It has no effect while warm_human_detection is true, because that setting ends the transfer when a phone menu answers. With warm_briefing_type `fixed`, the agent gets through the menu first and says `warm_briefing_instructions` word for word once a person answers, unless that text is empty or only whitespace once placeholders are filled in, in which case it words the briefing itself as with `prompt`. The time spent in the menu counts toward `warm_confirm_timeout_seconds`, so such a destination usually needs a longer one. Absent means off. The list of destinations is replaced as a whole, so a destination sent without the field has it off. */
    warm_press_keys?: AgentTransferPressKeysPatch | undefined;
    /** Compatibility option for warm transfers whose warm_connect is `confirm` or `briefing`, ignored for cold transfers and `direct`. Absent or true (recommended): on the call in which the agent briefs the destination, the agent uses the same turn-taking (response timing: `eagerness`, `response_wait_ms` and `response_max_wait_ms`), interruption (`interruption_sensitivity` and `interruption_ignore_phrases`) and language (`voice.speaking_language`) settings as on the call with the caller. False: that call keeps the older fixed behavior. Destinations that existed before this setting were set to false so their behavior did not change. Either way the destination can interrupt the agent on that call, whatever `interruptible` is set to, except while the agent says `warm_briefing_instructions` word for word under warm_briefing_type `fixed`; talking over that line does not stop it. A destination sent without the field keeps the value of the existing destination it replaces (same label, else a renamed one with the same phone number or SIP URI) and is true when it is new. Send true to switch a destination to the agent's settings. */
    warm_consult_uses_agent_settings?: boolean | undefined;
    on_failure?: AgentTransferOnFailurePatch | undefined;
    announcement_mode?: OpenEnum<"generated" | "fixed" | "off"> | undefined;
    announcement_message?: string | undefined;
    /** Warm transfers only (all three `warm_connect` options), ignored for cold transfers. When true, the caller and the person at the destination both hear a built-in tone of about one second the moment the destination is connected into the caller's call. Independent of `warm_connected_announcement_mode`: both can be on, and then the tone plays first and the announcement follows. Default false: no tone. Kept when the transfer is switched to cold, and has no effect there. */
    warm_connected_tone?: boolean | undefined;
    /** Warm transfers only (all three `warm_connect` options), ignored for cold transfers. A line the agent says, in its own voice, to the caller and the person at the destination right after they are connected, played once and not interruptible, after which the agent leaves. Independent of `warm_connected_tone`: when both are on, the tone plays first and this line follows. `off` (default): no line. `generated`: the agent writes one short line in the caller's language telling both sides who they are connected with and why, starting when the transfer starts; `warm_connected_announcement_instructions` can replace what the line says. `fixed`: the agent says `warm_connected_announcement_message` word for word. The line plays only once its voice is ready, and nothing replaces it: when they connect it is checked once, and with `warm_connected_tone` on it is checked again when the tone ends, so a line that becomes ready during the tone still follows it. Not ready by then (not yet written, or its voice failed): only the tone plays if `warm_connected_tone` is on, otherwise nothing plays. A value outside these three is rejected. Kept when the transfer is switched to cold, and has no effect there. */
    warm_connected_announcement_mode?: OpenEnum<"off" | "generated" | "fixed"> | undefined;
    /** Used when `warm_connected_announcement_mode` is `generated`: optional instructions for what the line says, for example "Call them our billing team." They replace the default instructions about what to say (who the caller is connected with, about what); the rules stay the same: one short sentence, in the caller's language, no greeting or question. Empty (default) uses the default instructions. At most 500 characters (counted in UTF-16 code units; most emoji count as two), with surrounding whitespace removed. It can contain dynamic variables such as `{{team_name}}`, filled in when the session starts, and an unknown `{{system.*}}` variable is rejected. Stored apart from `warm_connected_announcement_message` and kept when the mode changes; no effect on cold transfers. */
    warm_connected_announcement_instructions?: string | undefined;
    /** Used when `warm_connected_announcement_mode` is `fixed`: the line the agent says word for word to the caller and the destination when they are connected, at most 500 characters (counted in UTF-16 code units; most emoji count as two), with surrounding whitespace removed. It can contain dynamic variables such as `{{team_name}}`, filled in when the session starts, and an unknown `{{system.*}}` variable is rejected. A line that is empty once filled in plays nothing, as if the mode were `off`. Stored apart from `warm_connected_announcement_instructions` and kept when the mode changes; no effect on cold transfers. */
    warm_connected_announcement_message?: string | undefined;
    /** SIP destinations in `warm` mode only: the digest username the destination's SIP server asks for. The agent places the call to a warm destination itself and answers the server's 401 or 407 challenge with this username and the stored password. A response that carries it means a password is stored. A `cold` destination sent with it is rejected: a cold transfer hands the call to the caller's carrier, which dials the destination and never has the credentials. Send null or an empty string to remove the credentials. A destination sent without the field keeps the credentials of the existing destination it replaces (same label, else a renamed one with the same SIP URI) while it stays a warm SIP destination on the same host and port, and loses them otherwise. */
    auth_username?: string | null | undefined;
    /** Write-only digest password that goes with `auth_username`. It is stored encrypted and no response ever returns it. Omit it, or send an empty string, to keep the password already stored for a destination with the same SIP host and port and the same `auth_username`. It is required when the destination is new or its host, port or username changed. Sending the password that is already stored changes nothing. A new password takes effect on calls once the agent is published. */
    auth_password?: string | null | undefined;
}

export interface AgentTransferOnFailure {
    action?: OpenEnum<"return_to_agent" | "end_call"> | undefined;
    message?: string | undefined;
}

export interface AgentTransferOnFailurePatch {
    action?: OpenEnum<"return_to_agent" | "end_call"> | undefined;
    message?: string | undefined;
}

export interface AgentTransferPressKeys {
    /** When true, on the call to this destination the agent can press phone keys to get through the menu (`_press_keys`), and stay silent while the menu or a hold message plays (`_skip_turn`), before it briefs the person who answers. It works the same whether the caller's own call is inbound or outbound, and does not depend on `tools.system_tools.press_keys`. */
    enabled?: boolean | undefined;
    /** How to get through this number's phone menu, written for the agent, such as `Press 2 for billing, then enter extension 204.` Optional, at most 500 characters. `{{variable}}` placeholders are filled in for each session. Without it the agent picks keys from the destination's label and description and from what the caller asked for. Used only while enabled is true, and kept when it is false. */
    instructions?: string | undefined;
}

export interface AgentTransferPressKeysPatch {
    /** When true, on the call to this destination the agent can press phone keys to get through the menu (`_press_keys`), and stay silent while the menu or a hold message plays (`_skip_turn`), before it briefs the person who answers. It works the same whether the caller's own call is inbound or outbound, and does not depend on `tools.system_tools.press_keys`. */
    enabled?: boolean | undefined;
    /** How to get through this number's phone menu, written for the agent, such as `Press 2 for billing, then enter extension 204.` Optional, at most 500 characters. `{{variable}}` placeholders are filled in for each session. Without it the agent picks keys from the destination's label and description and from what the caller asked for. Used only while enabled is true, and kept when it is false. */
    instructions?: string | undefined;
}

export interface AgentTurnDetector {
    /** The model that judges the end of the caller's turn. `fish` is Fish Audio's turn detection model. It waits for the end of the caller's thought, so a caller who pauses between two sentences or between groups of digits is less often answered in the middle. `legacy` is the earlier model. It answers sooner after a sentence that sounds complete. The default is `fish`. An account whose agents ran the earlier model before this setting existed has `legacy` as its default, so they behave as they did. An agent that never set the model reads the default, and a new agent is created with it. */
    model?: OpenEnum<"fish" | "legacy"> | null | undefined;
}

export interface AgentTurnDetectorPatch {
    /** The model that judges the end of the caller's turn. `fish` is Fish Audio's turn detection model. It waits for the end of the caller's thought, so a caller who pauses between two sentences or between groups of digits is less often answered in the middle. `legacy` is the earlier model. It answers sooner after a sentence that sounds complete. The default is `fish`. An account whose agents ran the earlier model before this setting existed has `legacy` as its default, so they behave as they did. An agent that never set the model reads the default, and a new agent is created with it. */
    model?: OpenEnum<"fish" | "legacy"> | null | undefined;
}

export interface AgentUpdatePayload {
    name?: string | null | undefined;
    description?: string | null | undefined;
    status?: OpenEnum<"active" | "archived"> | null | undefined;
    /** Allow keyless session creation from the browser SDK. Any origin can start a session unless restrict_origins is true. */
    public_enabled?: boolean | null | undefined;
    /** Origins that may start public sessions while restrict_origins is true. Setting this without restrict_origins on an agent that never chose it turns the restriction on. */
    allowed_origins?: string[] | null | undefined;
    /** Limit public access to allowed_origins. With an empty list, every public request is rejected. */
    restrict_origins?: boolean | null | undefined;
    /** What a visitor without an API key may override when the agent is public: `voice_id` lets it pick the voice (`overrides.voice.voice_id`), `language` the language (`overrides.voice.speaking_language`). Sessions created with an API key are not limited by this list. `first_message`, `system_prompt`, `asr.model` and `llm.fallback` are deprecated: still accepted and returned, they no longer do anything. */
    overrides_allowed?: OpenEnum<"first_message" | "system_prompt" | "voice_id" | "language" | "asr.model" | "llm.fallback">[] | null | undefined;
    /** Custom avatar for the agent: either a two-color gradient orb or an HTTPS image URL. Omit to keep the current value; send null to reset to the default avatar. */
    avatar?: AgentOrbAvatar | AgentImageAvatar | null | undefined;
}

/** Defaults for `{{name}}` placeholders and what a placeholder without a value does. */
export interface AgentVariablesConfig {
    defaults?: Record<string, string | number | boolean> | undefined;
    on_missing?: OpenEnum<"keep" | "empty" | "reject"> | undefined;
}

export interface AgentVariablesPatch {
    defaults?: Record<string, string | number | boolean> | null | undefined;
    on_missing?: OpenEnum<"keep" | "empty" | "reject"> | null | undefined;
}

export interface AgentVersion {
    version_number: number;
    version_title?: string | null | undefined;
    version_description?: string | null | undefined;
    config_hash: string;
    published_at: string;
    /** Whether this is the version new sessions run. Exactly one version of an agent is live, and after a rollback it is not necessarily the highest version_number. */
    is_live: boolean;
    /** The immutable configuration snapshot this version pinned at publish time. */
    config: AgentConfig;
}

export interface AgentVersionSummary {
    version_number: number;
    version_title?: string | null | undefined;
    version_description?: string | null | undefined;
    config_hash: string;
    published_at: string;
    /** Whether this is the version new sessions run. Exactly one version of an agent is live, and after a rollback it is not necessarily the highest version_number. */
    is_live: boolean;
}

/**
 * Version label edit. Explicit null clears a label, an omitted field keeps
 * it; `{}` writes nothing.
 */
export interface AgentVersionUpdatePayload {
    version_title?: string | null | undefined;
    version_description?: string | null | undefined;
}

/**
 * The voice section as the public API reads it: without the console-only
 * sentence buffering switch, live-3 playout and live-3 self-ASR model.
 */
export interface AgentVoiceConfig {
    /** The agent's voice: a Voice Library voice or one of your clones by id, or with engine live3 one of the speech model's own voices by its lowercase name (clara, nora, owen, marco, milo, jonah, harper, patricia, and for the DT situation maddie, ethan, tyler, brianna). A name is rejected while the engine is fish_tts. When a session of an agent on one of the names runs on Fish TTS (a language other than English, or the speech model unavailable), it speaks a Voice Library counterpart of that voice. An id your workspace cannot use is rejected with 422 when it is set: one that is not in the Voice Library, is private to another workspace, was taken down, or is not a trained text-to-speech voice. */
    voice_id: string;
    speaking_language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | undefined;
    expressive?: boolean | undefined;
    speed?: number | undefined;
    tts_model?: OpenEnum<"s2.1-pro" | "drama-3" | "s3-pro"> | undefined;
    /** Speech engine. live3 (the default for new agents) puts the Fish full-duplex speech model on the call: it listens while it speaks and takes turns on its own. It speaks English, and in a Voice Library voice or a clone also Japanese, Chinese, Korean, Spanish, French, German and Portuguese (ja, zh, ko, es, fr, de, pt). The speech model's own voices are English: an agent on one of them runs sessions in another language on fish_tts, and so does every agent for a session in a language outside these eight. fish_tts speaks the model's text through Fish TTS in the agent's voice, and is what agents from before the engine existed run. While the engine is live3, speech recognition is managed automatically by the platform, and switching to live3 turns asr.multilingual on unless the same patch sets it. An agent still on the default voice also starts on the speech model's voice Clara at the switch, unless it had one of the speech model's voices before or the same patch picks a voice. An agent with a voice of its own keeps speaking it. */
    engine?: OpenEnum<"fish_tts" | "live3"> | undefined;
    /** live3 only. The situation the speech model speaks in: P2 (phone support), DT (drive-thru) or AIR (airline). Empty: the default. Ignored on fish_tts. */
    live3_prompt?: string | null | undefined;
    /** live3 only. What happens to a session live3 cannot speak. fish_tts (default): the session runs on Fish TTS in the agent's voice, and the session lists why in engine_fallbacks. none: no Fish TTS. What can be known before the call is refused with 422: publishing, making an older version live, or creating a session (web or outbound call, the console test call too), when the language is not one live3 speaks (en, ja, zh, ko, es, fr, de, pt), when one of the speech model's own voices meets a language other than English, or when the agent's voice is not a Voice Library voice or clone the team can use. A session's overrides are checked the same way, once laid over the config. Draft saves are not checked. An inbound call's conversation-init webhook voice override that live3 cannot run is left out, and the call runs on the agent's own voice and language. A session live3 still cannot run (an inbound call, or a voice the engine refuses when the call starts) ends with conversation_status error and end_reason internal_error, and the session's engine_refusal says why. Ignored on fish_tts. */
    live3_fallback?: OpenEnum<"fish_tts" | "none"> | undefined;
    /** How the agent's voice sounds on web calls (the console test call, the widget, the SDK). none (default): the clean voice. phone: a handset line, the 300 to 3400 Hz band with the codec's grain. intercom: a small overdriven speaker, as at a drive-thru order post or a door intercom. Phone and WhatsApp calls already sound like a line and ignore it. */
    effect?: OpenEnum<"none" | "phone" | "intercom"> | undefined;
    pronunciation_dictionary_ids?: string[] | undefined;
    /** A looping ambience the worker mixes under the agent's voice. volume is the ambience's gain relative to the agent's voice, 0–1 (default 0.15). custom_asset_id names an uploaded clip (POST /agent/background-sounds) and is required with preset "custom", refused otherwise. Replaces the whole object; null resets to off. */
    background_sound?: AgentBackgroundSoundConfig | undefined;
}

export interface AgentVoicePatch {
    /** The agent's voice: a Voice Library voice or one of your clones by id, or with engine live3 one of the speech model's own voices by its lowercase name (clara, nora, owen, marco, milo, jonah, harper, patricia, and for the DT situation maddie, ethan, tyler, brianna). A name is rejected while the engine is fish_tts. When a session of an agent on one of the names runs on Fish TTS (a language other than English, or the speech model unavailable), it speaks a Voice Library counterpart of that voice. An id your workspace cannot use is rejected with 422 when it is set: one that is not in the Voice Library, is private to another workspace, was taken down, or is not a trained text-to-speech voice. */
    voice_id?: string | null | undefined;
    speaking_language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | null | undefined;
    expressive?: boolean | null | undefined;
    speed?: number | null | undefined;
    tts_model?: OpenEnum<"s2.1-pro" | "drama-3" | "s3-pro"> | null | undefined;
    /** Speech engine. live3 (the default for new agents) puts the Fish full-duplex speech model on the call: it listens while it speaks and takes turns on its own. It speaks English, and in a Voice Library voice or a clone also Japanese, Chinese, Korean, Spanish, French, German and Portuguese (ja, zh, ko, es, fr, de, pt). The speech model's own voices are English: an agent on one of them runs sessions in another language on fish_tts, and so does every agent for a session in a language outside these eight. fish_tts speaks the model's text through Fish TTS in the agent's voice, and is what agents from before the engine existed run. While the engine is live3, speech recognition is managed automatically by the platform, and switching to live3 turns asr.multilingual on unless the same patch sets it. An agent still on the default voice also starts on the speech model's voice Clara at the switch, unless it had one of the speech model's voices before or the same patch picks a voice. An agent with a voice of its own keeps speaking it. */
    engine?: OpenEnum<"fish_tts" | "live3"> | null | undefined;
    /** live3 only. The situation the speech model speaks in: P2 (phone support), DT (drive-thru) or AIR (airline). Empty: the default. Ignored on fish_tts. */
    live3_prompt?: string | null | undefined;
    /** live3 only. What happens to a session live3 cannot speak. fish_tts (default): the session runs on Fish TTS in the agent's voice, and the session lists why in engine_fallbacks. none: no Fish TTS. What can be known before the call is refused with 422: publishing, making an older version live, or creating a session (web or outbound call, the console test call too), when the language is not one live3 speaks (en, ja, zh, ko, es, fr, de, pt), when one of the speech model's own voices meets a language other than English, or when the agent's voice is not a Voice Library voice or clone the team can use. A session's overrides are checked the same way, once laid over the config. Draft saves are not checked. An inbound call's conversation-init webhook voice override that live3 cannot run is left out, and the call runs on the agent's own voice and language. A session live3 still cannot run (an inbound call, or a voice the engine refuses when the call starts) ends with conversation_status error and end_reason internal_error, and the session's engine_refusal says why. Ignored on fish_tts. */
    live3_fallback?: OpenEnum<"fish_tts" | "none"> | null | undefined;
    /** How the agent's voice sounds on web calls (the console test call, the widget, the SDK). none (default): the clean voice. phone: a handset line, the 300 to 3400 Hz band with the codec's grain. intercom: a small overdriven speaker, as at a drive-thru order post or a door intercom. Phone and WhatsApp calls already sound like a line and ignore it. */
    effect?: OpenEnum<"none" | "phone" | "intercom"> | null | undefined;
    pronunciation_dictionary_ids?: string[] | null | undefined;
    /** A looping ambience the worker mixes under the agent's voice. volume is the ambience's gain relative to the agent's voice, 0–1 (default 0.15). custom_asset_id names an uploaded clip (POST /agent/background-sounds) and is required with preset "custom", refused otherwise. Replaces the whole object; null resets to off. */
    background_sound?: AgentBackgroundSoundPayload | null | undefined;
}

/** Voicemail detection on outbound phone calls, off by default. */
export interface AgentVoicemailDetectionConfig {
    /** Whether the agent detects voicemail on outbound phone calls. Default false. */
    enabled?: boolean | undefined;
    /** What the agent does when the call reaches voicemail. `hang_up` (default) ends the call without leaving a message. `leave_message` waits for the greeting to finish, leaves a message and then ends the call. `message_mode` sets how the message is made. */
    action?: OpenEnum<"hang_up" | "leave_message"> | undefined;
    /** How the voicemail message is made. It only matters when `action` is `leave_message`. With `generated` the agent's model writes a short message when the voicemail is recognized, and follows what the system prompt says to leave on a voicemail if it says anything. With `fixed` the agent says `message` word for word. A `fixed` mode with an empty `message` leaves a generated message. Omitted means `generated`, and a read leaves the field out at `generated`. */
    message_mode?: OpenEnum<"generated" | "fixed"> | undefined;
    /** The message the agent says word for word in the `fixed` message_mode, at most 2000 characters. A `message` sent without `message_mode: "fixed"` is stored but not said. `{{variable}}` placeholders are filled in for each call. On a call where one of them has no value, or where the text is blank once they are filled in, the agent hangs up without leaving a message. Kept when `message_mode` is `generated` or `action` is `hang_up`. "" clears it, and an empty message is left out of what a read returns. */
    message?: string | undefined;
}

export interface AgentVoicemailDetectionPatch {
    /** Whether the agent detects voicemail on outbound phone calls. Default false. */
    enabled?: boolean | null | undefined;
    /** What the agent does when the call reaches voicemail. `hang_up` (default) ends the call without leaving a message. `leave_message` waits for the greeting to finish, leaves a message and then ends the call. `message_mode` sets how the message is made. */
    action?: OpenEnum<"hang_up" | "leave_message"> | null | undefined;
    /** How the voicemail message is made. It only matters when `action` is `leave_message`. With `generated` the agent's model writes a short message when the voicemail is recognized, and follows what the system prompt says to leave on a voicemail if it says anything. With `fixed` the agent says `message` word for word. A `fixed` mode with an empty `message` leaves a generated message. Omitted means `generated`, and a read leaves the field out at `generated`. */
    message_mode?: OpenEnum<"generated" | "fixed"> | null | undefined;
    /** The message the agent says word for word in the `fixed` message_mode, at most 2000 characters. A `message` sent without `message_mode: "fixed"` is stored but not said. `{{variable}}` placeholders are filled in for each call. On a call where one of them has no value, or where the text is blank once they are filled in, the agent hangs up without leaving a message. Kept when `message_mode` is `generated` or `action` is `hang_up`. "" clears it, and an empty message is left out of what a read returns. */
    message?: string | null | undefined;
}

export interface AgentWebhookArgumentPayload {
    name: string;
    description?: string | undefined;
}

export interface AgentWebhookHeaderPayload {
    name: string;
    value: string;
    kind?: OpenEnum<"custom" | "authorization_bearer" | "authorization_basic"> | undefined;
}

export interface AgentWebhookMockResponsePayload {
    name?: string | undefined;
    status_code?: number | undefined;
    content_type?: string | undefined;
    body?: string | undefined;
}

export interface AgentWebhookToolSigningSecretRotatePayload {
    /** The new signing secret. Omit it to have one generated (`whsec_` plus 256 random bits), which is the recommended way. */
    secret?: string | null | undefined;
    /** How long the replaced secret keeps signing next to the new one, as a second `v1`. Default 24 hours, at most 7 days. 0 switches at once. Ignored when signing was off. */
    previous_secret_expires_in_seconds?: number | undefined;
}

/**
 * Request signing state of a webhook tool. Secret values never appear in
 * reads: the rotate call returns the new secret once.
 */
export interface AgentWebhookToolSigningStatus {
    /** Whether requests carry `X-Fish-Webhook-Signature` (HMAC-SHA256 over `{t}.{body}`, the post-call webhook scheme). */
    enabled?: boolean | undefined;
    secret_created_at?: string | null | undefined;
    /** Set while the rotated-out secret still signs as a second `v1`; null once it expired or was revoked. */
    previous_secret_expires_at?: string | null | undefined;
}

export interface AgentWebhooksConfig {
    conversation_init?: ConversationInitWebhook | null | undefined;
    post_call?: PostCallWebhook[] | undefined;
}

export interface AgentWebhooksPatch {
    /** Pre-call webhook for inbound phone calls: called while the call is being set up. The response's `dynamic_variables` render into the published prompt before the agent speaks. It can also carry `overrides`, `end_user_id`, `metadata` and `llm_extra_body`, same names and shapes as on `POST /v1/agent/sessions`, as an API key with every scope would send them. A field the call cannot use is left out and the call still connects. An override is left out a section at a time (`voice`, `prompt`, ...). On a live3 agent with `voice.live3_fallback` `none`, that includes a `voice` override live3 cannot run: the call runs on the agent's own language and voice. The session detail's `init_webhook_ignored` lists what was left out and why. An explicit null removes the webhook. Takes effect after the next publish. */
    conversation_init?: ConversationInitWebhookPayload | null | undefined;
    /** Up to 5 endpoints, each receiving every post-call event. Replaces the configured list wholesale; a single object is still accepted and is stored as a one-element list, and null (or an empty list) clears every endpoint. URLs must be unique. */
    post_call?: PostCallWebhookPayload[] | null | undefined;
}

/**
 * Display config for the embeddable `<fish-agent>` widget.
 *
 * Served without authentication for public agents; HTML attributes on the
 * embed tag override every field. Grows alongside the Builder widget tab
 * (greeting, policy switches, styles) — additions only, never renames.
 */
export interface AgentWidget {
    agent_name: string;
    /** Custom avatar for the widget: either a two-color gradient orb or an HTTPS image URL. Null when the widget uses its built-in default orb. */
    avatar?: AgentOrbAvatar | AgentImageAvatar | null | undefined;
}

export interface AgentsCloneParams {
    /** Name of the copy. Omitted, the copy is named `<source name> copy`. */
    name?: string | undefined;
}

export interface AgentsListParams {
    /** Case-insensitive match on name and description. */
    search?: string | undefined;
    include_archived?: boolean | undefined;
    /** `live` = has a published version; `draft` = never published. */
    publication_state?: OpenEnum<"all" | "live" | "draft"> | undefined;
    cursor?: string | undefined;
    /** 1-based page number (offset pagination). Returns total; mutually exclusive with cursor. */
    page?: number | undefined;
    /** Also count the filtered set on the cursor path. */
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface AgentsPublishParams {
    /** Optional label shown in the version history. */
    version_title?: string | undefined;
    /** Optional longer note for audit and rollback context. */
    version_description?: string | undefined;
    /** Publish only while the draft has this config_hash. Otherwise 409 with reason `draft_changed` and nothing is written. */
    expected_config_hash?: string | undefined;
    /** Draft changes to apply before publishing, same shape as Update Draft Config. The write and the publish succeed or fail together. */
    config?: AgentConfigPatch | undefined;
}

export interface BackgroundSoundsCreateParams {
    file: File;
}

export interface CallAnalyzedEvent {
    event: "call.analyzed";
    /** The same on every endpoint and every retry of this event. Use it to drop duplicates. */
    event_id: string;
    session: WebhookSession;
    analysis: WebhookAnalysis;
    /** The timeline of the call, as in `GET /v1/agent/sessions/{session_id}`. Null when it could not be read. */
    items: (AgentSessionMessageItem | AgentSessionToolCallItem | AgentSessionTransferItem | AgentSessionToolResultItem)[] | null;
}

export interface CallEndedEvent {
    event: "call.ended";
    /** The same on every endpoint and every retry of this event. Use it to drop duplicates. */
    event_id: string;
    session: WebhookSession;
    /** The same value as `session.end_reason`. Null in the rare case it is not settled at delivery time. */
    ended_reason: OpenEnum<"user_hangup" | "api_hangup" | "agent_hangup" | "escalated" | "conversation_timeout" | "heartbeat_timeout" | "agent_join_timeout" | "internal_error" | "llm_endpoint_failure" | "room_join_timeout" | "cancelled" | "dial_failed" | "call_rejected" | "out_of_credit"> | null;
    /** Failures of your custom LLM endpoint during the session. Empty on platform models, null when they could not be read. */
    llm_endpoint_errors: AgentSessionLlmEndpointError[] | null;
    /** Each time the session did not speak with the speech engine or voice the agent is set up with, oldest first. Empty when it spoke as the agent is set up, null when they could not be read. */
    engine_fallbacks: AgentSessionEngineFallback[] | null;
    /** Every move of a reply to another model, oldest first, including any whose `call.llm_fallback` did not arrive. Empty when the session stayed on its own model, null when they could not be read. */
    llm_fallbacks: AgentSessionLlmFallback[] | null;
}

export interface CallInboundEvent {
    event: "call.inbound";
    call: InboundCall;
}

export interface CallLlmFallbackEvent {
    event: "call.llm_fallback";
    /** The same on every endpoint and every retry of this event. Use it to drop duplicates. */
    event_id: string;
    session: WebhookSession;
    fallback: AgentSessionLlmFallback;
}

export interface CallingHours {
    /** The campaign's time zone, an IANA name. */
    timezone: string;
    /** Which clock each contact's calling hours are read on. `infer`: the contact's own `timezone`, else the zones its number can be in, else the campaign's. `provided`: the contact's own `timezone`, else the campaign's. `campaign`: the campaign's for everyone. */
    contact_timezone?: OpenEnum<"infer" | "provided" | "campaign"> | undefined;
    windows?: CallingWindow[] | undefined;
    /** Dates no call is placed on, each written YYYY-MM-DD and read on the same clock as the windows. */
    excluded_dates?: string[] | undefined;
}

/** Some weekdays, from `start` up to `end` on the local clock. */
export interface CallingWindow {
    days: OpenEnum<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun">[];
    start: string;
    /** Later than `start` on the same day. 24:00 is midnight. */
    end: string;
}

export interface Campaign {
    id: string;
    workspace_id: string;
    name: string;
    agent_id: string;
    phone_number_ids: string[];
    start_at: string | null;
    end_at: string | null;
    calling_hours: CallingHours;
    retries: CampaignRetry[];
    max_concurrency: number;
    voicemail_message_on: OpenEnum<"last_call" | "every_call">;
    default_dynamic_variables: Record<string, string | number | boolean>;
    outcomes: CampaignOutcomes;
    /** Calls answered earlier are being sorted: the ones never sorted, after `outcomes` changed, or the ones agents.campaigns.rejudgeOutcomes sorts again. The report moves until it is false. */
    outcomes_judging?: boolean | undefined;
    contact_fields: string[];
    status: OpenEnum<"draft" | "scheduled" | "running" | "paused" | "completed" | "stopped">;
    /** Paused only: `manual`, or the reason a dial was refused with, as on the phone calls API. */
    pause_reason?: string | null | undefined;
    pause_details?: Record<string, unknown> | null | undefined;
    /** Stopped only: `manual` or `end_at_reached`. */
    stop_reason?: string | null | undefined;
    counts: CampaignCounts;
    /** Running with no call under way (or draft with contacts on read and update): the earliest call the campaign waits for. Null when a contact is due now. */
    next_call?: CampaignNextCall | null | undefined;
    started_at: string | null;
    finished_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface CampaignAttemptCount {
    /** Which call to its contact, from 1. */
    attempt: number;
    calls: number;
    /** The calls a person answered. */
    conversations: number;
}

/** One call to a contact. The values are the session's. */
export interface CampaignCall {
    session_id: string;
    attempt: number;
    started_at?: string | null | undefined;
    duration_seconds?: number | null | undefined;
    dial_status?: string | null | undefined;
    answered_by?: string | null | undefined;
    callback_requested?: boolean | null | undefined;
    callback_at?: string | null | undefined;
    callback_time_stated?: boolean | null | undefined;
    /** True when a voicemail answered and the agent said its voicemail message to it. False on a voicemail it hung up on and on every other answered call. Null on a call that was not answered or has not been read yet. */
    voicemail_message_left?: boolean | null | undefined;
}

export interface CampaignCallResultCount {
    /** `conversation`: a person answered. `voicemail_message`: a voicemail answered and the agent left its message. `voicemail`: a voicemail answered and the agent hung up. `no_conversation`: answered with nothing to read. `in_progress`: no result yet. */
    result: OpenEnum<"conversation" | "voicemail_message" | "voicemail" | "no_conversation" | "no_answer" | "busy" | "failed" | "in_progress">;
    calls: number;
}

export interface CampaignContact {
    id: string;
    campaign_id: string;
    to_number: string;
    dynamic_variables: Record<string, string | number | boolean>;
    metadata: Record<string, unknown>;
    timezone: string | null;
    /** The IANA time zone(s) this contact's calling hours are read on. */
    resolved_timezone?: string | null | undefined;
    start_at: string | null;
    status: OpenEnum<"pending" | "in_progress" | "reached" | "not_reached" | "do_not_call" | "invalid" | "removed" | "canceled">;
    attempt_count: number;
    /** Pending only: the earliest instant of the next call, moved into the calling hours. */
    next_attempt_at?: string | null | undefined;
    next_attempt_callback?: boolean | undefined;
    removal_pending?: boolean | undefined;
    last_call?: CampaignCall | null | undefined;
    /** What the contact's last call a person answered was sorted into. Null when nobody answered yet, the campaign has no outcomes and the person did not ask to be left alone, the call is not sorted yet, or its content is past its retention. */
    outcome?: CampaignContactOutcome | null | undefined;
    /** The campaign's `contact_fields` on that same call, by name. */
    fields?: Record<string, boolean | number | string | null> | undefined;
    created_at: string;
    callback_summary?: string | null | undefined;
    calls: CampaignCall[];
    analysis?: CampaignContactAnalysis | null | undefined;
}

/** The post-call analysis of the contact's last call a person answered. */
export interface CampaignContactAnalysis {
    session_id: string;
    summary?: string | null | undefined;
    data: AgentSessionAnalysisDataValue[];
}

/**
 * One contact to add. A row that cannot be called is left out and named
 * in `rejected`, so `timezone` and `start_at` are checked row by row.
 */
export interface CampaignContactInput {
    /** The number to call, in E.164. Spaces, brackets, dots and dashes in it are dropped. */
    to_number: string;
    dynamic_variables?: Record<string, string | number | boolean> | null | undefined;
    /** Returned as is on the session of each call to this contact. */
    metadata?: Record<string, unknown> | null | undefined;
    /** The contact's time zone, an IANA name. */
    timezone?: string | null | undefined;
    /** The contact's earliest call, with an offset or Z. */
    start_at?: string | null | undefined;
}

export interface CampaignContactOutcome {
    /** The id of one of the campaign's outcomes, `other` (the call fits none of them) or `do_not_call` (the person asked not to be called again). */
    id: string;
    /** Null for `other` and `do_not_call`. */
    name?: string | null | undefined;
}

export interface CampaignContactRejection {
    /** The row's position in `contacts`, from 0. */
    index: number;
    to_number: string;
    reason: string;
    /** `duplicate`: the contact already there. */
    contact_id?: string | null | undefined;
    /** `missing_dynamic_variables`: the names. */
    variables?: string[] | null | undefined;
}

export interface CampaignContactSummary {
    id: string;
    campaign_id: string;
    to_number: string;
    dynamic_variables: Record<string, string | number | boolean>;
    metadata: Record<string, unknown>;
    timezone: string | null;
    /** The IANA time zone(s) this contact's calling hours are read on. */
    resolved_timezone?: string | null | undefined;
    start_at: string | null;
    status: OpenEnum<"pending" | "in_progress" | "reached" | "not_reached" | "do_not_call" | "invalid" | "removed" | "canceled">;
    attempt_count: number;
    /** Pending only: the earliest instant of the next call, moved into the calling hours. */
    next_attempt_at?: string | null | undefined;
    next_attempt_callback?: boolean | undefined;
    removal_pending?: boolean | undefined;
    last_call?: CampaignCall | null | undefined;
    /** What the contact's last call a person answered was sorted into. Null when nobody answered yet, the campaign has no outcomes and the person did not ask to be left alone, the call is not sorted yet, or its content is past its retention. */
    outcome?: CampaignContactOutcome | null | undefined;
    /** The campaign's `contact_fields` on that same call, by name. */
    fields?: Record<string, boolean | number | string | null> | undefined;
    created_at: string;
}

export interface CampaignContactsAddPayload {
    contacts: CampaignContactInput[];
}

export interface CampaignContactsAddResult {
    added: number;
    rejected: CampaignContactRejection[];
}

export interface CampaignCounts {
    total?: number | undefined;
    pending?: number | undefined;
    in_progress?: number | undefined;
    reached?: number | undefined;
    not_reached?: number | undefined;
    do_not_call?: number | undefined;
    invalid?: number | undefined;
    removed?: number | undefined;
    canceled?: number | undefined;
    calls_placed?: number | undefined;
}

export interface CampaignCreatePayload {
    name: string;
    agent_id: string;
    /** The number the campaign calls from. One for now. */
    phone_number_ids: string[];
    /** The earliest call. Null starts as soon as `start` is called. */
    start_at?: string | null | undefined;
    /** No call is placed after it, and the campaign stops. */
    end_at?: string | null | undefined;
    calling_hours: CallingHours;
    /** The redials after the first call, in order. Omitted: 1 hour, 1 day and 3 days. An empty list: no redial. */
    retries?: CampaignRetry[] | null | undefined;
    /** Calls of this campaign in progress at once. Omitted: half of the team's lines. */
    max_concurrency?: number | null | undefined;
    voicemail_message_on?: OpenEnum<"last_call" | "every_call"> | undefined;
    default_dynamic_variables?: Record<string, string | number | boolean> | null | undefined;
    /** Omitted: none, and no call is sorted. The campaign returned has the `id` of each outcome. In a later agents.campaigns.update, send each existing outcome back with its `id`: one without an `id` becomes a new outcome, the contacts already sorted under the old one fall to `other`, and sorting them again is a paid agents.campaigns.rejudgeOutcomes. */
    outcomes?: CampaignOutcomesInput | null | undefined;
    /** Up to two fields of the agent's post-call analysis that the contact list returns for each contact, from its last call a person answered. */
    contact_fields?: string[] | null | undefined;
}

export interface CampaignFunnel {
    steps: CampaignOutcome[];
}

export interface CampaignFunnelCounts {
    /** Each with the contacts at that step or a later one. */
    steps: CampaignOutcomeCount[];
}

export interface CampaignFunnelInput {
    /** One to three steps a contact goes through, first step first. A contact at a later step counts for the earlier ones too. */
    steps: CampaignOutcomeInput[];
}

export interface CampaignHourCount {
    /** The hour the calls started in, on each contact's own clock. */
    hour: number;
    calls: number;
    /** The calls a person answered. */
    conversations: number;
}

export interface CampaignNextCall {
    /** The earliest instant of the call, moved into the calling hours. */
    at: string;
    /** The contact asked to be called back. */
    callback: boolean;
    /** Why the next call waits: `calling_hours`, `redial`, `callback` or `scheduled`. */
    reason?: OpenEnum<"calling_hours" | "redial" | "callback" | "scheduled"> | null | undefined;
    /** The IANA time zone(s) that govern the next call's calling hours. */
    timezone?: string | null | undefined;
}

export interface CampaignNotAnsweredCount {
    /** Whether a call was placed to them. */
    called: boolean;
    status: OpenEnum<"pending" | "in_progress" | "reached" | "not_reached" | "do_not_call" | "invalid" | "removed" | "canceled">;
    contacts: number;
}

export interface CampaignOutcome {
    id: string;
    name: string;
    prompt: string;
}

export interface CampaignOutcomeCount {
    id: string;
    name: string;
    contacts: number;
}

/**
 * The contacts a person answered, by what their last such call was
 * sorted into. Each is in one place.
 */
export interface CampaignOutcomeCounts {
    funnels: CampaignFunnelCounts[];
    others: CampaignOutcomeCount[];
    /** Answered contacts in none of the campaign's outcomes, the ones not sorted yet among them. */
    other: number;
    /** Answered contacts who asked not to be called again. */
    do_not_call: number;
    /** The calls sorted under other outcomes than the campaign holds now. agents.campaigns.rejudgeOutcomes sorts them again. */
    outdated: CampaignOutcomesOutdated;
}

export interface CampaignOutcomeInput {
    /** Given by the server. Sent back, it keeps the outcome and the contacts counted under it. An outcome sent without an id of this campaign is a new one. */
    id?: string | null | undefined;
    /** Up to 40 characters, different for each outcome of the campaign. */
    name: string;
    /** When a call counts for this outcome, in your own words, in up to 500 characters. Empty: the outcome is read from its name. */
    prompt?: string | undefined;
}

export interface CampaignOutcomes {
    funnels?: CampaignFunnel[] | undefined;
    others?: CampaignOutcome[] | undefined;
}

/**
 * What a call of the campaign can end with. Each call a person answered
 * is sorted into one of them, or into none. It changes nothing about the
 * calls, and may change in every status.
 */
export interface CampaignOutcomesInput {
    /** Up to three, the most important first: a call that fits steps of two funnels counts for the one listed first. */
    funnels?: CampaignFunnelInput[] | undefined;
    /** Up to ten outcomes that are no step of a funnel. */
    others?: CampaignOutcomeInput[] | undefined;
}

/**
 * Calls sorted under other outcomes than the campaign holds now. In a report:
 * the ones that can be sorted again, and what that would cost. From
 * agents.campaigns.rejudgeOutcomes: the ones it sorts again, and what
 * it charged.
 */
export interface CampaignOutcomesOutdated {
    /** The number of these calls, at most one for each contact. 0 when there is none, once you had them sorted again, and once the outcomes are put back as they were when the calls were sorted. */
    calls: number;
    /** USD for one call sorted again. */
    rate_usd: string;
    /** In a report, `calls` times `rate_usd`. From agents.campaigns.rejudgeOutcomes, what was charged. */
    amount_usd: string;
}

/**
 * What a campaign's calls reached and what came of its contacts. A
 * removed contact leaves the contact counts. One removed after the content
 * of its call was gone stays in them: what it was counted as cannot be
 * taken out any more. The calls of a removed contact stay in the call
 * counts.
 */
export interface CampaignReport {
    /** Contacts called at least once. */
    called: number;
    /** Contacts a person answered at least once, whatever their status now: one waiting for a callback and one who asked not to be called again are among them. */
    answered: number;
    /** The calls by what they reached. A result no call has is left out. */
    call_results: CampaignCallResultCount[];
    /** The calls by which call to their contact they were. Calls with no result yet are left out. */
    calls_by_attempt: CampaignAttemptCount[];
    /** The calls by the hour they started in. Calls with no result yet, and hours with no call, are left out. */
    calls_by_hour: CampaignHourCount[];
    /** The data fields of the agent's published post-call analysis: what the campaign's `contact_fields` can name. */
    analysis_fields: AgentAnalysisDataField[];
    outcomes: CampaignOutcomeCounts;
    /** The contacts no person has answered, by whether a call was placed to them and by their status. With `answered` they are every contact of the campaign. */
    not_answered: CampaignNotAnsweredCount[];
}

export interface CampaignRetry {
    /** Seconds after the call before it ended. */
    after_seconds: number;
}

/**
 * Only the fields sent change. Which ones may change depends on the
 * campaign's status.
 */
export interface CampaignUpdatePayload {
    name?: string | null | undefined;
    agent_id?: string | null | undefined;
    phone_number_ids?: string[] | null | undefined;
    start_at?: string | null | undefined;
    end_at?: string | null | undefined;
    calling_hours?: CallingHours | null | undefined;
    retries?: CampaignRetry[] | null | undefined;
    max_concurrency?: number | null | undefined;
    voicemail_message_on?: OpenEnum<"last_call" | "every_call"> | null | undefined;
    default_dynamic_variables?: Record<string, string | number | boolean> | null | undefined;
    /** Replaced whole. Send each existing outcome back with its `id`: one without an `id` becomes a new outcome, also under the same name, and the contacts already sorted under the old one fall to `other`. Sorting them again is a paid agents.campaigns.rejudgeOutcomes. Calls answered before the change that were never sorted are sorted now, as far as their content is still kept. */
    outcomes?: CampaignOutcomesInput | null | undefined;
    /** Replaced whole. Up to two fields of the agent's post-call analysis that the contact list returns for each contact, from its last call a person answered. */
    contact_fields?: string[] | null | undefined;
}

export interface CampaignsContactsListParams {
    status?: OpenEnum<"pending" | "in_progress" | "reached" | "not_reached" | "do_not_call" | "invalid" | "removed" | "canceled"> | undefined;
    /** A whole number in E.164 or its first digits. */
    to_number?: string | undefined;
    /** The `id` of one of the campaign's outcomes, `other` or `do_not_call`. A name matches nothing: the result has no contacts, and there is no error. */
    outcome?: string | undefined;
    /** The `id` of a funnel step: the contacts at that step or at a later one of its funnel. A name matches nothing: the result has no contacts, and there is no error. */
    funnel_step?: string | undefined;
    page_size?: number | undefined;
    /** `next_cursor` of the page before. */
    cursor?: string | undefined;
}

export interface CampaignsExportParams {
    status?: OpenEnum<"pending" | "in_progress" | "reached" | "not_reached" | "do_not_call" | "invalid" | "removed" | "canceled"> | undefined;
    /** The `id` of one of the campaign's outcomes, `other` or `do_not_call`. A name matches nothing: the result has no contacts, and there is no error. */
    outcome?: string | undefined;
    /** The `id` of a funnel step: the contacts at that step or at a later one of its funnel. A name matches nothing: the result has no contacts, and there is no error. */
    funnel_step?: string | undefined;
}

export interface CampaignsListParams {
    /** Only the campaigns of this workspace. */
    workspace_id?: string | undefined;
    /** Only the campaigns of this agent. */
    agent_id?: string | undefined;
    /** Only the campaigns calling from this number. */
    phone_number_id?: string | undefined;
    /** Only campaigns in these statuses, comma separated. */
    status?: string | undefined;
    page_size?: number | undefined;
    /** `next_cursor` of the page before. */
    cursor?: string | undefined;
}

export interface ConversationInitWebhook {
    url: string;
    /** Whether a signing secret is configured; the value itself is never returned. */
    has_secret?: boolean | undefined;
    /** Set while a rotated-out secret still signs as a second `v1`; absent otherwise. */
    previous_secret_expires_at?: string | null | undefined;
    timeout_seconds?: number | undefined;
}

export interface ConversationInitWebhookPayload {
    url: string;
    /** Optional HMAC-SHA256 signing secret (X-Fish-Webhook-Signature). Write-only: reads report `has_secret` instead of the value. Omit it (or send null) to keep the secret already stored for the same url; send an empty string to remove it. */
    secret?: string | null | undefined;
    /** Secret rotation. When `secret` replaces the stored secret, the replaced one keeps signing as a second `v1` for this many seconds (at most 7 days), so your endpoint can switch without dropping a delivery. Omit it to switch at once. With the secret kept, 0 ends an open rotation window and any other value is ignored. Takes effect after the next publish. */
    keep_previous_secret_for_seconds?: number | null | undefined;
    /** How long the platform waits for the endpoint before connecting the call without its answer. */
    timeout_seconds?: number | undefined;
}

export interface DependentAgent {
    agent_id: string;
    name: string;
}

export interface DeploymentsListParams {
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface DisclosureClipsCreateParams {
    file: File;
}

export interface DoNotCallAddParams {
    /** The workspace whose list to use. Required when your team has more than one workspace. */
    workspace_id?: string | undefined;
    /** Numbers in E.164, e.g. +14155550123. Spaces, dashes, dots and parentheses are ignored. */
    phone_numbers: string[];
}

export interface DoNotCallAddResult {
    /** Numbers put on the list by this request. */
    added: number;
    /** Numbers that were on it already. */
    already_listed: number;
    /** Values that are not phone numbers in E.164, as sent. */
    invalid: string[];
}

export interface DoNotCallDeleteParams {
    /** The workspace whose list to use. Required when your team has more than one workspace. */
    workspace_id?: string | undefined;
}

export interface DoNotCallEntry {
    id: string;
    /** The number, in E.164. */
    phone_number: string;
    /** How the number got on the list. `call`: the person asked not to be called again during an outbound call. `manual`: added in the console. `api`: added through this API. */
    source: OpenEnum<"call" | "manual" | "api">;
    /** The call the request was made in (`call`). */
    session_id?: string | null | undefined;
    /** The user who added it (`manual`). */
    created_by?: string | null | undefined;
    /** When it was added, UTC. */
    created_at: string;
}

export interface DoNotCallListParams {
    /** The workspace whose list to use. Required when your team has more than one workspace. */
    workspace_id?: string | undefined;
    /** A whole number in E.164 or its first digits, e.g. +1415. Returns the entries whose number starts with it. */
    phone_number?: string | undefined;
    page_size?: number | undefined;
    /** `next_cursor` of the page before. */
    cursor?: string | undefined;
}

export interface DoNotCallNumbersPayload {
    /** Numbers in E.164, e.g. +14155550123. Spaces, dashes, dots and parentheses are ignored. */
    phone_numbers: string[];
}

export interface DoNotCallRemoveParams {
    /** The workspace whose list to use. Required when your team has more than one workspace. */
    workspace_id?: string | undefined;
    /** Numbers in E.164, e.g. +14155550123. Spaces, dashes, dots and parentheses are ignored. */
    phone_numbers: string[];
}

export interface DoNotCallRemoveResult {
    /** Numbers taken off the list. */
    removed: number;
    /** Numbers that were not on it. */
    not_listed: number;
    /** Values that are not phone numbers in E.164, as sent. */
    invalid: string[];
}

export interface InboundCall {
    /** E.164. An empty string when the caller's number is withheld. */
    caller_number: string;
    caller_id_withheld: boolean;
    /** E.164. */
    dialed_number: string;
    agent_id: string;
    phone_number_id: string;
    /** Twilio's CallSid. An empty string when the call did not come through a Twilio number. */
    call_sid: string;
    /** The id the call's session gets once the call connects. */
    session_id: string;
}

/** The console attach payload; on this surface null never means "keep". */
export interface IntegrationAttachPayload {
    enabled_tools?: string[] | null | undefined;
    confirm_before_write?: boolean | null | undefined;
    /** What the caller hears as one of this attachment's tools starts, one setting for all of them. `auto` (the default for a new attachment): the platform decides for each call whether a line is worth saying, and the model writes the line when one is said. `off`: nothing (what an attachment made before this field reads as). */
    pre_tool_speech?: AgentIntegrationPreToolSpeech | null | undefined;
    settings?: Record<string, unknown> | null | undefined;
}

export interface IntegrationConnection {
    connection_id: string;
    workspace_id: string;
    provider_key: string;
    name: string;
    auth_kind: string;
    status: OpenEnum<"active" | "refresh_failed" | "revoked" | "credential_invalid">;
    status_detail?: string | null | undefined;
    status_updated_at: string;
    account_email?: string | null | undefined;
    account_name?: string | null | undefined;
    granted_scopes: string[];
    settings: Record<string, unknown>;
    used_by: IntegrationConnectionUsedByAgent[];
    created_at: string;
    updated_at: string;
    last_used_at?: string | null | undefined;
}

/**
 * Connect Cal.com or Calendly with a pasted token. The provider goes in
 * the body; unknown fields are rejected.
 */
export interface IntegrationConnectionCreate {
    name?: string | null | undefined;
    credential: string;
    options?: Record<string, unknown> | null | undefined;
    /** `calcom` or `calendly`. `google_calendar` connects through OAuth in the dashboard. */
    provider_key: string;
    /** The workspace the connection is created in. Defaults to the default workspace of the API key's owner. */
    workspace_id?: string | null | undefined;
}

/**
 * `name` and `settings` are both optional; send at least what you want to
 * change. Unknown fields are rejected.
 */
export interface IntegrationConnectionUpdate {
    name?: string | null | undefined;
    settings?: Record<string, unknown> | null | undefined;
}

export interface IntegrationConnectionUsedByAgent {
    agent_id: string;
    agent_name: string;
}

/** Static-credential providers: what the connect form asks for. */
export interface IntegrationCredential {
    label: string;
    help_url: string;
    help_text: string;
    placeholder: string;
    required_scopes: string[];
}

/**
 * Swap the stored token of a static-credential connection in place: the
 * connection id and every agent attachment survive; the new token must
 * belong to the same provider account.
 */
export interface IntegrationCredentialReplacePayload {
    credential: string;
}

/**
 * A provider-declared switch the dashboard renders without knowing the
 * provider: connect options are stored in connection settings, attachment
 * options in the agent attachment settings, both under `key`.
 */
export interface IntegrationOption {
    key: string;
    kind: OpenEnum<"boolean" | "choice">;
    label: string;
    description: string;
    default: boolean | string | null;
    choices: IntegrationOptionChoice[];
}

export interface IntegrationOptionChoice {
    value: string;
    label: string;
    description: string;
}

export interface IntegrationProvider {
    provider_key: string;
    display_name: string;
    description: string;
    auth_kind: string;
    credential?: IntegrationCredential | null | undefined;
    tools: IntegrationProviderTool[];
    recommended_prompt: string;
    connect_options: IntegrationOption[];
    attachment_options: IntegrationOption[];
}

export interface IntegrationProviderTool {
    name: string;
    display_name: string;
    description: string;
    risk: OpenEnum<"read" | "write">;
    default_enabled: boolean;
}

export interface IntegrationsConnectionsListParams {
    /** Only connections of this provider, e.g. `calcom`. */
    provider_key?: string | undefined;
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface KnowledgeFolder {
    folder_id: string;
    workspace_id: string;
    name: string;
    created_at: string;
    updated_at: string;
}

export interface KnowledgeFolderPayload {
    /** 1-120 characters after leading and trailing whitespace is removed (a blank name is rejected). Unique within the workspace, case-sensitive. */
    name: string;
}

export interface KnowledgeFoldersListParams {
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface KnowledgeSource {
    knowledge_source_id: string;
    workspace_id: string;
    name: string;
    description?: string | undefined;
    /** The knowledge folder this source is in; null at the root. Folders are managed with `/v1/agent/knowledge-folders`. */
    folder_id?: string | null | undefined;
    file_name: string;
    size_bytes: number;
    chunk_count: number;
    /** Increments every time the content is replaced. Drafts always use the newest revision; published versions pin the revision current at publish time. */
    revision_number: number;
    /** The web page this source was imported from; null for a source made from an uploaded file. Its text is what the page held when it was last read, and agents.knowledge.sources.refresh reads it again. */
    source_url?: string | null | undefined;
    /** When the web page at `source_url` was last read, whether or not its text had changed. Null for a source made from a file. */
    last_fetched_at?: string | null | undefined;
    /** How often the web page at `source_url` is read again by itself. `off` (the default) reads it only when agents.knowledge.sources.refresh is called. While it is `daily` or `weekly`, sessions use the source's newest text without the agent being published again: see `knowledge_base.knowledge_sources[].follows_latest` on the agent config. Always `off` for a source made from a file. */
    refresh_frequency?: OpenEnum<"off" | "daily" | "weekly"> | undefined;
    /** When the page is read next by the automatic refresh. Null while `refresh_frequency` is `off`, and while the refresh is paused after five failed reads in a row (`refresh_error` then says why). Refreshing by hand, or setting `refresh_frequency` again, resumes it. */
    next_refresh_at?: string | null | undefined;
    /** Why the last automatic read of the page did not replace the source's text, which stays what it was. Null after a read that worked. */
    refresh_error?: string | null | undefined;
    created_at: string;
    updated_at: string;
    /** The full current text content. */
    content: string;
}

export interface KnowledgeSourceSummary {
    knowledge_source_id: string;
    workspace_id: string;
    name: string;
    description?: string | undefined;
    /** The knowledge folder this source is in; null at the root. Folders are managed with `/v1/agent/knowledge-folders`. */
    folder_id?: string | null | undefined;
    file_name: string;
    size_bytes: number;
    chunk_count: number;
    /** Increments every time the content is replaced. Drafts always use the newest revision; published versions pin the revision current at publish time. */
    revision_number: number;
    /** The web page this source was imported from; null for a source made from an uploaded file. Its text is what the page held when it was last read, and agents.knowledge.sources.refresh reads it again. */
    source_url?: string | null | undefined;
    /** When the web page at `source_url` was last read, whether or not its text had changed. Null for a source made from a file. */
    last_fetched_at?: string | null | undefined;
    /** How often the web page at `source_url` is read again by itself. `off` (the default) reads it only when agents.knowledge.sources.refresh is called. While it is `daily` or `weekly`, sessions use the source's newest text without the agent being published again: see `knowledge_base.knowledge_sources[].follows_latest` on the agent config. Always `off` for a source made from a file. */
    refresh_frequency?: OpenEnum<"off" | "daily" | "weekly"> | undefined;
    /** When the page is read next by the automatic refresh. Null while `refresh_frequency` is `off`, and while the refresh is paused after five failed reads in a row (`refresh_error` then says why). Refreshing by hand, or setting `refresh_frequency` again, resumes it. */
    next_refresh_at?: string | null | undefined;
    /** Why the last automatic read of the page did not replace the source's text, which stays what it was. Null after a read that worked. */
    refresh_error?: string | null | undefined;
    created_at: string;
    updated_at: string;
}

export interface KnowledgeSourcesCreateFromUrlParams {
    /** The address of a public web page to import. The page is fetched once, now, and its text is stored as the source's content: headings, lists and tables are kept, scripts are not run. An address without a scheme is read as https. 400 with the reason when the page cannot be imported: it cannot be reached, needs a sign-in, is not a web page, its robots.txt does not allow `FishAudioBot`, it has almost no text without JavaScript, or its text is over 1 MB. */
    url: string;
    /** How often the web page is read again by itself: `off` (the default), `daily` or `weekly`. Only for a source imported with `url`; any value but `off` with a file returns 400. While it is `daily` or `weekly`, sessions use the source's newest text without the agent being published again. */
    refresh_frequency?: string | undefined;
    name?: string | undefined;
    description?: string | undefined;
    /** If you pass `agent_id`, passing a folder ID returns 400. Omit `folder_id`, pass `root`, or pass an empty string to leave the source outside any folder. For a shared source, you can pass a folder ID from your default workspace. If the folder does not exist there, the request returns 404. */
    folder_id?: string | undefined;
    /** Create the source as a private knowledge source of this agent, in the agent's own workspace: it is appended to the agent's draft `knowledge_base.knowledge_source_ids` and the draft's `knowledge_base.enabled` is turned on. It reaches the live agent only after the next publish. 404 if the agent does not exist in your team; 400 if the draft already holds the maximum of 100 knowledge sources (nothing is created). Omit it to create a shared knowledge source in your default workspace. */
    agent_id?: string | undefined;
    source?: never | undefined;
}

export interface KnowledgeSourcesCreateParams {
    /** The file to import: plain text or Markdown, UTF-8, up to 1 MB. */
    source: File;
    name?: string | undefined;
    description?: string | undefined;
    /** If you pass `agent_id`, passing a folder ID returns 400. Omit `folder_id`, pass `root`, or pass an empty string to leave the source outside any folder. For a shared source, you can pass a folder ID from your default workspace. If the folder does not exist there, the request returns 404. */
    folder_id?: string | undefined;
    /** Create the source as a private knowledge source of this agent, in the agent's own workspace: it is appended to the agent's draft `knowledge_base.knowledge_source_ids` and the draft's `knowledge_base.enabled` is turned on. It reaches the live agent only after the next publish. 404 if the agent does not exist in your team; 400 if the draft already holds the maximum of 100 knowledge sources (nothing is created). Omit it to create a shared knowledge source in your default workspace. */
    agent_id?: string | undefined;
}

export interface KnowledgeSourcesListParams {
    /** Case-insensitive match on name and file name. */
    search?: string | undefined;
    /** Only sources in this knowledge folder. Omit it, or pass `root` (an empty value counts as omitted), to list every source across all workspaces, in a folder or not; sources outside any folder have a null `folder_id`. An unknown or deleted folder id gives an empty list. Combines with `search`. */
    folder_id?: string | undefined;
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface KnowledgeSourcesUpdateParams {
    source?: File | undefined;
    name?: string | undefined;
    description?: string | undefined;
    /** Change how often the web page is read again by itself: `off`, `daily` or `weekly`. The next read is counted from now, and a refresh that was paused after failed reads starts again. Omit to leave it as it is. Any value but `off` for a source made from a file returns 400. */
    refresh_frequency?: string | undefined;
    /** Move the source into this knowledge folder, which must be in the source's own workspace. `root` (or an empty value) takes it out of its folder; omit to leave it where it is. Moving never creates a new revision. 404 if the folder does not exist there. A private knowledge source cannot be moved into a folder (400); `root` is accepted. */
    folder_id?: string | undefined;
}

export interface LLMLongContextRates {
    /** A request whose prompt is larger than this many tokens bills at these rates. The prompt is its input, cache read and cache write tokens together. */
    over_prompt_tokens: number;
    usd_per_million_tokens: LLMTokenRates;
}

export interface LLMMessageTokenCost {
    model: string | null;
    rate_version: string | null;
    category: OpenEnum<"input" | "cache_read" | "cache_write_5m" | "cache_write_1h" | "output">;
    tokens: number | null;
    rate_per_million: string | null;
    cost_usd: string | null;
    occurred_at?: string | null | undefined;
}

export interface LLMMessageUsage {
    message_generation_id?: string | null | undefined;
    turn_id?: number | null | undefined;
    status: OpenEnum<"complete" | "pending" | "unavailable">;
    billing_mode: OpenEnum<"tokens" | "included" | "legacy">;
    call_count?: number | undefined;
    unbilled_call_count?: number | undefined;
    usage_complete?: boolean | undefined;
    call_ids?: string[] | undefined;
    cost_usd?: string | null | undefined;
    billable_cost_usd?: string | null | undefined;
    known_cost_usd?: string | undefined;
    tokens?: LLMMessageTokenCost[] | undefined;
}

export interface LLMModel {
    /** The model id, as set in `llm.model` on an agent's config. */
    id: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "fishaudio/realtime-1-mini" | "anthropic/claude-haiku-5.5" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast" | "google/gemma-4-26b-a4b-it">;
    /** Whether the conversation rate covers this model's tokens. When true, a conversation on the model has no LLM charge, and its rates apply where no conversation rate is charged, such as Simulation tests. */
    included_in_conversation_rate: boolean;
    /** What the model's tokens cost in USD per one million tokens, by token category, as decimal strings. */
    usd_per_million_tokens: LLMTokenRates;
    /** Rates that replace `usd_per_million_tokens` on a request with a long prompt. Null when the model has no such tier. */
    long_context: LLMLongContextRates | null;
    /** A reference time to the model's first token on a voice turn, in milliseconds. It is a measured median for comparing models, and the latency of a call varies with its prompt and the time of day. Null when the model has no measurement. */
    reference_latency_ms: number | null;
    /** The longest `prompt.system_prompt` an agent on this model can save, in o200k_base tokens. A longer one is rejected with 422. */
    max_system_prompt_tokens: number;
    /** How the model judges `next_reply` and `simulation` tests, as the `judge` of a test or of a workspace's Tests settings. Null when it cannot judge them. */
    test_judge: LLMTestJudge | null;
}

export interface LLMTestJudge {
    /** The reasoning levels a judge of this model may name. */
    reasoning_levels: LLMTestJudgeLevel[];
}

export interface LLMTestJudgeLevel {
    level: OpenEnum<"off" | "low" | "medium" | "high" | "very_high">;
    /** The level the model judges at when a judge names none. */
    default: boolean;
}

export interface LLMTokenRates {
    /** Input tokens neither read from nor written to the prompt cache. */
    input: string;
    /** Input tokens read from the prompt cache. */
    cache_read: string;
    /** Input tokens written to the prompt cache. Null when the model has no cache write charge. */
    cache_write_5m: string | null;
    /** Output tokens, reasoning tokens included. */
    output: string;
}

export interface PhoneCall {
    session_id: string;
    status?: "queued" | undefined;
}

/**
 * POST phone-calls body, shared by the public and console routes.
 *
 * to_number is deliberately not format-validated here: the contract orders
 * the E.164 check after the agent/published checks, so it runs in the
 * service with a machine-readable reason.
 */
export interface PhoneCallCreatePayload {
    agent_id: string;
    /** The team-owned number to dial from (twilio provider only). */
    phone_number_id: string;
    /** Destination in E.164, e.g. +14155550123. */
    to_number: string;
    dynamic_variables?: Record<string, string | number | boolean> | null | undefined;
    overrides?: AgentSessionOverridesPayload | null | undefined;
    metadata?: Record<string, unknown> | null | undefined;
    llm_extra_body?: Record<string, unknown> | null | undefined;
    /** Custom SIP headers for this call's INVITE, imported SIP numbers only. Same rules as the number's termination_headers, and merged over them. */
    sip_headers?: Record<string, string> | null | undefined;
}

export interface PhoneCallDialFinishedEvent {
    event: "phone_call.dial_finished";
    /** The same on every endpoint and every retry of this event. Use it to drop duplicates. */
    event_id: string;
    session: WebhookSession;
    dial_status: OpenEnum<"answered" | "busy" | "no_answer" | "failed">;
    dial_sip_status: number | null;
    dial_sip_reason: string | null;
    /** Nobody has spoken yet, so `unknown` on an answered call. Null when the call was not answered. `call.analyzed` carries the final value. */
    answered_by: OpenEnum<"human" | "voicemail" | "unknown"> | null;
}

export interface PhoneNumber {
    phone_number_id: string;
    workspace_id: string;
    /** E.164, e.g. +14155550123. */
    phone_number: string;
    provider: OpenEnum<"livekit" | "twilio" | "sip" | "whatsapp">;
    label?: string | undefined;
    /** Inbound calls route to this agent; unbound numbers ring busy. */
    agent_id: string | null;
    /** Managed `twilio` numbers: the caller ID a transfer target sees, on cold and warm transfers alike. `agent_number` shows this number, `original_caller` shows the caller's own number (a warm transfer falls back to this number when the caller withholds theirs). `null` for imported `sip` numbers, whose carrier decides. */
    transfer_caller_id?: OpenEnum<"agent_number" | "original_caller"> | null | undefined;
    /**
     * Deprecated, read `transfer_caller_id`. True when it is `original_caller`.
     *
     * @deprecated
     */
    cold_transfer_use_original_caller?: boolean | null | undefined;
    /**
     * Deprecated, read `caller_id_sync_status`. Whether the carrier has confirmed the original caller policy for cold transfers, `null` while unknown.
     *
     * @deprecated
     */
    cold_transfer_use_original_caller_effective?: boolean | null | undefined;
    /** `synced` once the carrier confirmed the policy, `pending` while it is being applied, `error` when the last attempt failed (send `retry_caller_id_sync`), `carrier_managed` for imported `sip` numbers. */
    caller_id_sync_status?: OpenEnum<"synced" | "pending" | "error" | "carrier_managed"> | undefined;
    /** Why the last synchronization failed; empty otherwise. */
    caller_id_sync_error?: string | undefined;
    status: OpenEnum<"provisioning" | "active" | "error" | "released">;
    /** Why the number is in `error`, `null` in every other status. `out_of_credit` means the API credit balance could not pay the number's monthly fee, so the number is suspended and refuses calls. Top up API credit and it resumes by itself. A number left unpaid for 30 days is released, see `unpaid_release_at`. The team's owner and admins get an email when the number is suspended, a week before its release, and once it was released. `provisioning_failed` means buying or importing the number did not finish and it cannot take calls. Release it, then buy or import the number again. `released_by_carrier` means the carrier took the number back, so it can no longer place or take calls, and its monthly fee has stopped. Release it and buy another number. More values may be added, so treat an unknown one as a generic error. */
    status_reason?: OpenEnum<"out_of_credit" | "provisioning_failed" | "released_by_carrier"> | null | undefined;
    /** When the number is released if its fee is still unpaid, set while `status_reason` is `out_of_credit`. The first daily check after this time releases it. `null` for every other number. */
    unpaid_release_at?: string | null | undefined;
    /** What failed when status is `error`; empty otherwise. */
    status_detail?: string | undefined;
    /** Whether the number can place calls (outbound and warm-transfer consult legs): managed `twilio` always, imported `sip` only when a termination was configured. */
    supports_outbound?: boolean | undefined;
    /** Imported `sip` numbers: the customer trunk's termination host. */
    termination_uri?: string | null | undefined;
    /** Imported `sip` numbers: the inbound digest username. Passwords are never echoed. */
    inbound_auth_username?: string | null | undefined;
    /** Imported `sip` numbers: allowed source IPs/CIDRs. */
    inbound_allowed_addresses?: string[] | undefined;
    /** Imported `sip` numbers: termination transport. */
    termination_transport?: string | null | undefined;
    /** Imported `sip` numbers: the termination digest username. Passwords are never echoed. */
    termination_auth_username?: string | null | undefined;
    /** Imported `sip` numbers: custom SIP headers added to every outbound INVITE through the termination. */
    termination_headers?: Record<string, string> | undefined;
    /** `whatsapp` numbers: the phone number id at Meta (the one in the Meta app's WhatsApp settings). `null` for every other provider. */
    whatsapp_phone_number_id?: string | null | undefined;
    /** `whatsapp` numbers: id of the WhatsApp account (WABA connection) this number belongs to. `null` for every other provider. */
    whatsapp_account_id?: string | null | undefined;
    /** `whatsapp` numbers: the four switches, all keys always present (a key never set reads as its default: calling, messaging and typing indicator on, audio reply off). Change them with `PATCH /v1/agent/phone-numbers/{phone_number_id}`. `null` for every other provider. */
    whatsapp_settings?: WhatsAppSettings | null | undefined;
    /** Imported `sip` numbers: point your trunk's origination (inbound calls) at this address. `null` for other numbers. */
    sip_origination_uri?: string | null | undefined;
    created_at: string;
    updated_at: string;
}

export interface PhoneNumberPurchasePayload {
    /** `twilio` buys from the managed inventory (supports call transfer); `sip` imports a number you already own at your carrier; see the `sip` request variant. */
    provider: "twilio";
    /** E.164 number from `GET /v1/agent/available-phone-numbers`, e.g. +14155550123. */
    phone_number: string;
    label?: string | undefined;
    /** Bind an agent to answer inbound calls right away. */
    agent_id?: string | null | undefined;
}

export interface PhoneNumberSummary {
    phone_number_id: string;
    workspace_id: string;
    /** E.164, e.g. +14155550123. */
    phone_number: string;
    provider: OpenEnum<"livekit" | "twilio" | "sip" | "whatsapp">;
    label?: string | undefined;
    /** Inbound calls route to this agent; unbound numbers ring busy. */
    agent_id: string | null;
    /** Managed `twilio` numbers: the caller ID a transfer target sees, on cold and warm transfers alike. `agent_number` shows this number, `original_caller` shows the caller's own number (a warm transfer falls back to this number when the caller withholds theirs). `null` for imported `sip` numbers, whose carrier decides. */
    transfer_caller_id?: OpenEnum<"agent_number" | "original_caller"> | null | undefined;
    /** `synced` once the carrier confirmed the policy, `pending` while it is being applied, `error` when the last attempt failed (send `retry_caller_id_sync`), `carrier_managed` for imported `sip` numbers. */
    caller_id_sync_status?: OpenEnum<"synced" | "pending" | "error" | "carrier_managed"> | undefined;
    /** Why the last synchronization failed; empty otherwise. */
    caller_id_sync_error?: string | undefined;
    status: OpenEnum<"provisioning" | "active" | "error" | "released">;
    /** Why the number is in `error`, `null` in every other status. `out_of_credit` means the API credit balance could not pay the number's monthly fee, so the number is suspended and refuses calls. Top up API credit and it resumes by itself. A number left unpaid for 30 days is released, see `unpaid_release_at`. The team's owner and admins get an email when the number is suspended, a week before its release, and once it was released. `provisioning_failed` means buying or importing the number did not finish and it cannot take calls. Release it, then buy or import the number again. `released_by_carrier` means the carrier took the number back, so it can no longer place or take calls, and its monthly fee has stopped. Release it and buy another number. More values may be added, so treat an unknown one as a generic error. */
    status_reason?: OpenEnum<"out_of_credit" | "provisioning_failed" | "released_by_carrier"> | null | undefined;
    /** When the number is released if its fee is still unpaid, set while `status_reason` is `out_of_credit`. The first daily check after this time releases it. `null` for every other number. */
    unpaid_release_at?: string | null | undefined;
    /** What failed when status is `error`; empty otherwise. */
    status_detail?: string | undefined;
    /** Whether the number can place calls (outbound and warm-transfer consult legs): managed `twilio` always, imported `sip` only when a termination was configured. */
    supports_outbound?: boolean | undefined;
    /** Imported `sip` numbers: the customer trunk's termination host. */
    termination_uri?: string | null | undefined;
    /** Imported `sip` numbers: the inbound digest username. Passwords are never echoed. */
    inbound_auth_username?: string | null | undefined;
    /** Imported `sip` numbers: allowed source IPs/CIDRs. */
    inbound_allowed_addresses?: string[] | undefined;
    /** Imported `sip` numbers: termination transport. */
    termination_transport?: string | null | undefined;
    /** Imported `sip` numbers: the termination digest username. Passwords are never echoed. */
    termination_auth_username?: string | null | undefined;
    /** Imported `sip` numbers: custom SIP headers added to every outbound INVITE through the termination. */
    termination_headers?: Record<string, string> | undefined;
    /** `whatsapp` numbers: the phone number id at Meta (the one in the Meta app's WhatsApp settings). `null` for every other provider. */
    whatsapp_phone_number_id?: string | null | undefined;
    /** `whatsapp` numbers: id of the WhatsApp account (WABA connection) this number belongs to. `null` for every other provider. */
    whatsapp_account_id?: string | null | undefined;
    /** `whatsapp` numbers: the four switches, all keys always present (a key never set reads as its default: calling, messaging and typing indicator on, audio reply off). Change them with `PATCH /v1/agent/phone-numbers/{phone_number_id}`. `null` for every other provider. */
    whatsapp_settings?: WhatsAppSettings | null | undefined;
    /** Imported `sip` numbers: point your trunk's origination (inbound calls) at this address. `null` for other numbers. */
    sip_origination_uri?: string | null | undefined;
    created_at: string;
    updated_at: string;
}

export interface PhoneNumberUpdatePayload {
    label?: string | null | undefined;
    /** Agent that answers this number's inbound calls. Explicit null unbinds; omit the field to keep the current binding. */
    agent_id?: string | null | undefined;
    /** Managed `twilio` numbers only: the caller ID a transfer target sees, `agent_number` (this number) or `original_caller` (the caller's own number). Applies to cold and warm transfers. It is a number setting, not agent config: no publish is needed and agent rollbacks leave it alone. Warm transfers follow it from the next call, cold transfers once `caller_id_sync_status` is `synced`. The deprecated boolean `cold_transfer_use_original_caller` is still accepted in its place. */
    transfer_caller_id?: OpenEnum<"agent_number" | "original_caller"> | null | undefined;
    /** Re-apply the current caller ID policy after a failed synchronization. */
    retry_caller_id_sync?: boolean | undefined;
    /** `whatsapp` numbers only: a partial object of switches (`calling_enabled`, `messaging_enabled`, `audio_reply_enabled`, `typing_indicator_enabled`). Keys you send change, keys you omit or send as `null` stay. Turning calling on or off is also applied at Meta. The field itself cannot be `null`; omit it to change no switch. */
    whatsapp_settings?: WhatsAppSettingsPayload | null | undefined;
}

export interface PhoneNumbersAvailableListParams {
    /** ISO 3166-1 alpha-2 country code; `US` or `CA`. */
    country_code?: string | undefined;
    /** Restrict to one area code, e.g. 415. With `toll_free`, one of the toll-free prefixes 800, 833, 844, 855, 866, 877 and 888. */
    area_code?: string | undefined;
    /** `local` or `toll_free`. A toll-free number has a higher monthly price and a higher per-minute rate on the calls it receives. */
    number_type?: OpenEnum<"local" | "toll_free"> | undefined;
    /** Inventory to search. Only the managed `twilio` inventory (call-transfer support) is available; the parameter is kept so importing your own numbers can extend it later. */
    provider?: "twilio" | undefined;
}

export type PhoneNumbersCreateParams = PhoneNumberPurchasePayload | SipNumberImportPayload;

export interface PhoneNumbersListParams {
    /** Exact E.164 match, e.g. +14155550123. */
    phone_number?: string | undefined;
    /** Only numbers bound to this agent. */
    agent_id?: string | undefined;
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface PostCallWebhook {
    url: string;
    /** Whether a signing secret is configured; the value itself is never returned. */
    has_secret?: boolean | undefined;
    /** Set while a rotated-out secret still signs as a second `v1`; absent otherwise. */
    previous_secret_expires_at?: string | null | undefined;
}

export interface PostCallWebhookPayload {
    url: string;
    /** Optional HMAC-SHA256 signing secret (X-Fish-Webhook-Signature). Write-only: reads report `has_secret` instead of the value. Omit it (or send null) to keep the secret already stored for the same url; send an empty string to remove it. */
    secret?: string | null | undefined;
    /** Secret rotation. When `secret` replaces the stored secret, the replaced one keeps signing as a second `v1` for this many seconds (at most 7 days), so your endpoint can switch without dropping a delivery. Omit it to switch at once. With the secret kept, 0 ends an open rotation window and any other value is ignored. Takes effect after the next publish. */
    keep_previous_secret_for_seconds?: number | null | undefined;
}

export interface PressKeysPatch {
    /** When true, the agent gets two tools on outbound phone calls. `_press_keys` presses phone keys to get through an automated phone menu, and `_skip_turn` stays silent for a turn while a menu or a hold message plays. An agent test on the `phone_outbound` channel has them as well. Inbound calls and web and API sessions ignore it. */
    enabled?: boolean | null | undefined;
}

export interface SessionCampaign {
    id: string;
    contact_id: string;
    /** Which call to this contact this is, from 1. */
    attempt: number;
    /** A call to this contact before this one asked to be called back. */
    callback: boolean;
}

export interface SessionsGetParams {
    /** Comma-separated extra sections to return. Allowed values: `turns` (per-turn latency; without it `turns` is null). Any other value answers 400. */
    include?: string | undefined;
}

export interface SessionsListParams {
    agent_id?: string | undefined;
    /** Comma-separated status filter (pending/active/completed/failed/unknown). Default: every status. */
    status?: string | undefined;
    /** Comma-separated end reason filter (user_hangup/api_hangup/agent_hangup/escalated/conversation_timeout/heartbeat_timeout/agent_join_timeout/internal_error/llm_endpoint_failure/room_join_timeout/cancelled/dial_failed/call_rejected/out_of_credit). */
    end_reason?: string | undefined;
    /** Comma-separated rejection reason filter for call_rejected sessions (missing_dynamic_variables/agent_not_published/number_unassigned/number_not_active/out_of_credit/concurrency_limit_exceeded). */
    rejection_reason?: string | undefined;
    /** Comma-separated filter on how the conversation went (active/resolved/escalated/missed/error); a session matches when it is any of the listed ones. Combines with the other filters: a session must match all of them. Each row reports its own `conversation_status`. */
    conversation_status?: string | undefined;
    /** Filter by call direction (inbound/outbound). Sessions predating the field count as inbound. */
    direction?: string | undefined;
    /** Exact-match caller E.164 (phone sessions only). */
    caller_number?: string | undefined;
    /** Exact-match SIP Call-ID of the call's INVITE, for looking up the session behind a carrier CDR entry (phone sessions only). */
    sip_call_id?: string | undefined;
    /** Exact-match end_user_id set at session creation. */
    end_user_id?: string | undefined;
    /** Exact-match carrier call id (Twilio's CallSid on inbound calls through a Twilio number), the call_sid the conversation_init request carries, for finding the session behind that request. */
    call_sid?: string | undefined;
    /** The calls one outbound campaign placed. */
    campaign_id?: string | undefined;
    created_after?: string | undefined;
    created_before?: string | undefined;
    cursor?: string | undefined;
    /** 1-based page number (offset pagination). Returns total; mutually exclusive with cursor, which deep scans must use. */
    page?: number | undefined;
    /** Also count the filtered set on the cursor path. */
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

/**
 * Full desired trunk config for PUT /v1/agent/phone-numbers/{id}/sip-config.
 * Send the complete configuration; leaving a password empty beside a set
 * username keeps the stored one. `termination_headers` replaces the whole
 * header map (send `{}` to remove all custom headers).
 */
export interface SipNumberConfigPayload {
    inbound_auth_username?: string | undefined;
    inbound_auth_password?: string | undefined;
    inbound_allowed_addresses?: string[] | undefined;
    termination_uri?: string | undefined;
    termination_transport?: OpenEnum<"auto" | "udp" | "tcp" | "tls"> | undefined;
    termination_auth_username?: string | undefined;
    termination_auth_password?: string | undefined;
    termination_headers?: Record<string, string> | undefined;
}

/**
 * The `sip` variant of POST /v1/agent/phone-numbers: import a number that
 * stays at your carrier. Point your trunk's origination at our SIP host,
 * give inbound at least one authentication factor (digest and/or source
 * CIDRs), and optionally a termination host + credentials (plus custom
 * `X-` headers for every outbound INVITE) so the number can place calls.
 * Nothing is rented: carrier charges stay on your account, and
 * imported numbers carry no telephony charges at all: no monthly fee, no
 * phone surcharge, no transfer fees; you pay agent minutes only.
 */
export interface SipNumberImportPayload {
    inbound_auth_username?: string | undefined;
    inbound_auth_password?: string | undefined;
    inbound_allowed_addresses?: string[] | undefined;
    termination_uri?: string | undefined;
    termination_transport?: OpenEnum<"auto" | "udp" | "tcp" | "tls"> | undefined;
    termination_auth_username?: string | undefined;
    termination_auth_password?: string | undefined;
    termination_headers?: Record<string, string> | undefined;
    phone_number: string;
    label?: string | undefined;
    agent_id?: string | null | undefined;
    provider: "sip";
}

export interface SystemToolsPatch {
    hang_up_call?: boolean | null | undefined;
    hang_up_call_farewell_mode?: OpenEnum<"generated" | "fixed" | "off"> | null | undefined;
    hang_up_call_farewell_message?: string | null | undefined;
    hang_up_call_refuse_questions?: boolean | null | undefined;
    /** Beta. Key presses on outbound phone calls, for calls that reach an automated phone menu before a person. The fields sent are written, the others stay as they are. */
    press_keys?: PressKeysPatch | null | undefined;
}

/**
 * A template's config in the shape of the body of
 * `PATCH /v1/agent/agents/{agent_id}/config`. Only the settings the template
 * sets are present.
 */
export interface TemplateConfig {
    /** What runs the agent's voice calls. pipeline, the default, chains the agent's speech recognition (asr), language model (llm) and speech model (voice.engine). realtime puts Fish Audio's realtime voice model, realtime-1-mini, on the call. One model listens, takes turns, writes the replies and speaks them in the agent's voice (voice.voice_id), with the agent's prompt and tools. Under realtime the agent keeps its llm, asr, voice.engine, voice.tts_model and turn-taking settings. They do not act on a realtime call and run the agent's text conversations, its tests and the calls the realtime model does not take. It runs sessions in every language. A call it cannot take runs as pipeline with the agent's text-to-speech model. Knowledge base documents are not used on realtime calls. */
    mode?: OpenEnum<"pipeline" | "realtime"> | null | undefined;
    prompt?: AgentPromptPatch | null | undefined;
    voice?: AgentVoicePatch | null | undefined;
    asr?: AgentAsrPatch | null | undefined;
    conversation?: AgentConversationPatch | null | undefined;
    tools?: AgentToolsPatch | null | undefined;
    webhooks?: AgentWebhooksPatch | null | undefined;
    knowledge_base?: AgentKnowledgeBasePatch | null | undefined;
    analysis?: AgentAnalysisPatch | null | undefined;
    guardrails?: AgentGuardrailsPatch | null | undefined;
    context?: AgentContextPatch | null | undefined;
    llm?: AgentLLMPatch | null | undefined;
    /** Default values for the {{placeholders}} in the configured text, used when the session supplies none (the map replaces as a whole), and on_missing for a placeholder with neither: keep leaves it as written (default), empty renders it as empty text, reject refuses the session. */
    variables?: AgentVariablesPatch | null | undefined;
}

export interface TestFolder {
    folder_id: string;
    workspace_id: string;
    name: string;
    created_at: string;
    updated_at: string;
}

export interface TestFolderPayload {
    /** 1-120 characters after leading and trailing whitespace is removed (a blank name is rejected). Unique within the workspace, case-sensitive. */
    name: string;
}

export interface TestsBatchesCreateParams {
    /** Set to `true` to run every test attached to the agent. `false` is not accepted. Cannot be combined with `test_ids` or `folder_id`. */
    all?: true | undefined;
    /** Run only these tests, which must be attached to the agent. Cannot be combined with `all` or `folder_id`. */
    test_ids?: string[] | undefined;
    /** Run only the tests of this test folder that are attached to the agent. Cannot be combined with `all` or `test_ids`. */
    folder_id?: string | undefined;
    /** Run every selected test this many times in this batch, in place of each test's own repeat count. */
    repeat_count?: number | undefined;
    /** A name for the batch, shown in the run history. 1 to 120 characters after leading and trailing whitespace is removed. Left out or null, the batch has no name. It does not select tests and goes with any of `all`, `test_ids` and `folder_id`. */
    name?: string | null | undefined;
}

export interface TestsBatchesGetParams {
    /** false leaves the runs out. `runs` is then an empty list and the answer is the counts alone, which is all a poll needs. */
    include_runs?: boolean | undefined;
}

export interface TestsBatchesListParams {
    cursor?: string | undefined;
    page_size?: number | undefined;
}

export interface TestsFoldersListParams {
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface TestsListParams {
    /** Case-insensitive match on name. */
    search?: string | undefined;
    /** Only tests attached to this agent. */
    agent_id?: string | undefined;
    /** Only tests in this test folder. `root` or an empty value does not filter. An id that is not a folder lists nothing. */
    folder_id?: string | undefined;
    test_type?: OpenEnum<"next_reply" | "tool" | "simulation"> | undefined;
    cursor?: string | undefined;
    /** 1-based page number, mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface TestsRunsListParams {
    agent_id?: string | undefined;
    test_id?: string | undefined;
    batch_id?: string | undefined;
    status?: OpenEnum<"queued" | "running" | "passed" | "failed" | "error" | "cancelled"> | undefined;
    test_type?: OpenEnum<"next_reply" | "tool" | "simulation"> | undefined;
    cursor?: string | undefined;
    /** 1-based page number, mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface TestsSettingsGetParams {
    /** The workspace whose settings to use. Required when your team has more than one workspace. */
    workspace_id?: string | undefined;
}

export interface TestsSettingsUpdateParams {
    /** The workspace whose settings to use. Required when your team has more than one workspace. */
    workspace_id?: string | undefined;
    /** Null goes back to the platform default. Left out, unchanged. */
    judge?: AgentTestJudge | null | undefined;
}

export interface ToolHeader {
    name: string;
    kind: OpenEnum<"custom" | "authorization_bearer" | "authorization_basic">;
    /** Header value; null for write-only headers: the credential kinds (authorization_bearer / authorization_basic) and custom headers whose name looks like a credential (containing auth, token, secret, password, cookie, signature, credential, bearer, jwt, api-key or a standalone key). */
    value?: string | null | undefined;
    /** Whether a write-only header has a stored value; the value itself is never returned. */
    has_secret?: boolean | undefined;
}

/**
 * A header on the PATCH request: same as the create payload except that
 * `value` may be null.
 */
export interface ToolHeaderInput {
    name: string;
    /** Header value, always present. A string sets the value (up to 4000 characters, may contain `{{variables}}`); an empty string clears it; null keeps the value already stored for the header with the same name (case-insensitive) and kind, so a header read back from Get Tool with `value: null` can be sent back unchanged. null is accepted only for write-only headers: the credential kinds (authorization_bearer / authorization_basic) and custom headers whose name looks like a credential (containing auth, token, secret, password, cookie, signature, credential, bearer, jwt, api-key or a standalone key). Returns 422 when null is sent for any other header, when the same name appears twice alongside a null, or when no stored header has that name and kind. */
    value: string | null;
    kind?: OpenEnum<"custom" | "authorization_bearer" | "authorization_basic"> | undefined;
}

export interface ToolsListParams {
    /** Case-insensitive match on name. */
    search?: string | undefined;
    /** Only tools attached to this agent's draft config. */
    agent_id?: string | undefined;
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface ToolsTestParams {
    /** Values for the tool's arguments, as the agent would supply them during a call. Omit for none. */
    arguments?: Record<string, unknown> | undefined;
}

export interface VersionsListParams {
    cursor?: string | undefined;
    /** 1-based page number; mutually exclusive with cursor. */
    page?: number | undefined;
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface VersionsRollbackParams {
    /** Switch only while this is the live version number. Otherwise 409 with reason `live_changed` and nothing is written. */
    expected_live_version?: number | undefined;
    /** Why the live version is moving. Kept on the deployment record. */
    reason?: string | undefined;
}

export interface WebhookAnalysis {
    status: OpenEnum<"queued" | "running" | "completed" | "skipped" | "error">;
    summary: string | null;
    data: AgentSessionAnalysisDataValue[];
    criteria_results: AgentSessionAnalysisCriterionResult[];
    error: string | null;
    transcript_incomplete: boolean;
    /** The analysis reached its output length limit. Completed entries are kept; unreached data fields are null and unreached criteria are `unknown`. */
    output_limit_reached: boolean;
    finished_at: string | null;
}

/** The payload of a webhook. Compare `event` to find out which one it is. */
export type WebhookPayload =
    | CallEndedEvent
    | CallAnalyzedEvent
    | PhoneCallDialFinishedEvent
    | CallLlmFallbackEvent
    | CallInboundEvent;

export interface WebhookSession {
    session_id: string;
    agent_id: string;
    source: OpenEnum<"api_key" | "dashboard" | "public" | "phone" | "whatsapp">;
    status: OpenEnum<"pending" | "active" | "completed" | "failed" | "unknown">;
    end_reason?: OpenEnum<"user_hangup" | "api_hangup" | "agent_hangup" | "escalated" | "conversation_timeout" | "heartbeat_timeout" | "agent_join_timeout" | "internal_error" | "llm_endpoint_failure" | "room_join_timeout" | "cancelled" | "dial_failed" | "call_rejected" | "out_of_credit"> | null | undefined;
    direction: OpenEnum<"inbound" | "outbound">;
    dial_status: OpenEnum<"answered" | "busy" | "no_answer" | "failed"> | null;
    dial_sip_status: number | null;
    dial_sip_reason: string | null;
    answered_by: OpenEnum<"human" | "voicemail" | "unknown"> | null;
    do_not_call_requested?: boolean | null | undefined;
    callback_requested?: boolean | null | undefined;
    /** When to call again, UTC with a `Z` suffix. */
    callback_at?: string | null | undefined;
    callback_time_stated?: boolean | null | undefined;
    /** E.164. An empty string on web sessions and when the number is withheld. */
    caller_number: string;
    caller_id_withheld: boolean | null;
    dialed_number: string;
    sip_call_id: string;
    call_sid: string;
    /** Reserved. Always null today. */
    batch_call_id: string | null;
    /** The campaign that placed the call. Null on every other session. */
    campaign: SessionCampaign | null;
    /** UTC with a `Z` suffix. The sessions API writes the same instant with an offset. */
    started_at: string | null;
    ended_at: string | null;
    duration_seconds: number | null;
    end_user_id: string;
    metadata: Record<string, unknown>;
    agent_name: string;
    config_hash: string;
    keypad_menu?: AgentSessionKeypadMenu | null | undefined;
    /** @deprecated use `session_id`. */
    id: string;
    /** @deprecated an internal identifier, safe to ignore. */
    branch_id: string;
    /** @deprecated use `started_at`. */
    conversation_started_at: string | null;
    /** @deprecated use `ended_at`. */
    conversation_ended_at: string | null;
}

export interface WhatsAppAccount {
    account_id: string;
    workspace_id: string;
    /** Id of the WhatsApp Business Account at Meta. */
    waba_id: string;
    /** Id of the Meta app the account was connected with. */
    meta_app_id: string;
    /** The business's verified name at Meta; empty if Meta has none. */
    display_name: string;
    /** `error` means the credentials stopped working (for example the access token was revoked); `status_detail` says why. Connecting another number of the same WABA with fresh credentials brings it back to `active`. */
    status: OpenEnum<"active" | "error">;
    /** Why the account is in `error`; empty otherwise. */
    status_detail: string;
    /** The callback URL to enter in your Meta app's WhatsApp webhook settings. Empty (`""`) when this deployment has no public origin configured. */
    webhook_callback_url: string;
    /** The verify token to enter next to the callback URL in your Meta app's webhook settings. Not a secret of the platform: it is the handshake value Meta sends back. */
    webhook_verify_token: string;
    /** When Meta's webhook handshake last succeeded. `null` until you have entered the callback URL and verify token in Meta and Meta has verified them; calls cannot reach your agent before that. */
    webhook_verified_at: string | null;
    /** The account's connected numbers, newest first. */
    phone_numbers: PhoneNumberSummary[];
    created_at: string;
}

export interface WhatsAppAccountConnectPayload {
    /** Id of your Meta app (the one whose webhook you will configure). */
    app_id: string;
    /** Secret of your Meta app. Write-only: stored encrypted, used to verify Meta's webhook signatures, never returned. */
    app_secret: string;
    /** Id of the WhatsApp Business Account (WABA) the number belongs to. */
    waba_id: string;
    /** Meta's id of the phone number to connect. */
    phone_number_id: string;
    /** System User access token issued for your Meta app, with the `whatsapp_business_management` and `whatsapp_business_messaging` permissions. Write-only: stored encrypted, never returned. */
    access_token: string;
    /** Label of the number. Defaults to the verified business name. */
    label?: string | undefined;
    /** Agent to bind to the number. It must live in your default workspace, where the account is created. */
    agent_id?: string | null | undefined;
    /** Six-digit two-step verification PIN. Send it only when the number still needs to be registered for the Cloud API. */
    pin?: string | null | undefined;
}

/** The four switches of a WhatsApp number, always all present. */
export interface WhatsAppSettings {
    /** Whether the number takes WhatsApp calls. Changing it also turns calling on or off at Meta, and Meta may refuse (Business Verification, messaging limit). */
    calling_enabled: boolean;
    /** Whether the agent replies to WhatsApp messages sent to this number. */
    messaging_enabled: boolean;
    /** Reply to messages with a voice note instead of text. Off by default. */
    audio_reply_enabled: boolean;
    /** Show the typing indicator while the agent prepares a reply. */
    typing_indicator_enabled: boolean;
}

/**
 * Partial update of a WhatsApp number's switches: a key you send changes,
 * a key you omit (or send as `null`) keeps its value.
 */
export interface WhatsAppSettingsPayload {
    /** Turn calling on or off. Also applied at Meta, so it can fail with 502, and returns 409 while the WhatsApp account is not `active`. */
    calling_enabled?: boolean | null | undefined;
    /** Turn text-message replies on or off. */
    messaging_enabled?: boolean | null | undefined;
    /** Reply with voice notes (`true`) or text (`false`). */
    audio_reply_enabled?: boolean | null | undefined;
    /** Show or hide the typing indicator. */
    typing_indicator_enabled?: boolean | null | undefined;
}

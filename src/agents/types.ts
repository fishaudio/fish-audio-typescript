// Generated from the Fish Audio API specification. Do not edit.

import type { OpenEnum } from "../http/types.js";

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

/**
 * Stored/read shape. Lenient like the rest of voice: a broken shape (a
 * pairing a later write could never produce) reads as off rather than
 * raising, so a row never fails to load. An asset later soft-deleted is not
 * a broken shape — the session build drops it and logs a warning, this
 * config keeps naming it.
 */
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

export interface AgentConfig {
    agent_id: string;
    /** Opaque content hash of this configuration as stored. On a draft it is the config_hash the next publish gives the version, so it equals the live version's config_hash when nothing is unpublished. Pass it to Publish Agent as expected_config_hash. */
    config_hash: string;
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
    /** The revision this config pins. On the draft it is the source's current revision as of the last save; on a published version it is the revision frozen at publish time, which is the one live calls retrieve from. */
    revision_number?: number | undefined;
    chunk_count?: number | undefined;
    size_bytes?: number | undefined;
}

export interface AgentLLMConfigRedacted {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "google/gemma-4-26b-a4b-it" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast"> | undefined;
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
}

/** Write model: full base_url policy + caps; stored values come only from here. */
export interface AgentLLMCustomPayload {
    base_url: string;
    model: string;
    /** Sent to your endpoint as the Authorization bearer token; write-only, reads return null. Required when introducing `custom`; omit to keep the stored key when updating. */
    api_key?: string | null | undefined;
    /** Extra headers sent on every request to your endpoint, such as `x-vercel-protection-bypass`. Reads return the stored map. Omit to keep the stored headers, `{}` clears them. */
    headers?: Record<string, string> | null | undefined;
}

export interface AgentLLMFallback {
    mode: OpenEnum<"platform" | "manual" | "off">;
    /** Fallback models in order, 1 to 3. Only with mode `manual`. */
    models?: AgentLLMFallbackModel[] | null | undefined;
    /** The agent's own model's timeouts. Only with mode `manual`. */
    primary?: AgentLLMTimeoutsPayload | null | undefined;
}

export interface AgentLLMFallbackModel {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "google/gemma-4-26b-a4b-it" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast"> | null | undefined;
    /** A customer endpoint, with the same rules as `llm.custom`. Omit `api_key` to keep the stored key of the fallback with the same `base_url` and `model`. */
    custom?: AgentLLMCustomConfig | null | undefined;
    /** Milliseconds the model gets to start its reply (first text or tool call). Past it, the reply moves to the next fallback model. Not set: defaults to 5000 ms (5 seconds). */
    ttft_timeout_ms?: number | null | undefined;
    /** Milliseconds the model gets to finish its reply. Past it, a reply nothing of which was spoken yet moves to the next fallback model; one already being spoken fails like any failed reply. At least `ttft_timeout_ms` when both are set. Not set: no limit. */
    total_timeout_ms?: number | null | undefined;
    /** First entry only: request this model together with the agent's own model. Both requests bill their tokens. */
    parallel?: AgentLLMParallelPayload | null | undefined;
}

/**
 * One fallback, write model: `model` or `custom`, under the same rules as
 * llm.model / llm.custom.
 */
export interface AgentLLMFallbackModelPayload {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "google/gemma-4-26b-a4b-it" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast"> | null | undefined;
    /** A customer endpoint, with the same rules as `llm.custom`. Omit `api_key` to keep the stored key of the fallback with the same `base_url` and `model`. */
    custom?: AgentLLMCustomPayload | null | undefined;
    /** Milliseconds the model gets to start its reply (first text or tool call). Past it, the reply moves to the next fallback model. Not set: defaults to 5000 ms (5 seconds). */
    ttft_timeout_ms?: number | null | undefined;
    /** Milliseconds the model gets to finish its reply. Past it, a reply nothing of which was spoken yet moves to the next fallback model; one already being spoken fails like any failed reply. At least `ttft_timeout_ms` when both are set. Not set: no limit. */
    total_timeout_ms?: number | null | undefined;
    /** First entry only: request this model together with the agent's own model. Both requests bill their tokens. */
    parallel?: AgentLLMParallelPayload | null | undefined;
}

export interface AgentLLMFallbackModelRedacted {
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "google/gemma-4-26b-a4b-it" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast"> | null | undefined;
    custom?: AgentLLMCustomConfigRedacted | null | undefined;
    ttft_timeout_ms?: number | null | undefined;
    total_timeout_ms?: number | null | undefined;
    parallel?: AgentLLMParallel | null | undefined;
}

/** Replaces the whole fallback: `mode` and `models` travel together. */
export interface AgentLLMFallbackPayload {
    mode: OpenEnum<"platform" | "manual" | "off">;
    /** Fallback models in order, 1 to 3. Only with mode `manual`. */
    models?: AgentLLMFallbackModelPayload[] | null | undefined;
    /** The agent's own model's timeouts. Only with mode `manual`. */
    primary?: AgentLLMTimeoutsPayload | null | undefined;
}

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
    model?: OpenEnum<"google/gemini-3.5-flash-lite" | "google/gemini-3.6-flash" | "google/gemini-3.8-flash" | "google/gemini-3.6-flash-priority" | "google/gemini-3.8-flash-priority" | "google/gemini-3.5-flash-lite-priority" | "google/gemini-4-hydrogen" | "google/gemini-4-neon" | "google/gemini-4-hydrogen-priority" | "google/gemini-4-neon-priority" | "google/gemini-2.5-flash" | "google/gemma-4-26b-a4b-it" | "anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.6" | "anthropic/claude-sonnet-5.5" | "anthropic/claude-opus-5.5" | "anthropic/claude-fable-5.1" | "anthropic/claude-fable-5.2" | "openai/gpt-5.6-luna" | "openai/gpt-6-luna" | "openai/gpt-5" | "openai/gpt-6.1-sol" | "openai/gpt-6.1-terra" | "openai/gpt-6-astra" | "openai/gpt-6.2-sol" | "openai/gpt-4o" | "openai/gpt-4.1" | "openai/gpt-5.6-luna-fast" | "openai/gpt-6-luna-fast" | "openai/gpt-6.1-terra-fast" | "openai/gpt-6.1-sol-fast" | "openai/gpt-6-astra-fast" | "openai/gpt-6.2-sol-fast" | "openai/gpt-4o-fast" | "openai/gpt-4.1-fast"> | null | undefined;
    /** Your own OpenAI-compatible endpoint; mutually exclusive with `model`, explicit null reverts to the platform model. */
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
}

export interface AgentPromptPatch {
    /** Limited to 64000 tokens (o200k_base), 32000 when `llm.model` is `google/gemma-4-26b-a4b-it`; keeping it under 2000 tokens is recommended for latency and cost. */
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

export interface AgentSession {
    session_id: string;
    agent_id: string;
    agent_name: string;
    name?: string | null | undefined;
    end_user_id?: string | null | undefined;
    status: OpenEnum<"pending" | "active" | "completed" | "failed" | "unknown">;
    end_reason?: OpenEnum<"user_hangup" | "api_hangup" | "agent_hangup" | "escalated" | "conversation_timeout" | "heartbeat_timeout" | "agent_join_timeout" | "internal_error" | "llm_endpoint_failure" | "room_join_timeout" | "cancelled" | "dial_failed" | "call_rejected" | "out_of_credit"> | null | undefined;
    /** How the conversation went, derived from `status` and `end_reason`. Current values: `active` is still going; `resolved` ended normally, which does not mean the caller's problem was solved; `escalated` was transferred to a person; `missed` is a call nobody connected to, or one the caller left before the agent started; `error` is a conversation the platform ended because something failed. New values may be added, so treat an unknown value as a status you do not recognise rather than an error. Filter the list with `conversation_status`, which accepts only the values above. */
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
    answered_by?: OpenEnum<"human" | "voicemail" | "unknown"> | null | undefined;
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
    metadata?: Record<string, JsonValue> | undefined;
    content_purged_at?: string | null | undefined;
    keypad_menu?: AgentSessionKeypadMenu | null | undefined;
    /** The stretches of the session that were billed at the silence rate, oldest first, never overlapping. Each lies inside the seconds billed at the agent rate. Their time adds up to silence_duration_seconds in whole seconds, except for a silence whose position was not recorded, which has no window. Empty when silence_duration_seconds is null. */
    silence_windows?: AgentSessionSilenceWindow[] | undefined;
    unattributed_llm_usage?: LLMMessageUsage[] | undefined;
    items?: (AgentSessionMessageItem | AgentSessionToolCallItem | AgentSessionTransferItem | AgentSessionToolResultItem)[] | undefined;
    analysis?: AgentSessionAnalysisResult | null | undefined;
    llm_endpoint_errors?: AgentSessionLlmEndpointError[] | undefined;
    llm_fallbacks?: AgentSessionLlmFallback[] | undefined;
    engine_fallbacks?: AgentSessionEngineFallback[] | undefined;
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
    /** When the analysis finished, as an RFC 3339 timestamp in UTC, for example `2026-07-20T06:05:07.250000Z`. Null while it has not finished. */
    finished_at?: string | null | undefined;
}

/** Per-session subset of the agent config's asr section, same field names. */
export interface AgentSessionAsrOverridesPayload {
    /** Speech recognition model for this session, same values as the agent's `asr.model`. */
    model?: OpenEnum<"deepgram:nova-3" | "elevenlabs:scribe_v2_realtime" | "elevenlabs:scribe_v2_medical" | "fish_audio:transcribe-stream-1" | "fish_audio:transcribe-stream-2" | "fish_audio:transcribe-stream-1-dev"> | null | undefined;
}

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
    /** IANA timezone (like `Asia/Tokyo`) for the agent's sense of local date and time in this session. Overrides the agent's configured timezone, which defaults to UTC. Invalid names are rejected with 422. */
    timezone?: string | null | undefined;
    /** The end user's device timezone as an IANA name (like `Asia/Tokyo`), used as a fallback hint: it applies only when neither `timezone` nor the agent's configured timezone is set, and invalid values are ignored rather than rejected. The Web SDK fills it automatically from the browser for public agents. When your backend creates the session, forward the value from your client. */
    client_timezone?: string | null | undefined;
    /** Per-session overrides of the agent's context switches (`context.current_time` in the agent config). A switch you leave out follows the agent. */
    context?: AgentSessionContextPayload | null | undefined;
    overrides?: AgentSessionOverridesPayload | null | undefined;
    dynamic_variables?: Record<string, string | number | boolean> | null | undefined;
    /** Your identifier for the end user, stored verbatim. Returned on session reads and webhooks, and filterable with `GET /v1/agent/sessions?end_user_id=`. */
    end_user_id?: string | null | undefined;
    metadata?: Record<string, JsonValue> | null | undefined;
    llm_extra_body?: Record<string, JsonValue> | null | undefined;
    tool_events?: boolean | undefined;
    record_audio?: boolean | null | undefined;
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
 *   is the whole session when the engine could not take it.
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
 * settings.
 */
export interface AgentSessionEngineRef {
    engine: OpenEnum<"fish_tts" | "live3">;
    tts_model?: string | null | undefined;
    voice_id?: string | null | undefined;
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

/** Per-session subset of the agent config's llm section, same field names. */
export interface AgentSessionLlmOverridesPayload {
    /** Replaces the agent's `llm.fallback` for this session, same shape and rules. Each `custom` entry needs its `api_key`. */
    fallback?: AgentLLMFallbackPayload | null | undefined;
}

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
 * Wire twin of @fishaudio/agent-protocol `SessionOverrides` (session.ts).
 *
 * Every field must be allow-listed in Agent.overrides_allowed; unauthorized
 * fields fail session creation loudly rather than being silently dropped.
 */
export interface AgentSessionOverridesPayload {
    first_message?: string | null | undefined;
    first_message_prompt?: string | null | undefined;
    /** When the opener plays in this session instead of the agent's `prompt.first_message_start`: `agent_first` or `wait_for_caller`. Rides the same `first_message` override switch. `wait_for_caller` is rejected with 422 when the agent's opener is off and the session brings no `first_message` or `first_message_prompt`. */
    first_message_start?: OpenEnum<"agent_first" | "wait_for_caller"> | null | undefined;
    /** Milliseconds (1000-5000) a `wait_for_caller` session waits before it speaks anyway, instead of the agent's `prompt.first_message_max_wait_ms`. */
    first_message_max_wait_ms?: number | null | undefined;
    /** Whether the caller can cut the opener off in this session, instead of the agent's `prompt.first_message_interruptible`. `false` protects it: it always plays to the end and what the caller says meanwhile is dropped. Omit it or send `null` to keep the agent's value. */
    first_message_interruptible?: boolean | null | undefined;
    /** Limited to 64000 tokens (o200k_base), 32000 when `llm.model` is `google/gemma-4-26b-a4b-it` (the agent's), same budget as the configured prompt it replaces. */
    system_prompt?: string | null | undefined;
    /** The voice this session speaks instead of the agent's: a Voice Library voice or one of your clones by id, or one of the live3 speech model's own voices by its lowercase name (clara, nora, ...). A name on a session that runs on Fish TTS speaks the Voice Library counterpart of that voice. */
    voice_id?: string | null | undefined;
    language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | null | undefined;
    asr?: AgentSessionAsrOverridesPayload | null | undefined;
    llm?: AgentSessionLlmOverridesPayload | null | undefined;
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
    /** How the conversation went, derived from `status` and `end_reason`. Current values: `active` is still going; `resolved` ended normally, which does not mean the caller's problem was solved; `escalated` was transferred to a person; `missed` is a call nobody connected to, or one the caller left before the agent started; `error` is a conversation the platform ended because something failed. New values may be added, so treat an unknown value as a status you do not recognise rather than an error. Filter the list with `conversation_status`, which accepts only the values above. */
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
    answered_by?: OpenEnum<"human" | "voicemail" | "unknown"> | null | undefined;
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
    metadata?: Record<string, JsonValue> | undefined;
    content_purged_at?: string | null | undefined;
    keypad_menu?: AgentSessionKeypadMenu | null | undefined;
}

/** Wire twin of @fishaudio/agent-protocol `SessionToken` (session.ts); keep in sync. */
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
    /** SIP destinations only: custom SIP headers sent with the transferred call, as an object of header names and values, up to 20. A name starts with `X-` followed by letters, digits and hyphens, at most 64 characters in all, or is `User-to-User`. Names are not case-sensitive and `X-Fish-` names are reserved for headers the platform adds itself. A value is 1 to 1024 printable ASCII characters (128 for `User-to-User`) and can contain dynamic variables such as `{{customer_id}}`, filled in when the session starts. When a value cannot be filled in for a call, for example because a variable has no value and no default, the destination is left out of that call. A warm transfer sends the headers on the call the agent places to the destination. A cold transfer hands them to the caller's carrier, which decides whether to pass them on. */
    headers?: Record<string, string> | undefined;
    description?: string | undefined;
    mode?: OpenEnum<"cold" | "warm"> | undefined;
    warm_connect?: OpenEnum<"confirm" | "briefing" | "direct"> | undefined;
    warm_briefing_instructions?: string | undefined;
    warm_briefing_speed?: number | null | undefined;
    warm_ring_timeout_seconds?: number | undefined;
    warm_confirm_timeout_seconds?: number | undefined;
    /** Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. When true, once the destination answers, the agent stays silent until the other side speaks, then classifies the pickup. A person is briefed as usual. Voicemail or an IVR (phone menu) ends the transfer as failed. A hold queue or silence keeps the agent waiting until `warm_confirm_timeout_seconds` ends the attempt as unreachable. A failed transfer follows `on_failure`. Leave it off for destinations whose people are only reachable through a phone menu, because the menu stops the transfer. */
    warm_human_detection?: boolean | undefined;
    /** Beta. Key presses on the call in which the agent reaches this destination, for a number that an automated phone menu answers before a person does. Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. It has no effect while warm_human_detection is true, because that setting ends the transfer when a phone menu answers. The time spent in the menu counts toward `warm_confirm_timeout_seconds`, so such a destination usually needs a longer one. Absent means off. The list of destinations is replaced as a whole, so a destination sent without the field has it off. */
    warm_press_keys?: AgentTransferPressKeys | undefined;
    /** Compatibility option for warm transfers whose warm_connect is `confirm` or `briefing`, ignored for cold transfers and `direct`. Absent or true (recommended): on the call in which the agent briefs the destination, the agent uses the same turn-taking (response timing: `eagerness`, `response_wait_ms` and `response_max_wait_ms`), interruption (`interruption_sensitivity` and `interruption_ignore_phrases`) and language (`voice.speaking_language`) settings as on the call with the caller. False: that call keeps the older fixed behavior. Destinations that existed before this setting were set to false so their behavior did not change. Either way the destination can always interrupt the agent on that call, whatever `interruptible` is set to. A destination sent without the field keeps the value of the existing destination it replaces (same label, else a renamed one with the same phone number or SIP URI) and is true when it is new. Send true to switch a destination to the agent's settings. */
    warm_consult_uses_agent_settings?: boolean | undefined;
    on_failure?: AgentTransferOnFailure | undefined;
    announcement_mode?: OpenEnum<"generated" | "fixed" | "off"> | undefined;
    announcement_message?: string | undefined;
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
    /** SIP destinations only: custom SIP headers sent with the transferred call, as an object of header names and values, up to 20. A name starts with `X-` followed by letters, digits and hyphens, at most 64 characters in all, or is `User-to-User`. Names are not case-sensitive and `X-Fish-` names are reserved for headers the platform adds itself. A value is 1 to 1024 printable ASCII characters (128 for `User-to-User`) and can contain dynamic variables such as `{{customer_id}}`, filled in when the session starts. When a value cannot be filled in for a call, for example because a variable has no value and no default, the destination is left out of that call. A warm transfer sends the headers on the call the agent places to the destination. A cold transfer hands them to the caller's carrier, which decides whether to pass them on. */
    headers?: Record<string, string> | undefined;
    description?: string | undefined;
    mode?: OpenEnum<"cold" | "warm"> | undefined;
    warm_connect?: OpenEnum<"confirm" | "briefing" | "direct"> | undefined;
    warm_briefing_instructions?: string | undefined;
    warm_briefing_speed?: number | null | undefined;
    warm_ring_timeout_seconds?: number | undefined;
    warm_confirm_timeout_seconds?: number | undefined;
    /** Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. When true, once the destination answers, the agent stays silent until the other side speaks, then classifies the pickup. A person is briefed as usual. Voicemail or an IVR (phone menu) ends the transfer as failed. A hold queue or silence keeps the agent waiting until `warm_confirm_timeout_seconds` ends the attempt as unreachable. A failed transfer follows `on_failure`. Leave it off for destinations whose people are only reachable through a phone menu, because the menu stops the transfer. */
    warm_human_detection?: boolean | undefined;
    /** Beta. Key presses on the call in which the agent reaches this destination, for a number that an automated phone menu answers before a person does. Applies to warm transfers whose warm_connect is `confirm` or `briefing`, and is ignored for cold transfers and `direct`. It has no effect while warm_human_detection is true, because that setting ends the transfer when a phone menu answers. The time spent in the menu counts toward `warm_confirm_timeout_seconds`, so such a destination usually needs a longer one. Absent means off. The list of destinations is replaced as a whole, so a destination sent without the field has it off. */
    warm_press_keys?: AgentTransferPressKeysPatch | undefined;
    /** Compatibility option for warm transfers whose warm_connect is `confirm` or `briefing`, ignored for cold transfers and `direct`. Absent or true (recommended): on the call in which the agent briefs the destination, the agent uses the same turn-taking (response timing: `eagerness`, `response_wait_ms` and `response_max_wait_ms`), interruption (`interruption_sensitivity` and `interruption_ignore_phrases`) and language (`voice.speaking_language`) settings as on the call with the caller. False: that call keeps the older fixed behavior. Destinations that existed before this setting were set to false so their behavior did not change. Either way the destination can always interrupt the agent on that call, whatever `interruptible` is set to. A destination sent without the field keeps the value of the existing destination it replaces (same label, else a renamed one with the same phone number or SIP URI) and is true when it is new. Send true to switch a destination to the agent's settings. */
    warm_consult_uses_agent_settings?: boolean | undefined;
    on_failure?: AgentTransferOnFailurePatch | undefined;
    announcement_mode?: OpenEnum<"generated" | "fixed" | "off"> | undefined;
    announcement_message?: string | undefined;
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

/** Defaults for `{{name}}` placeholders and what a placeholder without a value does. */
export interface AgentVariablesConfig {
    defaults?: Record<string, string | number | boolean> | undefined;
    on_missing?: OpenEnum<"keep" | "empty" | "reject"> | undefined;
}

export interface AgentVariablesPatch {
    defaults?: Record<string, string | number | boolean> | null | undefined;
    on_missing?: OpenEnum<"keep" | "empty" | "reject"> | null | undefined;
}

/**
 * The voice section as the public API reads it: without the console-only
 * sentence buffering switch, live-3 playout and live-3 self-ASR model.
 */
export interface AgentVoiceConfig {
    /** The agent's voice: a Voice Library voice or one of your clones by id, or with engine live3 one of the speech model's own voices by its lowercase name (clara, nora, owen, marco, milo, jonah, harper, patricia, and for the DT situation maddie, ethan, tyler, brianna). A name is rejected while the engine is fish_tts. When a session of an agent on one of the names runs on Fish TTS (a language other than English, or the speech model unavailable), it speaks a Voice Library counterpart of that voice. */
    voice_id: string;
    speaking_language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | undefined;
    expressive?: boolean | undefined;
    speed?: number | undefined;
    tts_model?: OpenEnum<"s2.1-pro" | "drama-3" | "s3-pro"> | undefined;
    /** Speech engine. live3 (the default for new agents) puts the Fish full-duplex speech model on the call: it listens while it speaks and takes turns on its own. It speaks English, and in a Voice Library voice or a clone also Japanese, Chinese, Korean, Spanish, French, German and Portuguese (ja, zh, ko, es, fr, de, pt). The speech model's own voices are English: an agent on one of them runs sessions in another language on fish_tts, and so does every agent for a session in a language outside these eight. fish_tts speaks the model's text through Fish TTS in the agent's voice, and is what agents from before the engine existed run. While the engine is live3, speech recognition is managed automatically by the platform, and switching to live3 turns asr.multilingual on unless the same patch sets it. An agent still on the default voice also starts on the speech model's voice Clara at the switch, unless it had one of the speech model's voices before or the same patch picks a voice. An agent with a voice of its own keeps speaking it. */
    engine?: OpenEnum<"fish_tts" | "live3"> | undefined;
    /** live3 only. The situation the speech model speaks in: P2 (phone support), DT (drive-thru) or AIR (airline). Empty: the default. Ignored on fish_tts. */
    live3_prompt?: string | null | undefined;
    /** How the agent's voice sounds on web calls (the console test call, the widget, the SDK). none (default): the clean voice. phone: a handset line, the 300 to 3400 Hz band with the codec's grain. intercom: a small overdriven speaker, as at a drive-thru order post or a door intercom. Phone and WhatsApp calls already sound like a line and ignore it. */
    effect?: OpenEnum<"none" | "phone" | "intercom"> | undefined;
    pronunciation_dictionary_ids?: string[] | undefined;
    /** A looping ambience the worker mixes under the agent's voice. volume is the ambience's gain relative to the agent's voice, 0–1 (default 0.15). custom_asset_id names an uploaded clip (POST /agent/background-sounds) and is required with preset "custom", refused otherwise. Replaces the whole object; null resets to off. */
    background_sound?: AgentBackgroundSoundConfig | undefined;
}

export interface AgentVoicePatch {
    /** The agent's voice: a Voice Library voice or one of your clones by id, or with engine live3 one of the speech model's own voices by its lowercase name (clara, nora, owen, marco, milo, jonah, harper, patricia, and for the DT situation maddie, ethan, tyler, brianna). A name is rejected while the engine is fish_tts. When a session of an agent on one of the names runs on Fish TTS (a language other than English, or the speech model unavailable), it speaks a Voice Library counterpart of that voice. */
    voice_id?: string | null | undefined;
    speaking_language?: OpenEnum<"en" | "ja" | "zh" | "ko" | "es" | "fr" | "de" | "pt" | "it" | "nl" | "ar" | "hi" | "id" | "tr" | "ru" | "bg" | "sr" | "hr" | "cs" | "sk" | "pl" | "uk" | "ro" | "hu" | "el" | "sv" | "da" | "no" | "fi" | "et" | "lv" | "lt" | "ca" | "he" | "fa" | "ur" | "kk" | "ka" | "hy" | "bn" | "ta" | "te" | "kn" | "mr" | "gu" | "pa" | "ne" | "th" | "vi" | "ms" | "tl" | "af"> | null | undefined;
    expressive?: boolean | null | undefined;
    speed?: number | null | undefined;
    tts_model?: OpenEnum<"s2.1-pro" | "drama-3" | "s3-pro"> | null | undefined;
    /** Speech engine. live3 (the default for new agents) puts the Fish full-duplex speech model on the call: it listens while it speaks and takes turns on its own. It speaks English, and in a Voice Library voice or a clone also Japanese, Chinese, Korean, Spanish, French, German and Portuguese (ja, zh, ko, es, fr, de, pt). The speech model's own voices are English: an agent on one of them runs sessions in another language on fish_tts, and so does every agent for a session in a language outside these eight. fish_tts speaks the model's text through Fish TTS in the agent's voice, and is what agents from before the engine existed run. While the engine is live3, speech recognition is managed automatically by the platform, and switching to live3 turns asr.multilingual on unless the same patch sets it. An agent still on the default voice also starts on the speech model's voice Clara at the switch, unless it had one of the speech model's voices before or the same patch picks a voice. An agent with a voice of its own keeps speaking it. */
    engine?: OpenEnum<"fish_tts" | "live3"> | null | undefined;
    /** live3 only. The situation the speech model speaks in: P2 (phone support), DT (drive-thru) or AIR (airline). Empty: the default. Ignored on fish_tts. */
    live3_prompt?: string | null | undefined;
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

export interface AgentWebhooksConfig {
    conversation_init?: ConversationInitWebhook | null | undefined;
    post_call?: PostCallWebhook[] | undefined;
}

export interface AgentWebhooksPatch {
    /** Pre-call webhook for inbound phone calls: called while the call is being set up; the response's dynamic_variables render into the published prompt before the agent speaks. An explicit null removes it. Takes effect after the next publish. */
    conversation_init?: ConversationInitWebhookPayload | null | undefined;
    /** Up to 5 endpoints, each receiving every post-call event. Replaces the configured list wholesale; a single object is still accepted and is stored as a one-element list, and null (or an empty list) clears every endpoint. URLs must be unique. */
    post_call?: PostCallWebhookPayload[] | null | undefined;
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
    /** How long the platform waits for the endpoint before connecting the call without variables. */
    timeout_seconds?: number | undefined;
}

export type JsonValue = unknown;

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
    created_at: string;
    updated_at: string;
    /** The full current text content. */
    content: string;
}

export interface KnowledgeSourcesCreateParams {
    source: File;
    name?: string | undefined;
    description?: string | undefined;
    /** Put the source in this knowledge folder, which must be in the workspace the source is created in (your default workspace). Omit it, or send `root` (or an empty value), to create it outside any folder. 404 if the folder does not exist there. Not allowed together with `agent_id`: a private knowledge source cannot be in a folder (400). */
    folder_id?: string | undefined;
    /** Create the source as a private knowledge source of this agent, in the agent's own workspace: it is appended to the agent's draft `knowledge_base.knowledge_source_ids` and the draft's `knowledge_base.enabled` is turned on. It reaches the live agent only after the next publish. 404 if the agent does not exist in your team; 400 if the draft already holds the maximum of 100 knowledge sources (nothing is created). Omit it to create a shared knowledge source in your default workspace. */
    agent_id?: string | undefined;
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
    metadata?: Record<string, JsonValue> | null | undefined;
    llm_extra_body?: Record<string, JsonValue> | null | undefined;
    /** Custom SIP headers for this call's INVITE, imported SIP numbers only. Same rules as the number's termination_headers, and merged over them. */
    sip_headers?: Record<string, string> | null | undefined;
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
    created_after?: string | undefined;
    created_before?: string | undefined;
    cursor?: string | undefined;
    /** 1-based page number (offset pagination). Returns total; mutually exclusive with cursor, which deep scans must use. */
    page?: number | undefined;
    /** Also count the filtered set on the cursor path. */
    include_total?: boolean | undefined;
    page_size?: number | undefined;
}

export interface SystemToolsPatch {
    hang_up_call?: boolean | null | undefined;
    hang_up_call_farewell_mode?: OpenEnum<"generated" | "fixed" | "off"> | null | undefined;
    hang_up_call_farewell_message?: string | null | undefined;
    hang_up_call_refuse_questions?: boolean | null | undefined;
    /** Beta. Key presses on outbound phone calls, for calls that reach an automated phone menu before a person. The fields sent are written, the others stay as they are. */
    press_keys?: PressKeysPatch | null | undefined;
}

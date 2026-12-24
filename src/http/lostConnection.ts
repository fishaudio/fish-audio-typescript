/**
 * What the error of a write says to do when its connection failed after the
 * request may have reached the API (the note after "Connection failed on ...",
 * a timeout or a limit of Node's fetch). When the note appears does not depend
 * on it: only its words do.
 *
 * - `create`: the write makes a new object with a new id, so sending it twice makes two.
 * - `update`: the same request twice gives the same result (tested against the API).
 * - `delete`: the second request of a delete that took effect answers 404 (tested against the API).
 * - `billed`: text to speech (`audio`) or speech to text (`transcript`): safe to send again, but it may be billed twice.
 * - `keyed`: the API runs the write once per `Idempotency-Key` for 24 hours. Said only when
 *   the caller passed the key; with a key the SDK made, the caller cannot send
 *   the same one again, so the note is that of `other`.
 * - `other`: anything else, and anything not tested against the API.
 *
 * The tags of the campaign, do-not-call and batch session delete writes come from
 * what the API reference says of a second request; they are not yet tested against the API.
 */
export type LostNote =
    | { readonly kind: "create"; readonly noun: string; readonly plural: string }
    | { readonly kind: "update" }
    | { readonly kind: "delete" }
    | { readonly kind: "billed"; readonly what: "audio" | "transcript" }
    | { readonly kind: "keyed" }
    | { readonly kind: "other" };

const create = (noun: string, plural: string): LostNote => ({ kind: "create", noun, plural });
const UPDATE: LostNote = { kind: "update" };
const DELETE: LostNote = { kind: "delete" };
const KEYED: LostNote = { kind: "keyed" };
const OTHER: LostNote = { kind: "other" };

/**
 * The note of each write of `client.agents`, by method and path as `endpoint`
 * names it. Those calls are generated (see `generated.sha256`), so their notes
 * are kept here, by hand. A write that is not listed gets `other`;
 * `tests/lost-connection-note.test.ts` fails on one that is not listed.
 */
export const AGENT_WRITE_NOTES: Readonly<Record<string, LostNote>> = {
    "POST /v1/agent/agents": create("agent", "agents"),
    "PATCH /v1/agent/agents/{agent_id}": UPDATE,
    "DELETE /v1/agent/agents/{agent_id}": DELETE,
    "POST /v1/agent/agents/{agent_id}/clone": OTHER,
    "POST /v1/agent/agents/{agent_id}/llm/custom/test": OTHER,
    "POST /v1/agent/agents/{agent_id}/publish": OTHER,
    "PATCH /v1/agent/agents/{agent_id}/config": UPDATE,
    // Sent again it keeps the same setting, though the count of rescheduled
    // sessions can differ (a repeat finds none left to shorten).
    "PUT /v1/agent/agents/{agent_id}/data-retention": UPDATE,
    "PATCH /v1/agent/agents/{agent_id}/versions/{version_number}": UPDATE,
    "POST /v1/agent/agents/{agent_id}/versions/{version_number}/rollback": OTHER,
    "POST /v1/agent/phone-calls": KEYED,
    "POST /v1/agent/sessions": OTHER,
    "POST /v1/agent/sessions/delete": UPDATE,
    "POST /v1/agent/sessions/{session_id}/end": OTHER,
    "POST /v1/agent/sessions/{session_id}/listen": OTHER,
    "POST /v1/agent/sessions/{session_id}/analysis/rerun": OTHER,
    // A second folder of the same name is refused (409), so the create note would be wrong.
    "POST /v1/agent/knowledge-folders": OTHER,
    "PATCH /v1/agent/knowledge-folders/{folder_id}": UPDATE,
    "DELETE /v1/agent/knowledge-folders/{folder_id}": DELETE,
    "POST /v1/agent/knowledge-sources": create("knowledge source", "knowledge sources"),
    // Sent again it gives the same source. On an active schedule the same
    // refresh_frequency again leaves next_refresh_at unchanged (tested against
    // the live API). Setting it also resumes a schedule paused after five failed
    // reads (next_refresh_at null), per the API reference: a repeat finds it
    // already resumed.
    "PATCH /v1/agent/knowledge-sources/{source_id}": UPDATE,
    "DELETE /v1/agent/knowledge-sources/{source_id}": DELETE,
    // Refresh is not safe to repeat blindly: each one reads the page again, and
    // a page that changed in between becomes a new revision, which configs that
    // follow the newest revision pick up.
    "POST /v1/agent/knowledge-sources/{source_id}/refresh": OTHER,
    "POST /v1/agent/tools": create("tool", "tools"),
    "PATCH /v1/agent/tools/{tool_id}": UPDATE,
    "DELETE /v1/agent/tools/{tool_id}": DELETE,
    "POST /v1/agent/tools/{tool_id}/test": OTHER,
    "DELETE /v1/agent/tools/{tool_id}/signing-secret": OTHER,
    "POST /v1/agent/tools/{tool_id}/signing-secret/rotate": OTHER,
    "DELETE /v1/agent/tools/{tool_id}/signing-secret/previous": OTHER,
    "POST /v1/agent/tests": create("test", "tests"),
    "PATCH /v1/agent/tests/{test_id}": UPDATE,
    "DELETE /v1/agent/tests/{test_id}": DELETE,
    "PUT /v1/agent/agents/{agent_id}/tests/{test_id}": UPDATE,
    // A second detach answers 204, not 404, so the delete note would be wrong.
    "DELETE /v1/agent/agents/{agent_id}/tests/{test_id}": OTHER,
    "POST /v1/agent/agents/{agent_id}/tests/run": OTHER,
    "PATCH /v1/agent/agents/{agent_id}/test-batches/{batch_id}": OTHER,
    "POST /v1/agent/agents/{agent_id}/test-batches/{batch_id}/cancel": OTHER,
    // As the knowledge folders: a second folder of the same name is refused (409).
    "POST /v1/agent/test-folders": OTHER,
    "PATCH /v1/agent/test-folders/{folder_id}": UPDATE,
    "DELETE /v1/agent/test-folders/{folder_id}": DELETE,
    "PATCH /v1/agent/test-settings": OTHER,
    "POST /v1/agent/background-sounds": create("background sound", "background sounds"),
    "DELETE /v1/agent/background-sounds/{asset_id}": DELETE,
    "POST /v1/agent/disclosure-clips": create("disclosure clip", "disclosure clips"),
    "DELETE /v1/agent/disclosure-clips/{asset_id}": DELETE,
    "POST /v1/agent/integration-connections": OTHER,
    "PATCH /v1/agent/integration-connections/{connection_id}": OTHER,
    "DELETE /v1/agent/integration-connections/{connection_id}": OTHER,
    "PUT /v1/agent/integration-connections/{connection_id}/agents/{agent_id}": OTHER,
    "DELETE /v1/agent/integration-connections/{connection_id}/agents/{agent_id}": OTHER,
    "PUT /v1/agent/integration-connections/{connection_id}/credentials": OTHER,
    "POST /v1/agent/phone-numbers": OTHER,
    "PATCH /v1/agent/phone-numbers/{phone_number_id}": OTHER,
    "DELETE /v1/agent/phone-numbers/{phone_number_id}": OTHER,
    "PUT /v1/agent/phone-numbers/{phone_number_id}/sip-config": OTHER,
    "POST /v1/agent/whatsapp-accounts": OTHER,
    "DELETE /v1/agent/whatsapp-accounts/{account_id}": OTHER,
    "POST /v1/agent/campaigns": KEYED,
    // Not UPDATE: an outcome sent without its id gets a new one on every send,
    // which leaves the contacts sorted since the first send under `other`.
    "PATCH /v1/agent/campaigns/{campaign_id}": OTHER,
    "DELETE /v1/agent/campaigns/{campaign_id}": DELETE,
    "POST /v1/agent/campaigns/{campaign_id}/start": UPDATE,
    "POST /v1/agent/campaigns/{campaign_id}/pause": OTHER,
    "POST /v1/agent/campaigns/{campaign_id}/resume": OTHER,
    "POST /v1/agent/campaigns/{campaign_id}/stop": OTHER,
    // It may have started, and charged. Not "safe to send again": the repeat
    // answers what it charged itself, 0 calls when the first one was taken, and
    // charges again when the outcomes changed in between.
    "POST /v1/agent/campaigns/{campaign_id}/outcomes/rejudge": OTHER,
    "POST /v1/agent/campaigns/{campaign_id}/contacts": UPDATE,
    // A contact on a call is removed when the call ends, and a removed contact
    // stays listed: a second send may not answer 404.
    "DELETE /v1/agent/campaigns/{campaign_id}/contacts/{contact_id}": OTHER,
    "DELETE /v1/agent/campaigns/{campaign_id}/contacts": OTHER,
    "POST /v1/agent/do-not-call": UPDATE,
    // Not safe to send again: a number put back on the list in between would
    // come off it again.
    "POST /v1/agent/do-not-call/remove": OTHER,
    "DELETE /v1/agent/do-not-call/{entry_id}": DELETE,
};

/**
 * The note, with a space before it.
 *
 * @param note - The operation's own note; else that of `AGENT_WRITE_NOTES`; else `other`.
 * @param endpoint - Method and path, as error messages name the endpoint.
 * @param ownKey - Whether the caller passed the `Idempotency-Key`.
 */
export function lostNote(note: LostNote | undefined, endpoint: string, ownKey: boolean): string {
    const tag = note ?? (Object.hasOwn(AGENT_WRITE_NOTES, endpoint) ? AGENT_WRITE_NOTES[endpoint] : undefined) ?? OTHER;
    switch (tag.kind) {
        case "create":
            return ` The API may have created the ${tag.noun}: list your ${tag.plural} before you create it again, or you may get two.`;
        case "update":
            return " The API may have applied the change; sending it again is safe.";
        case "delete":
            return " It may already be deleted; sending it again is safe, and returns 404 if it was.";
        case "billed":
            return tag.what === "audio"
                ? " The API may have generated the audio; sending it again is safe, but may bill it twice."
                : " The API may have transcribed the audio; sending it again is safe, but may bill it twice.";
        case "keyed":
            if (ownKey) {
                if (endpoint === "POST /v1/agent/campaigns") {
                    return " Send it again with the same idempotency key and body within 24 hours: the API returns the campaign already created.";
                }
                return " Send it again with the same idempotency key within 24 hours: the API places the call once per key in that time.";
            }
            break;
    }
    return ` The API may have processed ${endpoint}: check before you send it again.`;
}

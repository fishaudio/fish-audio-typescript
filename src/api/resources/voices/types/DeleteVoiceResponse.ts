/**
 * What `voices.delete()` resolves to: nothing. The API answers 204 No Content.
 * It used to promise a `status` field, which the API never sent.
 */
export type DeleteVoiceResponse = void;

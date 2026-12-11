/**
 * Any of the notes a write's error gives when its connection may have been lost
 * after the request was sent (`src/http/lostConnection.ts`), to check that one is
 * given, or that none is.
 */
export const NOTE = /The API may have|It may already be deleted|Send it again with the same idempotency key/;

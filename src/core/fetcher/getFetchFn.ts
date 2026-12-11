/**
 * The runtime's own `fetch`: every Node.js the SDK supports (20 and later)
 * has one, as do browsers, Deno, Bun and edge runtimes.
 */
export async function getFetchFn(): Promise<typeof fetch> {
    if (typeof fetch !== "function") {
        throw new Error("The fish-audio SDK needs a global fetch: Node.js 20 or later, or a browser.");
    }
    return fetch;
}

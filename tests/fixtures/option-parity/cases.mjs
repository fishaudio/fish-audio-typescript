// What requests carry for one table of ways to construct and use a client, so that the same
// table can run on any build of the SDK. `expected.json` is this table's output on `main`'s
// build (`node tests/fixtures/option-parity/record.mjs <path to main's dist/esm/index.js>`).

const KEY = "sk-fake-parity-0000";
const BASE = "https://parity.example";
const TOKEN = JSON.stringify({
    token: "ek-fish-fake-parity",
    token_id: "etk_parity",
    expires_at: "2030-01-01T00:00:00Z",
    expires_in: 120,
    scopes: ["tts:write"],
    single_use: true,
    max_session_duration_seconds: 3600,
});

/** Runs `use(sdk)` with `fetch` replaced, and gives the requests it sent. */
async function capture(use, statuses = []) {
    const sent = [];
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
        const headers = new Headers(init.headers);
        sent.push({
            method: init.method ?? "GET",
            url: String(url),
            authorization: headers.get("authorization"),
            custom: Object.fromEntries([...headers].filter(([name]) => name.startsWith("x-")).sort()),
        });
        const status = statuses.shift() ?? 200;
        const body = String(url).endsWith("/v1/auth/tokens") ? TOKEN : "{}";
        return new Response(body, { status, headers: { "content-type": "application/json", "retry-after": "0" } });
    };
    try {
        await use();
    } catch (error) {
        sent.push({ error: error?.constructor?.name ?? String(error) });
    } finally {
        globalThis.fetch = original;
    }
    return sent;
}

const resolve = async (value) => (typeof value === "function" ? value() : value);

/** @param {{ FishAudioClient: any }} sdk */
export function cases(sdk) {
    const { FishAudioClient } = sdk;
    const env = (value, run) => async () => {
        const before = process.env.FISH_API_KEY;
        if (value === undefined) delete process.env.FISH_API_KEY;
        else process.env.FISH_API_KEY = value;
        try {
            return await run();
        } finally {
            if (before === undefined) delete process.env.FISH_API_KEY;
            else process.env.FISH_API_KEY = before;
        }
    };
    return {
        plain: () => capture(() => new FishAudioClient({ apiKey: KEY, baseUrl: BASE }).user.get_api_credit()),
        "custom headers": () =>
            capture(() =>
                new FishAudioClient({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a", "X-Fn": () => "f" } }).user.get_api_credit(),
            ),
        "Authorization in headers": () =>
            capture(() => new FishAudioClient({ apiKey: KEY, baseUrl: BASE, headers: { Authorization: "Custom x" } }).user.get_api_credit()),
        "env only": env(KEY, () => capture(() => new FishAudioClient({ baseUrl: BASE }).user.get_api_credit())),
        "env changed after construction": env(KEY, () =>
            capture(async () => {
                const options = { baseUrl: BASE };
                const client = new FishAudioClient(options);
                process.env.FISH_API_KEY = "sk-fake-parity-env-2";
                await client.user.get_api_credit();
                await new FishAudioClient(options).user.get_api_credit();
            }),
        ),
        "getter apiKey": () =>
            capture(async () => {
                let reads = 0;
                const client = new FishAudioClient({
                    baseUrl: BASE,
                    get apiKey() {
                        return `${KEY}-${++reads}`;
                    },
                });
                await client.user.get_api_credit();
                await client.user.get_api_credit();
            }),
        "function apiKey": () =>
            capture(async () => {
                let calls = 0;
                const client = new FishAudioClient({ baseUrl: BASE, apiKey: () => `${KEY}-${++calls}` });
                await client.user.get_api_credit();
                await client.user.get_api_credit();
            }),
        "frozen options": () =>
            capture(() =>
                new FishAudioClient(Object.freeze({ apiKey: KEY, baseUrl: BASE, headers: Object.freeze({ "X-Tenant": "a" }) })).user.get_api_credit(),
            ),
        "inherited options": () =>
            capture(() =>
                new FishAudioClient(Object.assign(Object.create({ baseUrl: BASE, headers: { "X-Tenant": "a" } }), { apiKey: KEY })).user.get_api_credit(),
            ),
        "options mutated after construction": () =>
            capture(async () => {
                const headers = { "X-Tenant": "a" };
                const options = { apiKey: KEY, baseUrl: BASE, headers };
                const client = new FishAudioClient(options);
                options.apiKey = "sk-fake-parity-later";
                options.baseUrl = "https://later.example";
                headers["X-Tenant"] = "b";
                headers["X-Added"] = "c";
                await client.user.get_api_credit();
            }),
        "per-call apiKey and headers": () =>
            capture(() =>
                new FishAudioClient({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } }).user.get_api_credit({
                    apiKey: "sk-fake-parity-call",
                    headers: { "X-Tenant": "call" },
                }),
            ),
        "retry after 503": () => capture(() => new FishAudioClient({ apiKey: KEY, baseUrl: BASE }).user.get_api_credit(), [503]),
        "client.request": () => capture(() => new FishAudioClient({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } }).request("GET", "/v1/x")),
        "auth.tokens.create": () =>
            capture(() => new FishAudioClient({ apiKey: KEY, baseUrl: BASE }).auth.tokens.create({ scopes: ["tts:write"] })),
        "voices.search": () => capture(() => new FishAudioClient({ apiKey: KEY, baseUrl: BASE }).voices.search({})),
        "subclass resolving _options": () =>
            capture(async () => {
                class Custom extends FishAudioClient {
                    async ping() {
                        const key = await resolve(this._options.apiKey);
                        const base = await resolve(this._options.baseUrl);
                        const tenant = await resolve(this._options.headers?.["X-Tenant"]);
                        await fetch(`${base}/ping`, { headers: { Authorization: `Bearer ${key}`, "X-Tenant": tenant } });
                    }
                }
                await new Custom({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } }).ping();
            }),
        "subclass writing _options": () =>
            capture(async () => {
                class Rotating extends FishAudioClient {
                    rotate() {
                        this._options.apiKey = "sk-fake-parity-rotated";
                        this._options.baseUrl = "https://rotated.example";
                        this._options.headers["X-Tenant"] = "b";
                        this._options.headers["X-Added"] = "c";
                        delete this._options.headers["X-Old"];
                    }
                }
                const client = new Rotating({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a", "X-Old": "o" } });
                client.rotate();
                await client.user.get_api_credit();
            }),
        "subclass deleting _options": () =>
            capture(async () => {
                class Clearing extends FishAudioClient {
                    clear() {
                        delete this._options.apiKey;
                        delete this._options.headers;
                        delete this._options.baseUrl;
                        delete this._options.maxRetries;
                    }
                }
                const client = new Clearing({ apiKey: KEY, baseUrl: BASE, maxRetries: 0, headers: { "X-Tenant": "a" } });
                client.clear();
                await client.request("GET", "/v1/x");
            }, [503, 503, 503]),
        "subclass deleting then setting, or defining, the key": () =>
            capture(async () => {
                class Rotating extends FishAudioClient {
                    replace() {
                        delete this._options.apiKey;
                        this._options.apiKey = "sk-fake-parity-replaced";
                    }
                    define() {
                        Object.defineProperty(this._options, "apiKey", { value: "sk-fake-parity-defined", writable: true, enumerable: true, configurable: true });
                        Object.defineProperty(this._options.headers, "X-Tenant", { value: "defined", writable: true, enumerable: true, configurable: true });
                    }
                }
                const options = { apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } };
                const first = new Rotating(options);
                first.replace();
                await first.user.get_api_credit();
                const second = new Rotating(options);
                second.define();
                await second.user.get_api_credit();
            }),
        "subclass rotating only a string key": () =>
            capture(async () => {
                class Rotating extends FishAudioClient {
                    rotate() {
                        if (typeof this._options.apiKey === "string") this._options.apiKey = "sk-fake-parity-rotated";
                    }
                }
                const client = new Rotating({ apiKey: KEY, baseUrl: BASE });
                client.rotate();
                await client.user.get_api_credit();
            }),
        "new client from a spread of _options": () =>
            capture(async () => {
                class Exposing extends FishAudioClient {
                    options() {
                        return this._options;
                    }
                }
                const options = new Exposing({ apiKey: KEY }).options();
                await new FishAudioClient({ baseUrl: BASE, maxRetries: 0, ...options }).user.get_api_credit();
            }),
        "call headers from a spread of _options.headers": () =>
            capture(async () => {
                class Exposing extends FishAudioClient {
                    headers() {
                        return this._options.headers;
                    }
                }
                const client = new Exposing({ apiKey: KEY, baseUrl: BASE, headers: { Authorization: "Custom x", "X-Tenant": "a" } });
                await client.request("GET", "/v1/x", {}, { headers: { ...client.headers() } });
            }),
        "subclass passing _options to a resource": () =>
            capture(async () => {
                class Custom extends FishAudioClient {
                    another() {
                        return new this.user.constructor(this._options);
                    }
                }
                await new Custom({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } }).another().get_api_credit();
            }),
        "Proxy-wrapped client and resource": () =>
            capture(async () => {
                const client = new Proxy(new FishAudioClient({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } }), {});
                await new Proxy(client.user, {}).get_api_credit();
                await new Proxy(client.voices, {}).search({});
            }),
        "new client from structuredClone of _options": () =>
            capture(async () => {
                class Exposing extends FishAudioClient {
                    options() {
                        return this._options;
                    }
                }
                const options = new Exposing({ apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } }).options();
                await new FishAudioClient(structuredClone(options)).user.get_api_credit();
            }),
        "what _options is": async () => {
            class Exposing extends FishAudioClient {
                options() {
                    return this._options;
                }
            }
            const given = { apiKey: KEY, baseUrl: BASE, headers: { "X-Tenant": "a" } };
            const client = new Exposing(given);
            const options = client.options();
            const resource = new client.user.constructor(given);
            return [
                {
                    keys: Object.keys(options),
                    apiKey: typeof options.apiKey,
                    authorization: options.headers.Authorization,
                    spread: Object.keys({ ...options }),
                    cloned: Object.keys(structuredClone(options)),
                    sameEachRead: client.options() === options,
                    resourceKeepsGiven: resource._options === given,
                    givenAfter: Object.keys(given),
                },
            ];
        },
    };
}

/** Every case's requests, in table order. */
export async function record(sdk) {
    const out = {};
    for (const [name, run] of Object.entries(cases(sdk))) {
        out[name] = await run();
    }
    return out;
}

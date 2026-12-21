// A JSON body cannot hold NaN or Infinity: `JSON.stringify` writes them as `null`,
// which the API reads as a value (on a retention update, "use the team default").
// The SDK refuses such a body with a FishAudioError that names the key the
// number is under, and sends nothing. An explicit null is still sent as null.
// A Number object is written as before: NaN in one is sent as null.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FishAudioClient, FishAudioError } from "../src/index.js";

const BASE = "https://api.test";
const fetchMock = vi.fn<typeof fetch>();
const client = new FishAudioClient({
  apiKey: "key",
  baseUrl: BASE,
  maxRetries: 0,
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const sentBody = (call = 0) => String(fetchMock.mock.calls[call]![1]?.body);

async function refusal(call: () => Promise<unknown>): Promise<FishAudioError> {
  const error = await call().then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(FishAudioError);
  expect(fetchMock).not.toHaveBeenCalled();
  return error as FishAudioError;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () => json({}));
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const nest = (value: unknown, depth: number): object => {
  let body: unknown = value;
  for (let level = 0; level < depth; level++) {
    body = [body];
  }
  return body as object;
};

describe("a non-finite number in a JSON body", () => {
  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["-Infinity", Number.NEGATIVE_INFINITY],
  ])(
    "is refused at the top level (%s), naming the field, and nothing is sent",
    async (shown, value) => {
      const error = await refusal(() =>
        client.agents.campaigns.update("c", { max_concurrency: value }),
      );
      expect(error.message).toBe(
        `max_concurrency is ${shown}; a JSON body cannot hold NaN or Infinity. This attempt was not sent.`,
      );
    },
  );

  it("is refused on a body shaped like a retention update, { hours: NaN }, as from Number(process.env.UNSET)", async () => {
    const error = await refusal(() =>
      client.request("PATCH", "/v1/agent/agents/a/data-retention", {
        body: { hours: Number(undefined) },
      }),
    );
    expect(error.message).toBe(
      "hours is NaN; a JSON body cannot hold NaN or Infinity. This attempt was not sent.",
    );
  });

  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["-Infinity", Number.NEGATIVE_INFINITY],
  ])(
    "is refused when nested in objects and arrays (%s), naming its key",
    async (shown, value) => {
      const body = {
        tools: [{ name: "a" }, { limits: { scores: [1, value] } }],
      };
      const error = await refusal(() =>
        client.request("POST", "/v1/x", { body }),
      );
      expect(error.message).toBe(
        `1 is ${shown}; a JSON body cannot hold NaN or Infinity. This attempt was not sent.`,
      );
    },
  );

  it("is refused in fields added with bodyParams or additionalBodyParameters", async () => {
    const nested = { llm: { temperature: Number.NaN } };
    expect(
      (
        await refusal(() =>
          client.agents.config.update("a", {}, { bodyParams: nested }),
        )
      ).message,
    ).toMatch(/^temperature is NaN;/);
    expect(
      (
        await refusal(() =>
          client.agents.config.update(
            "a",
            {},
            { additionalBodyParameters: nested },
          ),
        )
      ).message,
    ).toMatch(/^temperature is NaN;/);
  });

  it("is refused as a whole body, under an empty key, and after toJSON", async () => {
    expect(
      (
        await refusal(() =>
          // @ts-expect-error A body is typed as an object; plain JavaScript can still pass a number.
          client.request("POST", "/v1/x", { body: Number.NaN }),
        )
      ).message,
    ).toMatch(/^The body is NaN;/);
    expect(
      (
        await refusal(() =>
          client.request("POST", "/v1/x", { body: { "": Number.NaN } }),
        )
      ).message,
    ).toMatch(/^"" is NaN;/);
    expect(
      (
        await refusal(() =>
          client.request("POST", "/v1/x", {
            body: { v: { toJSON: () => -Infinity } },
          }),
        )
      ).message,
    ).toMatch(/^v is -Infinity;/);
  });

  it("is not looked for in a Number object, which is sent as before: NaN in one as null", async () => {
    await client.request("POST", "/v1/x", {
      body: { n: new Number(Infinity), m: new Number(2) },
    });
    expect(sentBody()).toBe('{"n":null,"m":2}');
  });
});

describe("a non-finite number is found in what JSON.stringify would write", () => {
  it("sends a deep body as before, and refuses NaN at that depth with a FishAudioError", async () => {
    await client.request("POST", "/v1/x", { body: nest(1, 2000) });
    expect(sentBody()).toBe(`${"[".repeat(2000)}1${"]".repeat(2000)}`);
    fetchMock.mockClear();
    expect(
      (
        await refusal(() =>
          client.request("POST", "/v1/x", { body: nest(Number.NaN, 2000) }),
        )
      ).message,
    ).toMatch(/^0 is NaN;/);
  });

  it("refuses a body deeper than the engine can write with its RangeError, and sends nothing", async () => {
    // With a replacer, V8 writes arrays nested to about 2,690 levels (Node 24); deeper ones throw.
    await expect(
      client.request("POST", "/v1/x", { body: nest(1, 20000) }),
    ).rejects.toThrow(RangeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a body with a cycle as JSON.stringify does, with its TypeError", async () => {
    const body: Record<string, unknown> = { a: [1] };
    (body.a as unknown[]).push(body);
    const error = await client.request("POST", "/v1/x", { body }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(TypeError);
    expect(String(error)).toMatch(/circular/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("a JSON body without non-finite numbers is sent as before", () => {
  it("sends what JSON.stringify writes: toJSON, boxed values, key order, an own __proto__ key", async () => {
    const body = JSON.parse('{"z":1,"__proto__":{"p":2},"a":[3]}') as Record<
      string,
      unknown
    >;
    Object.assign(body, {
      d: new Date(0),
      s: new String("s"),
      b: new Boolean(false),
      f: () => 1,
      u: [undefined, () => 1],
    });
    await client.request("POST", "/v1/x", { body });
    expect(sentBody()).toBe(JSON.stringify(body));
  });

  it("sends an explicit null as null", async () => {
    await client.agents.campaigns.update("c", { max_concurrency: null });
    expect(sentBody()).toBe('{"max_concurrency":null}');
    await client.request("PATCH", "/v1/agent/agents/a/data-retention", {
      body: { hours: null },
    });
    expect(sentBody(1)).toBe('{"hours":null}');
  });

  it("sends a normal number, nested values and arrays unchanged", async () => {
    await client.agents.campaigns.update("c", { max_concurrency: 3 });
    expect(sentBody()).toBe('{"max_concurrency":3}');
    const body = {
      a: 0,
      b: -1.5,
      c: [1, { d: 1e308 }],
      e: "NaN",
      f: null,
      g: undefined,
    };
    await client.request("POST", "/v1/x", { body });
    expect(sentBody(1)).toBe(JSON.stringify(body));
  });

  it("sends an object that appears twice in the body, as JSON.stringify does", async () => {
    const shared = { n: 1 };
    await client.request("POST", "/v1/x", { body: { a: shared, b: [shared] } });
    expect(sentBody()).toBe('{"a":{"n":1},"b":[{"n":1}]}');
  });
});

// Each body is sent as JSON.stringify(body) writes it, the call main makes: the
// check is a replacer that returns every value unchanged.
describe("the bytes sent are what JSON.stringify writes", () => {
  it("reads getters once, in key order", async () => {
    let i = 0;
    const body = {
      get a() {
        return ++i;
      },
      get b() {
        return ++i;
      },
    };
    await client.request("POST", "/v1/x", { body });
    expect(sentBody()).toBe('{"a":1,"b":2}');
  });

  it("refuses NaN that a getter gives before a later getter changes it", async () => {
    let hours: number | null = Number.NaN;
    const body = {
      get hours() {
        return hours;
      },
      get name() {
        hours = null;
        return "x";
      },
    };
    expect(
      (await refusal(() => client.request("POST", "/v1/x", { body }))).message,
    ).toMatch(/^hours is NaN;/);
  });

  it("sends what a toJSON that changes a later sibling gives", async () => {
    const body: Record<string, unknown> = {
      a: {
        toJSON() {
          body.b = 2;
          return "a";
        },
      },
      b: 1,
    };
    await client.request("POST", "/v1/x", { body });
    expect(sentBody()).toBe('{"a":"a","b":2}');
  });

  it("calls toJSON itself, also when its call property is shadowed", async () => {
    const toJSON = Object.assign(() => 42, { call: () => null });
    await client.request("POST", "/v1/x", { body: { hours: { toJSON } } });
    expect(sentBody()).toBe('{"hours":42}');
    fetchMock.mockClear();
    const nan = Object.assign(() => Number.NaN, { call: () => null });
    expect(
      (
        await refusal(() =>
          client.request("POST", "/v1/x", { body: { hours: { toJSON: nan } } }),
        )
      ).message,
    ).toMatch(/^hours is NaN;/);
  });

  it.runIf(typeof (JSON as { rawJSON?: unknown }).rawJSON === "function")(
    "sends JSON.rawJSON as raw JSON",
    async () => {
      const raw = (
        JSON as unknown as { rawJSON: (text: string) => unknown }
      ).rawJSON("9007199254740993");
      await client.request("POST", "/v1/x", { body: { id: raw } });
      expect(sentBody()).toBe('{"id":9007199254740993}');
    },
  );

  it("refuses a cycle with its TypeError, also when a NaN follows it", async () => {
    const body: Record<string, unknown> = {
      x: null,
      y: Number.POSITIVE_INFINITY,
    };
    body.x = body;
    const error = await client.request("POST", "/v1/x", { body }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(TypeError);
    expect(String(error)).toMatch(/circular/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nested arrays and objects, unicode, and added fields byte for byte", async () => {
    const body = {
      text: 'é 日本 🐟 \u2028 \uD800 "q" \\ \n',
      ключ: [[1, [2, [3]]], { a: { b: [{}, []] } }],
      n: [0, -0, 1e-7, 1e21, 0.1 + 0.2, Number.MAX_VALUE],
      u: [undefined, null, () => 1, Symbol("s")],
    };
    await client.request("POST", "/v1/x", { body });
    expect(sentBody()).toBe(JSON.stringify(body));
    const extra = { llm: { temperature: 0.5 }, text: "ü" };
    await client.agents.config.update(
      "a",
      { mode: "pipeline" },
      { bodyParams: extra },
    );
    expect(sentBody(1)).toBe(JSON.stringify({ mode: "pipeline", ...extra }));
    await client.agents.config.update(
      "a",
      { mode: "pipeline" },
      { additionalBodyParameters: extra },
    );
    expect(sentBody(2)).toBe(JSON.stringify({ mode: "pipeline", ...extra }));
  });

  it("sends 10,000 contacts as JSON.stringify writes them", async () => {
    const contacts = Array.from({ length: 10_000 }, (_, i) => ({
      phone_number: `+1555${String(i).padStart(7, "0")}`,
      metadata: { source: "crm", id: i, score: i / 7 },
      dynamic_variables: { first_name: "Ann", company: "Acme" },
    }));
    await client.agents.campaigns.contacts.add("c", { contacts } as never);
    expect(sentBody()).toBe(JSON.stringify({ contacts }));
  });

  it("leaves a form untouched: NaN in a form field is sent as its text", async () => {
    await client.request("POST", "/v1/x", { form: { n: Number.NaN } });
    const sent = fetchMock.mock.calls[0]![1]?.body as FormData;
    expect(sent.get("n")).toBe("NaN");
  });

  it("refuses NaN that toJSON nests, naming its key", async () => {
    const body = { v: { toJSON: () => ({ x: Number.NaN }) } };
    expect(
      (await refusal(() => client.request("POST", "/v1/x", { body }))).message,
    ).toBe(
      "x is NaN; a JSON body cannot hold NaN or Infinity. This attempt was not sent.",
    );
  });

  it("does not read a symbol getter that JSON.stringify ignores", async () => {
    const body = {
      n: 1,
      get [Symbol.toStringTag]() {
        this.n++;
        return "Item";
      },
    };
    await client.request("POST", "/v1/x", { body });
    expect(sentBody()).toBe('{"n":1}');
    const throwing = {
      n: 1,
      get [Symbol.toStringTag](): string {
        throw new Error("read");
      },
    };
    await client.request("POST", "/v1/x", { body: throwing });
    expect(sentBody(1)).toBe('{"n":1}');
  });
});

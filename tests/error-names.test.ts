// Two error classes have a second name. Each pair is one class, so code that
// catches the older name and code that catches the new one both work.
import { afterEach, expect, it, vi } from "vitest";
import {
    APIConnectionError,
    FishAudioClient,
    FishAudioConnectionError,
    RateLimitError,
    TooManyRequestsError,
} from "../src/index.js";

afterEach(() => {
    vi.unstubAllGlobals();
});

async function failure(respond: () => Promise<Response>): Promise<unknown> {
    vi.stubGlobal("fetch", respond);
    const fish = new FishAudioClient({ apiKey: "key", baseUrl: "https://api.test", maxRetries: 0 });
    return fish.user.get_api_credit().then(
        () => expect.unreachable("the call did not fail"),
        (error: unknown) => error,
    );
}

it("a 429 is caught as RateLimitError and as TooManyRequestsError", async () => {
    const error = await failure(async () => Response.json({ status: 429, message: "slow down" }, { status: 429 }));
    expect(error).toBeInstanceOf(RateLimitError);
    expect(error).toBeInstanceOf(TooManyRequestsError);
    expect(RateLimitError).toBe(TooManyRequestsError);
    expect((error as RateLimitError).name).toBe("TooManyRequestsError");
});

it("a failed connection is caught as APIConnectionError and as FishAudioConnectionError", async () => {
    const error = await failure(async () => {
        throw new TypeError("fetch failed");
    });
    expect(error).toBeInstanceOf(APIConnectionError);
    expect(error).toBeInstanceOf(FishAudioConnectionError);
    expect(APIConnectionError).toBe(FishAudioConnectionError);
    expect((error as APIConnectionError).name).toBe("FishAudioConnectionError");
});

it("the new names are types too, and can be subclassed", () => {
    class AppQuota extends RateLimitError {}
    const quota: RateLimitError = new AppQuota();
    const older: TooManyRequestsError = quota;
    expect(older).toBeInstanceOf(TooManyRequestsError);
});

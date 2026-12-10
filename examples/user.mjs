// Show the API credit and package of the account behind FISH_API_KEY.
//
//   node examples/user.mjs
import { FishAudioClient, FishAudioError } from "fish-audio";

async function main() {
    const fishAudio = new FishAudioClient(); // reads FISH_API_KEY

    const credits = await fishAudio.user.get_api_credit();
    console.log("API Credits:", credits);

    const pkg = await fishAudio.user.get_package();
    console.log("Package:", pkg);
}

main().catch((err) => {
    // Log the message, status and request id only: the whole error object can
    // include the response headers (cookies among them) and the body.
    const status = err instanceof FishAudioError ? err.statusCode : undefined;
    const requestId = err instanceof FishAudioError ? err.requestId : undefined;
    const details = [status && `status ${status}`, requestId && `request id ${requestId}`].filter(Boolean);
    console.error("User info request failed:", err instanceof Error ? err.message : String(err), details.length ? `(${details.join(", ")})` : "");
    process.exit(1);
});

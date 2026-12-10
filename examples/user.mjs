// Show the API credit and package of the account behind FISH_API_KEY.
//
//   node examples/user.mjs
import { FishAudioClient } from "fish-audio";

async function main() {
    const fishAudio = new FishAudioClient(); // reads FISH_API_KEY

    const credits = await fishAudio.user.get_api_credit();
    console.log("API Credits:", credits);

    const pkg = await fishAudio.user.get_package();
    console.log("Package:", pkg);
}

main().catch((err) => {
    console.error("User info request failed:", err);
    process.exit(1);
});
